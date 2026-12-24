package server_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/theb20/FILTER/backend/services/gateway/internal/server"
)

func TestNotificationTicketUpgradesOnceWithAllowedOrigin(t *testing.T) {
	tickets := server.NewMemoryNotificationTickets(nil)
	alerts := server.NewAlertHub()
	alerts.SetAvailable(true)
	r := newRigDeps(t, nil, func(d *server.Deps) {
		d.Tickets = tickets
		d.Alerts = alerts
	})
	if rec := r.do(req{method: http.MethodPost, path: "/v1/admin/notifications/ticket"}); rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous ticket status = %d, want 401", rec.Code)
	}
	if rec := r.do(req{
		method:  http.MethodPost,
		path:    "/v1/admin/notifications/ticket",
		headers: bearer(staffToken(t, r, uuid.NewString())),
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("staff without read permission ticket status = %d, want 403", rec.Code)
	}
	response := r.do(req{
		method:  http.MethodPost,
		path:    "/v1/admin/notifications/ticket",
		headers: bearer(staffToken(t, r, uuid.NewString(), "orders:read")),
	})
	if response.Code != http.StatusOK {
		t.Fatalf("issue ticket status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var body struct {
		Ticket string `json:"ticket"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil || len(body.Ticket) != 64 {
		t.Fatalf("ticket response invalid: %+v, %v", body, err)
	}

	httpServer := httptest.NewServer(r.h)
	defer httpServer.Close()
	wsURL, err := url.Parse(httpServer.URL + "/v1/admin/notifications/ws")
	if err != nil {
		t.Fatal(err)
	}
	wsURL.Scheme = "ws"
	headers := http.Header{"Origin": []string{origin}}
	protocols := []string{"ff-admin-alerts", "ff-admin-ticket." + body.Ticket}
	headers.Set("Sec-WebSocket-Protocol", strings.Join(protocols, ", "))
	conn, handshake, err := websocket.DefaultDialer.Dial(wsURL.String(), headers)
	if err != nil {
		t.Fatalf("first WebSocket handshake failed: %v", err)
	}
	if conn.Subprotocol() != "ff-admin-alerts" {
		t.Fatalf("selected subprotocol = %q", conn.Subprotocol())
	}
	_ = conn.Close()

	_, handshake, err = websocket.DefaultDialer.Dial(wsURL.String(), headers)
	if err == nil || handshake == nil || handshake.StatusCode != http.StatusUnauthorized {
		t.Fatalf("replayed ticket handshake = (%v, %v), want 401", handshake, err)
	}
}
