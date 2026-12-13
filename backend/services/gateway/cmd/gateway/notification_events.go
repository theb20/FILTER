package main

import (
	"context"
	"log/slog"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/theb20/FILTER/backend/services/gateway/internal/server"
)

func runNotificationEvents(ctx context.Context, url string, hub *server.AlertHub, log *slog.Logger) {
	if url == "" {
		log.Warn("NATS_URL absent : alertes temps réel désactivées")
		return
	}
	for ctx.Err() == nil {
		conn, err := nats.Connect(url, nats.Name("filterfinder-gateway-alerts"), nats.MaxReconnects(-1), nats.ReconnectWait(time.Second))
		if err != nil {
			log.Error("connexion NATS des alertes impossible", "error", err.Error())
			if !waitForRetry(ctx) {
				return
			}
			continue
		}

		closed := make(chan struct{})
		conn.SetClosedHandler(func(*nats.Conn) { close(closed) })
		conn.SetDisconnectErrHandler(func(_ *nats.Conn, err error) {
			hub.SetAvailable(false)
			if err != nil {
				log.Warn("connexion NATS des alertes interrompue", "error", err.Error())
			} else {
				log.Warn("connexion NATS des alertes interrompue")
			}
		})
		conn.SetReconnectHandler(func(*nats.Conn) {
			hub.SetAvailable(true)
			log.Info("connexion NATS des alertes rétablie")
		})

		var subscribeErr error
		for _, subject := range []string{"audit.>", "order.>", "payment.>"} {
			_, subscribeErr = conn.Subscribe(subject, func(msg *nats.Msg) {
				if err := hub.Publish(msg.Subject, msg.Data); err != nil {
					log.Warn("événement de notification ignoré", "subject", msg.Subject, "error", err.Error())
				}
			})
			if subscribeErr != nil {
				break
			}
		}
		if subscribeErr == nil {
			subscribeErr = conn.FlushTimeout(5 * time.Second)
		}
		if subscribeErr != nil {
			log.Error("abonnement NATS des alertes impossible", "error", subscribeErr.Error())
			conn.Close()
			if !waitForRetry(ctx) {
				return
			}
			continue
		}
		hub.SetAvailable(true)
		log.Info("abonné aux événements de notification", "subjects", "audit.>, order.>, payment.>")

		select {
		case <-ctx.Done():
			hub.SetAvailable(false)
			conn.Close()
			return
		case <-closed:
			hub.SetAvailable(false)
		}
		if !waitForRetry(ctx) {
			return
		}
	}
}

func waitForRetry(ctx context.Context) bool {
	timer := time.NewTimer(5 * time.Second)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
