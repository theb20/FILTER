// Package application : le MOTEUR du service notification. Il ne décide jamais d'un envoi par lui-même — il
// applique la table des règles (domain.Rules), qui est la seule source de vérité sur qui reçoit quoi.
package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

// ErrNoTemplate : la règle existe mais son gabarit n'est pas en base. L'événement est acquitté (le rejouer ne
// créerait pas le gabarit) et le défaut est journalisé pour correction.
var ErrNoTemplate = errors.New("gabarit absent")

// Templates lit les gabarits. La clé est (TemplateKey, locale) ; l'implémentation retombe sur le français.
type Templates interface {
	Get(ctx context.Context, key, locale string) (domain.Template, error)
}

// Sender remet le message au fournisseur d'envoi.
type Sender interface {
	Send(ctx context.Context, m domain.Message, html, text string) error
}

// Directory résout les destinataires qui ne voyagent PAS dans l'événement : titulaire d'un compte, client d'une
// commande, personnel détenant une permission. Tant que les services concernés n'existent pas, une
// implémentation peut renvoyer ErrAudienceUnsupported : la règle est alors inerte, sans erreur bruyante.
type Directory interface {
	User(ctx context.Context, userID string) (email, locale string, err error)
	OrderCustomer(ctx context.Context, orderID string) (email, locale string, err error)
	StaffWithPermission(ctx context.Context, permission string) ([]Recipient, error)
}

// ErrAudienceUnsupported : l'audience demandée exige un service qui n'est pas encore construit.
var ErrAudienceUnsupported = errors.New("audience non résolue : service absent")

// Recipient est un destinataire résolu.
type Recipient struct{ Email, Locale string }

// ErrAlreadySent : l'expéditeur a reconnu la clé d'idempotence d'un message DÉJÀ accepté. Ce n'est pas un
// échec : il ne faut ni renvoyer, ni alerter. C'est le résultat normal d'un rejeu de la file.
var ErrAlreadySent = errors.New("message déjà envoyé (clé d'idempotence déjà utilisée)")

// Permanent marque une erreur d'envoi qui ne sera JAMAIS acceptée (adresse invalide, expéditeur non vérifié).
// Le moteur l'acquitte au lieu de rejouer : bloquer la file sur un message impossible à délivrer retarderait
// tous les suivants. Les erreurs réseau et les 5xx, elles, n'implémentent pas cette interface et sont rejouées.
type Permanent interface{ Permanent() bool }

func permanent(err error) bool {
	var p Permanent
	return errors.As(err, &p) && p.Permanent()
}

type msgIDKey struct{}

// WithMessageID attache l'identifiant de l'événement, utilisé comme clé d'idempotence par l'expéditeur :
// un rejeu du même événement ne produit pas un second e-mail.
func WithMessageID(ctx context.Context, id string) context.Context {
	if id == "" {
		return ctx
	}
	return context.WithValue(ctx, msgIDKey{}, id)
}

// MessageID rend l'identifiant attaché au contexte, vide s'il n'y en a pas.
func MessageID(ctx context.Context) string {
	s, _ := ctx.Value(msgIDKey{}).(string)
	return s
}

// WithDeliveryID derives a stable idempotency key for one recipient and template of an event.
// One event can legitimately produce several emails (for example the customer receipt and a staff alert).
func WithDeliveryID(ctx context.Context, template, email string) context.Context {
	eventID := MessageID(ctx)
	if eventID == "" {
		return ctx
	}
	sum := sha256.Sum256([]byte(strings.Join([]string{
		eventID, template, strings.ToLower(strings.TrimSpace(email)),
	}, "\x00")))
	return context.WithValue(ctx, msgIDKey{}, "ff-notification-"+hex.EncodeToString(sum[:]))
}

// Decoder transforme la charge utile d'un événement en champs texte, nommés comme dans le contrat
// (proto/events/v1). C'est ce qui permet à une règle de désigner un champ par son nom.
type Decoder interface {
	Fields(subject string, payload []byte) (map[string]string, error)
}

