package server

import (
	"net/http/httptest"
	"testing"

	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"google.golang.org/protobuf/proto"
)

func TestAlertFromAuditEventKeepsOnlySafeSummary(t *testing.T) {
	payload, err := proto.Marshal(&eventsv1.AuditRecorded{
		ActorType: "staff", ActorId: "staff-2", Action: "finance.entry.create",
		Entity: "finance_entry", EntityId: "entry-123",
	})
	if err != nil {
		t.Fatal(err)
	}
	envelope, err := proto.Marshal(&eventsv1.Envelope{
		EventId: "event-1", Type: "audit.recorded.v1", ActorId: "staff-2", Payload: payload,
	})
	if err != nil {
		t.Fatal(err)
	}

	alert, actorID, ok, err := alertFromEvent("audit.recorded.v1", envelope)
	if err != nil || !ok {
		t.Fatalf("alertFromEvent() = (%+v, %q, %v, %v)", alert, actorID, ok, err)
	}
	if alert.permission != "finance:read" || alert.Href != "/finance/entries/entry-123" {
		t.Fatalf("unexpected permission or route: %+v", alert)
	}
	if actorID != "staff-2" || alert.ID != "event-1" {
		t.Fatalf("unexpected event identity: %+v, actor %q", alert, actorID)
	}
	if alert.Message != "Écriture comptable : finance entry create." {
		t.Fatalf("unexpected summary: %q", alert.Message)
	}
}

func TestAlertFromPlacedOrderTargetsStaffWhoCanReadOrders(t *testing.T) {
	payload, err := proto.Marshal(&eventsv1.OrderPlaced{OrderId: "order-123", Number: "CMD-2026-001"})
	if err != nil {
		t.Fatal(err)
	}
	envelope, err := proto.Marshal(&eventsv1.Envelope{
		EventId: "order-event-1", Type: "order.placed.v1", AggregateId: "order-123",
		ActorId: "customer-1", Payload: payload,
	})
	if err != nil {
		t.Fatal(err)
	}

	alert, actorID, ok, err := alertFromEvent("order.placed.v1", envelope)
	if err != nil || !ok {
		t.Fatalf("alertFromEvent() = (%+v, %q, %v, %v)", alert, actorID, ok, err)
	}
	if alert.Title != "Nouvelle commande" || alert.Category != "orders" || alert.permission != "orders:read" {
		t.Fatalf("unexpected order alert: %+v", alert)
	}
	if alert.Href != "/orders/order-123" || actorID != "customer-1" {
		t.Fatalf("unexpected order target or actor: %+v, actor %q", alert, actorID)
	}
}

func TestAlertHrefRejectsPathSeparators(t *testing.T) {
	if got := alertHref("/orders/", "../private"); got != "" {
		t.Fatalf("alertHref() = %q, expected an empty link", got)
	}
}

func TestNotificationOriginAllowsDevLANHostOnlyOnKnownWebPorts(t *testing.T) {
	s := &Server{cfg: Config{Env: "dev"}}
	request := httptest.NewRequest("GET", "http://192.168.0.33:8080/v1/admin/notifications/ws", nil)
	request.Header.Set("Origin", "http://192.168.0.33:3100")
	if !s.notificationOriginAllowed(request) {
		t.Fatal("same-host back-office origin should be allowed in development")
	}
	request.Header.Set("Origin", "http://192.168.0.34:3100")
	if s.notificationOriginAllowed(request) {
		t.Fatal("different host must not be allowed")
	}
	request.Header.Set("Origin", "http://192.168.0.33:9000")
	if s.notificationOriginAllowed(request) {
		t.Fatal("unexpected development port must not be allowed")
	}
	s.cfg.Env = "prod"
	request.Header.Set("Origin", "http://192.168.0.33:3100")
	if s.notificationOriginAllowed(request) {
		t.Fatal("production must require an explicit allowed origin")
	}
}
