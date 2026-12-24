package server

import (
	"encoding/hex"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/gorilla/websocket"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"google.golang.org/protobuf/proto"
)

const (
	alertSubprotocol       = "ff-admin-alerts"
	alertTicketSubprotocol = "ff-admin-ticket."
)

type realtimeAlert struct {
	ID         string    `json:"id"`
	Title      string    `json:"title"`
	Message    string    `json:"message"`
	Kind       string    `json:"kind"`
	Category   string    `json:"category"`
	Priority   string    `json:"priority"`
	CreatedAt  time.Time `json:"createdAt"`
	Href       string    `json:"href,omitempty"`
	permission string
}

type alertSubscription struct {
	ticket NotificationTicket
	events chan realtimeAlert
}

type AlertHub struct {
	mu          sync.RWMutex
	subscribers map[*alertSubscription]struct{}
	available   atomic.Bool
}

func NewAlertHub() *AlertHub {
	return &AlertHub{subscribers: make(map[*alertSubscription]struct{})}
}

func (h *AlertHub) SetAvailable(available bool) {
	if h.available.Swap(available) == available {
		return
	}
	alert := realtimeAlert{
		ID:        fmt.Sprintf("gateway-alerts-%d", time.Now().UnixNano()),
		Title:     "Alertes temps réel",
		Kind:      "warning",
		Category:  "system",
		Priority:  "high",
		CreatedAt: time.Now().UTC(),
	}
	if available {
		alert.Kind = "success"
		alert.Priority = "normal"
		alert.Message = "Le flux d’événements est rétabli."
	} else {
		alert.Message = "Le flux d’événements est interrompu. Les alertes reprendront dès son rétablissement."
	}
	h.broadcast(alert, "")
}

func (h *AlertHub) IsAvailable() bool { return h.available.Load() }

func (h *AlertHub) Publish(subject string, payload []byte) error {
	alert, actorID, ok, err := alertFromEvent(subject, payload)
	if err != nil || !ok {
		return err
	}
	h.broadcast(alert, actorID)
	return nil
}

func (h *AlertHub) broadcast(alert realtimeAlert, actorID string) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for sub := range h.subscribers {
		if actorID != "" && actorID == sub.ticket.StaffID {
			continue
		}
		if alert.permission != "" && !canReceiveAlert(sub.ticket.Permissions, alert.permission) {
			continue
		}
		select {
		case sub.events <- alert:
		default:
			select {
			case <-sub.events:
			default:
			}
			select {
			case sub.events <- alert:
			default:
			}
		}
	}
}

func canReceiveAlert(permissions []string, required string) bool {
	for _, permission := range permissions {
		if permission == "*" || permission == "audit:read" || permission == required {
			return true
		}
	}
	return false
}

func (s *Server) notificationWebSocket(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !s.notificationOriginAllowed(r) {
		http.Error(w, "origin refusée", http.StatusForbidden)
		return
	}
	if !s.alerts.IsAvailable() {
		http.Error(w, "flux de notifications indisponible", http.StatusServiceUnavailable)
		return
	}
	if !hasSubprotocol(r, alertSubprotocol) {
		http.Error(w, "protocole WebSocket invalide", http.StatusBadRequest)
		return
	}
	ticketToken := notificationTicketFromProtocols(r)
	if len(ticketToken) != 64 {
		http.Error(w, "ticket invalide", http.StatusUnauthorized)
		return
	}
	if _, err := hex.DecodeString(ticketToken); err != nil {
		http.Error(w, "ticket invalide", http.StatusUnauthorized)
		return
	}
	ticket, ok, err := s.tickets.Consume(r.Context(), ticketToken)
	if err != nil {
		s.log.Error("consommation du ticket de notification impossible", "error", err.Error())
		http.Error(w, "service de notification indisponible", http.StatusServiceUnavailable)
		return
	}
	if !ok || ticket.StaffID == "" || ticket.ExpiresAt.IsZero() || !s.now().Before(ticket.ExpiresAt) || !hasAlertPermission(ticket.Permissions) {
		http.Error(w, "ticket invalide ou expiré", http.StatusUnauthorized)
		return
	}

	upgrader := websocket.Upgrader{
		Subprotocols: []string{alertSubprotocol},
		CheckOrigin:  s.notificationOriginAllowed,
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	_ = conn.NetConn().SetDeadline(time.Time{})

	sub := &alertSubscription{ticket: ticket, events: make(chan realtimeAlert, 128)}
	s.alerts.mu.Lock()
	s.alerts.subscribers[sub] = struct{}{}
	s.alerts.mu.Unlock()
	defer func() {
		s.alerts.mu.Lock()
		delete(s.alerts.subscribers, sub)
		s.alerts.mu.Unlock()
	}()

	closed := make(chan struct{})
	conn.SetReadLimit(512)
	_ = conn.SetReadDeadline(time.Now().Add(70 * time.Second))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(70 * time.Second))
	})
	go func() {
		defer close(closed)
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()

	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	expiry := time.NewTimer(time.Until(ticket.ExpiresAt))
	defer expiry.Stop()
	for {
		select {
		case <-closed:
			return
		case <-expiry.C:
			return
		case alert := <-sub.events:
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := conn.WriteJSON(alert); err != nil {
				return
			}
		case <-ticker.C:
			if err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(10*time.Second)); err != nil {
				return
			}
		}
	}
}