// Suppression dit si une adresse est bloquée DÉFINITIVEMENT (rebond permanent, plainte pour pourriel). Un
// message obligatoire passe outre une désinscription, jamais outre un blocage : une adresse morte ou qui nous
// a signalés coûte la réputation du domaine.
type Suppression interface {
	Blocked(ctx context.Context, email string) (bool, error)
}

type Config struct {
	Templates   Templates
	Sender      Sender
	Directory   Directory
	Decoder     Decoder
	Suppression Suppression
	// FieldNames : sert UNIQUEMENT à la prévisualisation, pour dire quels marqueurs resteront sans valeur.
	FieldNames FieldNamer
	Brand      domain.Brand
	Log        *slog.Logger
}

type Engine struct{ Config }

func New(c Config) *Engine {
	if c.Log == nil {
		c.Log = slog.Default()
	}
	return &Engine{Config: c}
}

// Handle traite UN événement : il peut produire zéro, un ou plusieurs e-mails (une demande de devis en produit
// deux : l'accusé au client et l'alerte aux commerciaux).
//
// L'erreur renvoyée demande un REJEU. Tout ce qui ne sera jamais acceptable (gabarit absent, adresse bloquée,
// audience non résolue) est journalisé puis acquitté : bloquer la file sur un message impossible à délivrer
// retarderait tous les suivants.
func (e *Engine) Handle(ctx context.Context, subject string, payload []byte) error {
	rules := domain.RulesFor(subject)
	if len(rules) == 0 {
		return nil // aucun e-mail pour cet événement : ce n'est pas une anomalie
	}
	fields, err := e.Decoder.Fields(subject, payload)
	if err != nil {
		e.Log.Warn("événement illisible : aucun e-mail", "subject", subject, "err", err.Error())
		return nil // rejouer ne le rendra pas lisible
	}
	ctx = WithMessageID(ctx, fields["__event_id"])
	var retry error
	for _, r := range rules {
		if r.Status != domain.Live {
			continue // règle planifiée : écrite, testée, inerte
		}
		if err := e.apply(ctx, r, subject, fields); err != nil {
			retry = errors.Join(retry, err)
		}
	}
	return retry
}

func (e *Engine) apply(ctx context.Context, r domain.Rule, subject string, fields map[string]string) error {
	recipients, err := e.recipients(ctx, r, fields)
	switch {
	case errors.Is(err, ErrAudienceUnsupported):
		e.Log.Info("règle inerte : audience non résolue", "event", subject, "template", r.TemplateKey)
		return nil
	case err != nil:
		return fmt.Errorf("destinataires de %s : %w", r.TemplateKey, err) // technique : rejouer
	}
	for _, to := range recipients {
		if err := e.sendOne(ctx, r, subject, fields, to); err != nil {
			return err
		}
	}
	return nil
}

