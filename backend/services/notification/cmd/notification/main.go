// Commande notification : écoute les événements et envoie les e-mails décrits par la TABLE DES RÈGLES
// (internal/domain/routing.go). Aucun autre code n'a le droit de décider d'un envoi.
//
// Les gabarits vivent en base (table `templates`) : corriger un texte ou ajouter une langue ne demande aucun
// déploiement. Les secrets (clé Resend) sont lus dans l'environnement et ne sont jamais journalisés.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	notificationv1 "github.com/theb20/FILTER/backend/pkg/gen/notification/v1"
	"github.com/theb20/FILTER/backend/pkg/logx"
	"github.com/theb20/FILTER/backend/pkg/natsbus"
	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/eventmap"
	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/grpcserver"
	identitydirectory "github.com/theb20/FILTER/backend/services/notification/internal/adapters/identity"
	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/postgres"
	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/resend"
	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/resendhook"
	"github.com/theb20/FILTER/backend/services/notification/internal/application"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
)

// webhookPath : chemin des notifications du fournisseur d'envoi. À recopier dans le tableau de bord Resend.
const webhookPath = "/webhooks/resend"

func getenv(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func main() {
	log := logx.New(os.Stdout, "notification", slog.LevelInfo)
	// Commandes d'EXPLOITATION : elles agissent puis rendent la main, sans démarrer le service.
	if len(os.Args) > 1 {
		if err := command(log, os.Args[1], os.Args[2:]); err != nil {
			log.Error("commande", "error", err.Error())
			os.Exit(1)
		}
		return
	}
	if err := run(log); err != nil {
		log.Error("arrêt", "error", err.Error())
		os.Exit(1)
	}
}

// command exécute une commande d'exploitation sur la liste de blocage. Rien ici n'envoie d'e-mail.
func command(log *slog.Logger, name string, args []string) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL est obligatoire")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	st, err := postgres.New(ctx, url)
	if err != nil {
		return err
	}
	defer st.Close()
	switch name {
	case "blocks":
		list, err := st.Blocks(ctx, 200)
		if err != nil {
			return err
		}
		if len(list) == 0 {
			fmt.Println("aucune adresse bloquée")
			return nil
		}
		// La sortie est destinée à une personne qui diagnostique : l'adresse y est ENTIÈRE, contrairement aux
		// journaux. Elle ne quitte pas le terminal.
		for _, b := range list {
			fmt.Printf("%s\t%s\t%s\t%s\n", b.CreatedAt.UTC().Format("2006-01-02 15:04"), b.Reason, b.Email, b.Detail)
		}
		return nil
	case "unblock":
		if len(args) != 1 {
			return errors.New("usage : notification unblock <adresse>")
		}
		removed, err := st.Unblock(ctx, args[0])
		if err != nil {
			return err
		}
		if !removed {
			fmt.Println("cette adresse n'était pas bloquée")
			return nil
		}
		// Un déblocage se journalise : il rouvre l'envoi vers une adresse que le fournisseur avait refusée.
		log.Warn("adresse débloquée", "email", application.MaskEmail(args[0]))
		fmt.Println("adresse débloquée")
		return nil
	}
	return fmt.Errorf("commande %q inconnue (blocks, unblock <adresse>)", name)
}

