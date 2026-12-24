// Commande orders : panier, commandes et stock (commande directe, phase 1).
package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	cartv1 "github.com/theb20/FILTER/backend/pkg/gen/cart/v1"
	catalogv1 "github.com/theb20/FILTER/backend/pkg/gen/catalogadmin/v1"
	contentv1 "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	fulfillmentv1 "github.com/theb20/FILTER/backend/pkg/gen/fulfillment/v1"
	orderv1 "github.com/theb20/FILTER/backend/pkg/gen/order/v1"
	paymentv1 "github.com/theb20/FILTER/backend/pkg/gen/payment/v1"
	"github.com/theb20/FILTER/backend/pkg/logx"
	"github.com/theb20/FILTER/backend/pkg/natsbus"
	"github.com/theb20/FILTER/backend/pkg/outbox"
	"github.com/theb20/FILTER/backend/services/orders/internal/adapters/clients"
	"github.com/theb20/FILTER/backend/services/orders/internal/adapters/grpcserver"
	"github.com/theb20/FILTER/backend/services/orders/internal/adapters/postgres"
	"github.com/theb20/FILTER/backend/services/orders/internal/application"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/protobuf/proto"
)

func getenv(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func main() {
	log := logx.New(os.Stdout, "orders", slog.LevelInfo)
	if err := run(log); err != nil {
		log.Error("arrêt", "error", err.Error())
		os.Exit(1)
	}
}

func dial(name, addr string) (*grpc.ClientConn, error) {
	if addr == "" {
		return nil, errors.New(name + " est obligatoire")
	}
	return grpc.NewClient(addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
}

func run(log *slog.Logger) error {
	env := getenv("ENV", "dev")
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL est obligatoire")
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

	// Services lus : prix et fiches (catalog), réglages commerce, zones et codes promo (content), moyens et fenêtres
	// de paiement (finance).
	catConn, err := dial("CATALOG_ADDR", os.Getenv("CATALOG_ADDR"))
	if err != nil {
		return err
	}
	defer catConn.Close()
	cmsConn, err := dial("CONTENT_ADDR", os.Getenv("CONTENT_ADDR"))
	if err != nil {
		return err
	}
	defer cmsConn.Close()
	finConn, err := dial("FINANCE_ADDR", os.Getenv("FINANCE_ADDR"))
	if err != nil {
		return err
	}
	defer finConn.Close()

	// Événements : `order.>` (flux ORDER, produit ici, écouté par notification) et `audit.>` (journal d'audit).
	natsURL := os.Getenv("NATS_URL")
	if natsURL == "" {
		return errors.New("NATS_URL est obligatoire (événements de commande et audit)")
	}
	bus, err := natsbus.Connect(mctx, natsURL, getenv("NATS_AUDIT_STREAM", "AUDIT"), "audit.>")
	if err != nil {
		return err
	}
	defer bus.Close()
	orderBus, err := natsbus.Connect(mctx, natsURL, getenv("NATS_ORDER_STREAM", "ORDER"), "order.>")
	if err != nil {
		return err
	}
	orderBus.Close()
	go (&outbox.Relay{Pool: st.Pool, Bus: bus, Log: log}).Run(ctx)

	svc := application.New(application.Config{Store: st, Events: &outbox.Publisher{},
		Catalog:  clients.Catalog{C: catalogv1.NewCatalogAdminServiceClient(catConn)},
		Content:  &clients.Content{C: contentv1.NewContentAdminServiceClient(cmsConn)},
		Payments: clients.Payments{C: paymentv1.NewPaymentServiceClient(finConn)}})

	// Paiements (flux PAYMENT, produit par finance) : la commande passe « payée » ou « échec ». Le flux peut apparaître
	// après ce service : rattachement en tâche de fond.
	go consumePayments(ctx, log, natsURL, getenv("NATS_PAYMENT_STREAM", "PAYMENT"), st, svc)

	// Échéances : prépaiements non payés à annuler, réservations échues à libérer.
	every, _ := strconv.Atoi(getenv("ORDERS_SWEEP_SECONDS", "60"))
	go func() {
		t := time.NewTicker(time.Duration(max(every, 10)) * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if n, err := svc.Sweep(ctx); err != nil {
					log.Warn("échéances : passage interrompu", "err", err.Error())
				} else if n > 0 {
					log.Info("échéances : commandes annulées faute de paiement", "count", n)
				}
			}
		}
	}()

	lis, err := net.Listen("tcp", getenv("ORDERS_GRPC_ADDR", ":9008"))
	if err != nil {
		return err
	}
	srv := grpc.NewServer()
	cartv1.RegisterCartServiceServer(srv, &grpcserver.Cart{Svc: svc})
	orderv1.RegisterOrderServiceServer(srv, &grpcserver.Order{Svc: svc})
	fulfillmentv1.RegisterFulfillmentServiceServer(srv, &grpcserver.Fulfillment{Svc: svc})
	hs := health.NewServer()
	healthpb.RegisterHealthServer(srv, hs)
	hs.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)
	go func() {
		<-ctx.Done()
		done := make(chan struct{})
		go func() { srv.GracefulStop(); close(done) }()
		select {
		case <-done:
		case <-time.After(15 * time.Second):
			srv.Stop()
		}
	}()
	log.Info("orders démarré", "addr", lis.Addr().String(), "env", env)
	return srv.Serve(lis)
}

func consumePayments(ctx context.Context, log *slog.Logger, natsURL, stream string, st *postgres.Store, svc *application.Service) {
	var pb *natsbus.Bus
	for {
		var err error
		if pb, err = natsbus.Attach(ctx, natsURL, stream); err == nil {
			break
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
	}
	defer pb.Close()
	handle := func(ctx context.Context, subject string, raw []byte) error {
		env := &eventsv1.Envelope{}
		if err := proto.Unmarshal(raw, env); err != nil {
			log.Warn("paiement : événement illisible ignoré", "subject", subject)
			return nil
		}
		_, err := outbox.Process(ctx, st.Pool, "orders", env.GetEventId(), func(ctx context.Context) error {
			switch subject {
			case "payment.succeeded.v1":
				m := &eventsv1.PaymentSucceeded{}
				if err := proto.Unmarshal(env.GetPayload(), m); err != nil {
					return nil
				}
				amount, _ := strconv.ParseInt(m.GetAmount().GetAmount(), 10, 64)
				return svc.PaymentSucceeded(ctx, m.GetOrderId(), m.GetPaymentId(), amount)
			case "payment.failed.v1":
				m := &eventsv1.PaymentFailed{}
				if err := proto.Unmarshal(env.GetPayload(), m); err != nil {
					return nil
				}
				return svc.PaymentFailed(ctx, m.GetOrderId())
			}
			return nil
		})
		if err != nil {
			log.Warn("paiement : traitement à reprendre", "subject", subject, "err", err.Error())
		}
		return err
	}
	for _, subj := range []string{"payment.succeeded.v1", "payment.failed.v1"} {
		durable := "orders_" + map[string]string{"payment.succeeded.v1": "payment_succeeded", "payment.failed.v1": "payment_failed"}[subj]
		if _, err := pb.Subscribe(ctx, durable, subj, handle); err != nil {
			log.Warn("paiement : abonnement impossible", "subject", subj, "err", err.Error())
			continue
		}
		log.Info("abonnement actif", "subject", subj, "stream", stream)
	}
	<-ctx.Done()
}
