package outbox

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Bus publie un message sur le bus. msgID sert à la déduplication côté bus (NATS : en-tête Nats-Msg-Id).
type Bus interface {
	Publish(ctx context.Context, subject, msgID string, payload []byte) error
}

// Relay relaie les lignes non publiées de l'outbox vers le bus.
//
// Le relais est RÉVEILLÉ PAR ÉVÉNEMENT : Publisher émet `NOTIFY outbox_new` dans la transaction qui écrit la ligne,
// et le relais écoute ce canal (LISTEN) sur une connexion dédiée. Le ticker ne sert plus qu'à deux choses : rattraper
// une notification perdue (coupure de la connexion d'écoute) et reprendre les lignes en échec dont l'heure de reprise
// est passée. Aucun message n'est donc perdu même si le canal de notification tombe : le filet du ticker le rattrape.
type Relay struct {
	Pool          *pgxpool.Pool
	Bus           Bus
	Batch         int           // défaut 100
	Interval      time.Duration // filet de sécurité entre deux balayages à vide (défaut 60 s)
	BaseDelay     time.Duration // reprise après échec, doublée à chaque tentative (défaut 1 s)
	MaxDelay      time.Duration // plafond (défaut 5 min)
	NotifyChannel string        // canal LISTEN/NOTIFY (défaut DefaultNotifyChannel) ; "-" désactive l'écoute
	Retention     time.Duration // rétention des lignes publiées (défaut 7 j, comme le flux NATS) ; négatif = jamais purgé
	Log           *slog.Logger
}

func (r *Relay) defaults() {
	if r.Batch <= 0 {
		r.Batch = 100
	}
	if r.Interval <= 0 {
		r.Interval = 60 * time.Second
	}
	if r.BaseDelay <= 0 {
		r.BaseDelay = time.Second
	}
	if r.MaxDelay <= 0 {
		r.MaxDelay = 5 * time.Minute
	}
	if r.NotifyChannel == "" {
		r.NotifyChannel = DefaultNotifyChannel
	}
	if r.Retention == 0 {
		r.Retention = 7 * 24 * time.Hour
	}
	if r.Log == nil {
		r.Log = slog.Default()
	}
}

// Run relaie jusqu'à l'annulation du contexte : il vide l'outbox, puis attend une notification, l'heure de reprise
// d'une ligne en échec, ou le filet du ticker — le premier des trois.
func (r *Relay) Run(ctx context.Context) {
	r.defaults()
	woken := r.listen(ctx)
	go r.purge(ctx)
	for {
		wake := r.Interval
		for {
			n, retry, err := r.runOnce(ctx)
			if err != nil {
				r.Log.Error("outbox: relais", "err", err)
				break
			}
			if retry > 0 && retry < wake {
				wake = retry
			}
			if n < r.Batch {
				break
			}
		}
		t := time.NewTimer(wake)
		select {
		case <-ctx.Done():
			t.Stop()
			return
		case <-woken:
		case <-t.C:
		}
		t.Stop()
	}
}