func run(log *slog.Logger) error {
	env := getenv("ENV", "dev")
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL est obligatoire")
	}
	natsURL := os.Getenv("NATS_URL")
	if natsURL == "" {
		return errors.New("NATS_URL est obligatoire")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	mctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()

	if err := postgres.Migrate(mctx, url); err != nil {
		return err
	}
	st, err := postgres.New(mctx, url)
	if err != nil {
		return err
	}
	defer st.Close()

	identityConn, err := grpc.NewClient(
		getenv("IDENTITY_ADDR", "127.0.0.1:9001"),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	)
	if err != nil {
		return fmt.Errorf("connexion gRPC identity : %w", err)
	}
	defer identityConn.Close()

	sender, err := resend.New(resend.Sender{
		APIKey:  os.Getenv("RESEND_API_KEY"),
		From:    getenv("MAIL_FROM", "Expertises Services Holding <onboarding@resend.dev>"),
		ReplyTo: os.Getenv("MAIL_REPLY_TO"),
		BaseURL: getenv("RESEND_BASE_URL", ""),
	})
	if err != nil {
		return err
	}

	// Les deux bases des liens d'action viennent de la CONFIGURATION. Une base fournie par un événement serait
	// un vecteur d'hameçonnage : le gabarit ne choisit que « site » ou « backoffice ».
	brand := domain.Brand{
		Name:          getenv("BRAND_NAME", "Expertises Services Holding"),
		BaseURL:       getenv("SITE_URL", "http://localhost:5173"),
		BackofficeURL: getenv("BACKOFFICE_URL", "http://localhost:3100"),
	}
	engine := application.New(application.Config{
		Templates:   st,
		Sender:      sender,
		Decoder:     eventmap.Decoder{},
		FieldNames:  eventmap.Decoder{},
		Suppression: st,
		Directory:   identitydirectory.NewDirectory(identityv1.NewIdentityServiceClient(identityConn)),
		Brand:       brand,
		Log:         log,
	})

	// SUJETS ÉCOUTÉS. `identity.>` en fait partie depuis la bascule : le puits d'envoi du service identity a été
	// retiré le même jour, et ce service est désormais le SEUL à envoyer un e-mail. Deux consommateurs sur le
	// même sujet enverraient deux fois le même message.
	subjects := strings.Split(getenv("NOTIFICATION_SUBJECTS", "identity.>,order.>,payment.>,quote.>,support.>,content.>,notification.>"), ",")
	stream := getenv("NATS_STREAM", "IDENTITY")

	// UNE seule connexion, en ATTACHE : ce service CONSOMME, il ne publie pas. Déclarer les sujets du flux
	// ici en effacerait ceux du producteur — le relais de l'outbox d'identity se mettrait à répondre
	// « no response from stream » et plus aucun e-mail ne partirait.
	//
	// Le flux est créé par le service qui publie. Au premier démarrage d'une installation, il peut ne pas
	// exister encore : on attend, sans jamais le créer à sa place.
	var bus *natsbus.Bus
	for {
		var err error
		if bus, err = natsbus.Attach(mctx, natsURL, stream); err == nil {
			break
		}
		log.Warn("flux pas encore disponible, nouvelle tentative", "stream", stream, "err", err.Error())
		select {
		case <-mctx.Done():
			return fmt.Errorf("flux %s indisponible : %w", stream, err)
		case <-time.After(2 * time.Second):
		}
	}
	defer bus.Close()

	var stops []func()
	defer func() {
		for _, s := range stops {
			s()
		}
	}()
	for _, subj := range subjects {
		subj = strings.TrimSpace(subj)
		if subj == "" {
			continue
		}
		// Un consommateur durable PAR sujet : le nom dérive du sujet, pour que deux abonnements ne se
		// disputent pas la même file.
		durable := "notification_" + strings.NewReplacer(".", "_", ">", "all", "*", "any").Replace(subj)
		s, err := bus.Subscribe(ctx, durable, subj, func(ctx context.Context, subject string, b []byte) error {
			return engine.Handle(ctx, subject, b)
		})
		if err != nil {
			// Le flux ne porte pas encore ce sujet : le service producteur n'existe pas. Les règles qui en
			// dépendent sont « planifiées », donc inertes ; refuser de démarrer priverait d'e-mails tous les
			// sujets déjà en service.
			log.Warn("sujet non servi par le flux : abonnement ignoré", "subject", subj, "stream", stream, "err", err.Error())
			continue
		}
		stops = append(stops, s)
		log.Info("abonnement actif", "subject", subj, "durable", durable)
	}

	// FLUX SECONDAIRES : un flux par service producteur (PAYMENT : paiements, service finance ; ORDER : commandes,
	// service orders). Chacun est
	// créé par son producteur et peut apparaître APRÈS le démarrage de ce service : on s'y rattache en tâche de fond,
	// sans jamais bloquer les e-mails déjà en service. Seuls les sujets que le flux porte sont écoutés.
	var extraMu sync.Mutex
	for _, name := range strings.Split(getenv("NATS_EXTRA_STREAMS", "PAYMENT,ORDER"), ",") {
		if name = strings.TrimSpace(name); name == "" || name == stream {
			continue
		}
		go func(name string) {
			var xb *natsbus.Bus
			for {
				var err error
				if xb, err = natsbus.Attach(ctx, natsURL, name); err == nil {
					break
				}
				select {
				case <-ctx.Done():
					return
				case <-time.After(5 * time.Second):
				}
			}
			for _, subj := range subjects {
				subj = strings.TrimSpace(subj)
				if subj == "" {
					continue
				}
				durable := "notification_" + strings.NewReplacer(".", "_", ">", "all", "*", "any").Replace(subj)
				s, err := xb.Subscribe(ctx, durable, subj, func(ctx context.Context, subject string, b []byte) error {
					return engine.Handle(ctx, subject, b)
				})
				if err != nil {
					continue // sujet porté par un autre flux
				}
				extraMu.Lock()
				stops = append(stops, s)
				extraMu.Unlock()
				log.Info("abonnement actif", "subject", subj, "stream", name, "durable", durable)
			}
			// Durée de vie du SERVICE, pas celle du démarrage (2 min) : sinon la connexion se fermait seule et plus
			// aucun e-mail de commande ni de paiement ne partait passé ce délai.
			<-ctx.Done()
			xb.Close()
		}(name)
	}

	// ENTRÉE HTTP : les notifications du fournisseur d'envoi (rebonds, plaintes) et les sondes de vie.
	//
	// Sans RESEND_WEBHOOK_SECRET, l'endpoint des notifications n'est PAS publié. Un endpoint ouvert
	// laisserait n'importe qui faire bloquer l'adresse de n'importe qui, donc la couper de la récupération de
	// son compte : mieux vaut ne pas recevoir les rebonds que de les accepter de tout le monde.
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := st.Ping(r.Context()); err != nil {
			http.Error(w, "base indisponible", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	if secret := os.Getenv("RESEND_WEBHOOK_SECRET"); secret != "" {
		v, err := resendhook.NewVerifier(secret)
		if err != nil {
			return fmt.Errorf("RESEND_WEBHOOK_SECRET : %w", err)
		}
		mux.Handle(webhookPath, resendhook.Handler(v, application.Deliverability{Blocker: st, Log: log}, log))
		log.Info("notifications du fournisseur acceptées", "path", webhookPath)
	} else {
		log.Warn(resendhook.ErrDisabled.Error() + " : les rebonds et les plaintes ne seront pas enregistrés")
	}
	srv := &http.Server{
		Addr:              getenv("NOTIFICATION_HTTP_ADDR", "127.0.0.1:9006"),
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("serveur HTTP arrêté", "error", err.Error())
		}
	}()
	defer func() {
		sctx, scancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer scancel()
		_ = srv.Shutdown(sctx)
	}()
	log.Info("écoute HTTP", "addr", srv.Addr)

	// SURFACE D'ADMINISTRATION (gRPC), pour le backoffice via le gateway : contenu des e-mails et liste de
	// blocage. Elle ne peut DÉCLENCHER aucun envoi — le seul chemin d'envoi reste la table des règles appliquée
	// aux événements.
	gaddr := getenv("NOTIFICATION_GRPC_ADDR", ":9007")
	lis, err := net.Listen("tcp", gaddr)
	if err != nil {
		return err
	}
	grpcSrv := grpc.NewServer()
	notificationv1.RegisterNotificationServiceServer(grpcSrv, &grpcserver.Server{
		Store: st, Preview: engine, Brand: brand, Log: log,
	})
	hs := health.NewServer()
	healthpb.RegisterHealthServer(grpcSrv, hs)
	hs.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)
	go func() {
		if err := grpcSrv.Serve(lis); err != nil {
			log.Error("serveur gRPC arrêté", "error", err.Error())
		}
	}()
	defer func() {
		done := make(chan struct{})
		go func() { grpcSrv.GracefulStop(); close(done) }()
		select {
		case <-done:
		case <-time.After(15 * time.Second):
			grpcSrv.Stop()
		}
	}()
	log.Info("écoute gRPC", "addr", gaddr)

	log.Info("notification démarré", "env", env, "règles actives", len(domain.LiveEvents()))
	<-ctx.Done()
	log.Info("arrêt demandé")
	return nil
}