func (e *Engine) sendOne(ctx context.Context, r domain.Rule, subject string, fields map[string]string, to Recipient) error {
	if to.Email == "" {
		return nil
	}
	if e.Suppression != nil {
		blocked, err := e.Suppression.Blocked(ctx, to.Email)
		if err != nil {
			return fmt.Errorf("liste de blocage : %w", err) // technique : rejouer
		}
		if blocked {
			// Un message OBLIGATOIRE perdu (code de vérification, alerte de sécurité) laisse la personne
			// sans recours : ce cas s'alerte, pour qu'un blocage à tort se voie dans les journaux.
			// Le blocage reste prioritaire — une adresse morte ou qui nous a signalés coûte la réputation du
			// domaine, donc les e-mails de TOUT LE MONDE. Il se défait par « unblock ».
			if r.Mandatory {
				e.Log.Warn("adresse bloquée : message OBLIGATOIRE non envoyé", "template", r.TemplateKey, "to", maskEmail(to.Email))
			} else {
				e.Log.Info("adresse bloquée : aucun envoi", "template", r.TemplateKey, "to", maskEmail(to.Email))
			}
			return nil
		}
	}
	locale := domain.NormalizeLocale(to.Locale)
	key := templateKey(r, fields)
	tpl, err := e.Templates.Get(ctx, key, locale)
	switch {
	case errors.Is(err, ErrNoTemplate):
		e.Log.Error("gabarit absent : e-mail non envoyé", "template", r.TemplateKey, "locale", locale, "event", subject)
		return nil // rejouer ne créera pas le gabarit
	case err != nil:
		return fmt.Errorf("gabarit %s : %w", r.TemplateKey, err)
	}
	m := domain.Render(tpl, e.Brand, fields, to.Email)
	html, text, err := m.HTML(e.Brand, domain.LabelsFor(locale))
	if err != nil {
		e.Log.Error("rendu impossible", "template", r.TemplateKey, "err", err.Error())
		return nil // un gabarit cassé ne se répare pas par un rejeu
	}
	if err := e.Sender.Send(WithDeliveryID(ctx, key, to.Email), m, html, text); err != nil {
		if errors.Is(err, ErrAlreadySent) {
			e.Log.Info("e-mail déjà envoyé, rejeu ignoré", "event", subject, "template", r.TemplateKey, "to", maskEmail(to.Email))
			return nil
		}
		if permanent(err) {
			e.Log.Error("e-mail refusé définitivement", "template", r.TemplateKey, "to", maskEmail(to.Email), "err", err.Error())
			return nil
		}
		return fmt.Errorf("envoi de %s : %w", r.TemplateKey, err)
	}
	e.Log.Info("e-mail envoyé", "event", subject, "template", r.TemplateKey, "locale", locale, "to", maskEmail(to.Email))
	return nil
}

// templateKey rend la clé effective : « clé#valeur » quand la règle désigne un champ de variante.
func templateKey(r domain.Rule, fields map[string]string) string {
	if r.VariantField == "" {
		return r.TemplateKey
	}
	if v := strings.TrimSpace(fields[r.VariantField]); v != "" {
		return r.TemplateKey + "#" + v
	}
	return r.TemplateKey
}

// recipients résout l'audience de la règle.
func (e *Engine) recipients(ctx context.Context, r domain.Rule, fields map[string]string) ([]Recipient, error) {
	switch r.To {
	case domain.ToEventField:
		return []Recipient{{Email: fields[r.Field], Locale: fields["locale"]}}, nil
	case domain.ToUser:
		email, locale, err := e.dir().User(ctx, fields["user_id"])
		if err != nil {
			return nil, err
		}
		return []Recipient{{Email: email, Locale: locale}}, nil
	case domain.ToOrderCustomer:
		email, locale, err := e.dir().OrderCustomer(ctx, fields["order_id"])
		if err != nil {
			return nil, err
		}
		return []Recipient{{Email: email, Locale: locale}}, nil
	case domain.ToStaffWithPermission:
		return e.dir().StaffWithPermission(ctx, r.Permission)
	}
	return nil, fmt.Errorf("audience inconnue : %v", r.To)
}

func (e *Engine) dir() Directory {
	if e.Directory == nil {
		return unavailable{}
	}
	return e.Directory
}

// unavailable : aucun annuaire câblé. Les règles concernées restent inertes au lieu de faire échouer la file.
type unavailable struct{}

func (unavailable) User(context.Context, string) (string, string, error) {
	return "", "", ErrAudienceUnsupported
}
func (unavailable) OrderCustomer(context.Context, string) (string, string, error) {
	return "", "", ErrAudienceUnsupported
}
func (unavailable) StaffWithPermission(context.Context, string) ([]Recipient, error) {
	return nil, ErrAudienceUnsupported
}

// maskEmail ne laisse dans les journaux que de quoi reconnaître une adresse, jamais de quoi la réutiliser.
func maskEmail(e string) string {
	at := strings.LastIndexByte(e, '@')
	if at <= 0 {
		return "***"
	}
	return e[:1] + "***" + e[at:]
}