func (s *Server) notificationOriginAllowed(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if s.originAllowed(origin) {
		return true
	}
	if s.cfg.Env != "dev" {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil || u.User != nil || u.Scheme != "http" || u.Hostname() == "" || u.Hostname() != requestHostname(r) {
		return false
	}
	switch u.Port() {
	case "3000", "3100", "5173":
		return true
	default:
		return false
	}
}

func requestHostname(r *http.Request) string {
	host := r.Host
	if parsed, err := url.Parse("//" + host); err == nil {
		return parsed.Hostname()
	}
	return ""
}

func hasSubprotocol(r *http.Request, protocol string) bool {
	for _, candidate := range websocket.Subprotocols(r) {
		if candidate == protocol {
			return true
		}
	}
	return false
}

func notificationTicketFromProtocols(r *http.Request) string {
	for _, candidate := range websocket.Subprotocols(r) {
		if strings.HasPrefix(candidate, alertTicketSubprotocol) {
			return strings.TrimPrefix(candidate, alertTicketSubprotocol)
		}
	}
	return ""
}

func alertFromEvent(subject string, payload []byte) (realtimeAlert, string, bool, error) {
	var envelope eventsv1.Envelope
	if err := proto.Unmarshal(payload, &envelope); err != nil {
		return realtimeAlert{}, "", false, fmt.Errorf("enveloppe d’événement invalide: %w", err)
	}
	if envelope.EventId == "" {
		return realtimeAlert{}, "", false, nil
	}
	eventType := envelope.GetType()
	if eventType == "" {
		eventType = subject
	}
	alert := realtimeAlert{ID: envelope.EventId, Kind: "info", Category: "system", Priority: "normal", CreatedAt: time.Now().UTC()}
	actorID := envelope.GetActorId()
	switch {
	case strings.HasPrefix(eventType, "audit."):
		var audit eventsv1.AuditRecorded
		if err := proto.Unmarshal(envelope.GetPayload(), &audit); err != nil {
			return realtimeAlert{}, "", false, fmt.Errorf("événement d’audit invalide: %w", err)
		}
		if actorID == "" {
			actorID = audit.GetActorId()
		}
		if audit.GetAction() == "" || audit.GetEntity() == "" {
			return realtimeAlert{}, "", false, nil
		}
		alert.Title = "Activité du back-office"
		alert.Message = auditMessage(audit.GetAction(), audit.GetEntity())
		alert.permission = auditPermission(audit.GetAction(), audit.GetEntity())
		alert.Category = auditCategory(audit.GetEntity())
		alert.Href = auditHref(audit.GetEntity(), audit.GetEntityId())
	case eventType == "order.placed.v1":
		alert.Title, alert.Message, alert.permission = "Nouvelle commande", "Une nouvelle commande a été enregistrée.", "orders:read"
		alert.Category = "orders"
		alert.Href = alertHref("/orders/", envelope.GetAggregateId())
	case eventType == "order.paid.v1":
		alert.Title, alert.Message, alert.permission = "Commande payée", "Le paiement d’une commande a été confirmé.", "orders:read"
		alert.Category = "orders"
		alert.Href = alertHref("/orders/", envelope.GetAggregateId())
	case eventType == "order.status_changed.v1":
		alert.Title, alert.Message, alert.permission = "Statut de commande modifié", "Le statut d’une commande a changé.", "orders:read"
		alert.Category = "orders"
		alert.Href = alertHref("/orders/", envelope.GetAggregateId())
	case eventType == "order.cancelled.v1":
		alert.Title, alert.Message, alert.permission = "Commande annulée", "Une commande a été annulée.", "orders:read"
		alert.Category, alert.Priority = "orders", "high"
		alert.Href = alertHref("/orders/", envelope.GetAggregateId())
	case strings.HasPrefix(eventType, "payment."):
		alert.Title, alert.Message, alert.permission = "Événement de paiement", "Une opération de paiement a été mise à jour.", "finance:read"
		alert.Category = "finance"
	}
	if alert.Title == "" {
		return realtimeAlert{}, "", false, nil
	}
	return alert, actorID, true, nil
}

func auditCategory(entity string) string {
	switch {
	case entity == "order" || entity == "orders.order":
		return "orders"
	case entity == "product" || entity == "category" || entity == "brand" || entity == "sector" || entity == "attribute_def" || entity == "stock":
		return "products"
	case entity == "customer" || entity == "company":
		return "customers"
	case strings.HasPrefix(entity, "finance_"):
		return "finance"
	case strings.Contains(entity, "shipping") || strings.Contains(entity, "delivery"):
		return "deliveries"
	default:
		return "system"
	}
}

func auditPermission(action, entity string) string {
	switch {
	case strings.HasPrefix(action, "finance.") || strings.HasPrefix(entity, "finance_"):
		return "finance:read"
	case strings.HasPrefix(action, "content.") || strings.HasPrefix(entity, "content."):
		return "content:read"
	case strings.HasPrefix(action, "orders.") || strings.HasPrefix(entity, "orders."):
		return "orders:read"
	case entity == "stock":
		return "inventory:read"
	case strings.HasPrefix(action, "catalog.") || entity == "product" || entity == "category" || entity == "brand" || entity == "sector" || entity == "attribute_def":
		return "catalog:read"
	case entity == "source":
		return "engine:read"
	case entity == "customer" || entity == "company":
		return "customers:read"
	default:
		return "audit:read"
	}
}

func auditMessage(action, entity string) string {
	label := entityLabels[entity]
	if label == "" {
		label = cleanAuditLabel(entity)
	}
	actionLabel := cleanAuditLabel(action)
	if actionLabel == "" {
		actionLabel = "mise à jour"
	}
	return fmt.Sprintf("%s : %s.", label, actionLabel)
}

func cleanAuditLabel(value string) string {
	value = strings.ReplaceAll(strings.ReplaceAll(value, "_", " "), ".", " ")
	value = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, value)
	runes := []rune(strings.TrimSpace(value))
	if len(runes) > 80 {
		runes = runes[:80]
	}
	return string(runes)
}

var entityLabels = map[string]string{
	"product": "Produit", "category": "Catégorie", "brand": "Marque", "sector": "Secteur",
	"source": "Source", "order": "Commande", "orders.order": "Commande", "customer": "Client",
	"company": "Entreprise", "finance_operation": "Opération financière", "finance_entry": "Écriture comptable",
	"finance_bank_account": "Compte bancaire", "finance_period": "Période comptable",
}

func auditHref(entity, id string) string {
	routes := map[string]string{
		"product": "/products/", "category": "/categories/", "brand": "/brands/", "sector": "/sectors/",
		"source": "/engine/sources/", "orders.order": "/orders/", "finance_entry": "/finance/entries/",
		"finance_operation": "/finance/operations/",
	}
	return alertHref(routes[entity], id)
}

func alertHref(prefix, id string) string {
	if prefix == "" || id == "" || len(id) > 100 {
		return ""
	}
	for _, r := range id {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return ""
		}
	}
	return prefix + id
}