// purge supprime une fois par jour les lignes publiées plus vieilles que la rétention : sans cela la table `outbox`
// grossit indéfiniment (stockage facturé, sauvegardes plus lourdes). Une ligne purgée a déjà été publiée ; le flux
// NATS la conserve aussi longtemps.
func (r *Relay) purge(ctx context.Context) {
	if r.Retention < 0 {
		return
	}
	t := time.NewTicker(24 * time.Hour)
	defer t.Stop()
	for {
		if n, err := PurgePublished(ctx, r.Pool, time.Now().Add(-r.Retention)); err != nil {
			if ctx.Err() != nil {
				return
			}
			r.Log.Warn("outbox: purge des lignes publiées", "err", err)
		} else if n > 0 {
			r.Log.Info("outbox: lignes publiées purgées", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// listen écoute NOTIFY sur une connexion dédiée et signale chaque réveil. Renvoie nil si l'écoute est désactivée :
// le relais retombe alors sur le seul ticker. À chaque reprise après coupure, un réveil est forcé, car une
// notification a pu être émise pendant la coupure.
func (r *Relay) listen(ctx context.Context) <-chan struct{} {
	if r.Pool == nil || r.NotifyChannel == "-" {
		return nil
	}
	ch := make(chan struct{}, 1)
	go func() {
		for ctx.Err() == nil {
			err := r.listenOnce(ctx, ch)
			if ctx.Err() != nil {
				return
			}
			r.Log.Warn("outbox: écoute des notifications interrompue, reprise", "err", err)
			select {
			case <-ctx.Done():
				return
			case <-time.After(r.BaseDelay):
			}
			wake(ch) // rattrapage immédiat de ce qui a pu arriver pendant la coupure
		}
	}()
	return ch
}

func (r *Relay) listenOnce(ctx context.Context, ch chan<- struct{}) error {
	conn, err := r.Pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, `LISTEN `+pgx.Identifier{r.NotifyChannel}.Sanitize()); err != nil {
		return err
	}
	for {
		if _, err := conn.Conn().WaitForNotification(ctx); err != nil {
			return err
		}
		wake(ch)
	}
}

func wake(ch chan<- struct{}) {
	select {
	case ch <- struct{}{}:
	default: // un réveil est déjà en attente : inutile d'en empiler un second
	}
}

// RunOnce traite un lot et renvoie le nombre de lignes examinées.
func (r *Relay) RunOnce(ctx context.Context) (int, error) {
	n, _, err := r.runOnce(ctx)
	return n, err
}

// runOnce traite un lot et renvoie le nombre de lignes examinées ainsi que le délai de reprise le plus court
// programmé pour une ligne en échec (0 si aucune n'a échoué). Le lot est verrouillé (FOR UPDATE SKIP LOCKED) : des
// relais concurrents prennent des lots différents. Une ligne publiée est marquée dans la même transaction ; si le
// processus s'arrête entre publication et validation, la ligne est republiée avec le MÊME identifiant, que le bus
// déduplique (au moins une fois côté relais, une seule fois côté effet grâce aux consommateurs idempotents).
func (r *Relay) runOnce(ctx context.Context) (int, time.Duration, error) {
	r.defaults()
	n := 0
	var soonest time.Duration
	err := func() (err error) {
		tx, err := r.Pool.Begin(ctx)
		if err != nil {
			return err
		}
		defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
		rows, err := tx.Query(ctx, `SELECT id::text, subject, payload, attempts FROM outbox
			WHERE published_at IS NULL AND next_attempt_at <= now()
			ORDER BY created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED`, r.Batch)
		if err != nil {
			return err
		}
		type row struct {
			id, subject string
			payload     []byte
			attempts    int
		}
		var batch []row
		for rows.Next() {
			var x row
			if err := rows.Scan(&x.id, &x.subject, &x.payload, &x.attempts); err != nil {
				rows.Close()
				return err
			}
			batch = append(batch, x)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		n = len(batch)
		b := &pgx.Batch{}
		for _, x := range batch {
			if perr := r.Bus.Publish(ctx, x.subject, x.id, x.payload); perr != nil {
				delay := r.BaseDelay << min(x.attempts, 20)
				if delay > r.MaxDelay || delay <= 0 {
					delay = r.MaxDelay
				}
				if soonest == 0 || delay < soonest {
					soonest = delay
				}
				b.Queue(`UPDATE outbox SET attempts = attempts + 1, last_error = $2, next_attempt_at = now() + $3::interval WHERE id = $1`,
					x.id, perr.Error(), fmt.Sprintf("%d milliseconds", delay.Milliseconds()))
				continue
			}
			b.Queue(`UPDATE outbox SET published_at = now(), last_error = NULL WHERE id = $1`, x.id)
		}
		if n > 0 {
			if err := tx.SendBatch(ctx, b).Close(); err != nil {
				return err
			}
		}
		return tx.Commit(ctx)
	}()
	return n, soonest, err
}
