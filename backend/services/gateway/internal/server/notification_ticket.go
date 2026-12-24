package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/theb20/FILTER/backend/pkg/jwtx"
)

const notificationTicketTTL = 45 * time.Second

type NotificationTicket struct {
	StaffID     string    `json:"staffId"`
	Permissions []string  `json:"permissions"`
	ExpiresAt   time.Time `json:"expiresAt"`
}

type NotificationTicketStore interface {
	Issue(context.Context, NotificationTicket, time.Duration) (string, error)
	Consume(context.Context, string) (NotificationTicket, bool, error)
}

type memoryNotificationTicket struct {
	ticket  NotificationTicket
	expires time.Time
}

type MemoryNotificationTickets struct {
	mu      sync.Mutex
	entries map[string]memoryNotificationTicket
	now     func() time.Time
}

func NewMemoryNotificationTickets(now func() time.Time) *MemoryNotificationTickets {
	if now == nil {
		now = time.Now
	}
	return &MemoryNotificationTickets{entries: make(map[string]memoryNotificationTicket), now: now}
}

func (s *MemoryNotificationTickets) Issue(_ context.Context, ticket NotificationTicket, ttl time.Duration) (string, error) {
	token, err := newNotificationTicketToken()
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	for existing, entry := range s.entries {
		if !s.now().Before(entry.expires) {
			delete(s.entries, existing)
		}
	}
	s.entries[token] = memoryNotificationTicket{ticket: ticket, expires: s.now().Add(ttl)}
	s.mu.Unlock()
	return token, nil
}

func (s *MemoryNotificationTickets) Consume(_ context.Context, token string) (NotificationTicket, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.entries[token]
	delete(s.entries, token)
	if !ok || !s.now().Before(entry.expires) {
		return NotificationTicket{}, false, nil
	}
	return entry.ticket, true, nil
}

type RedisNotificationTickets struct {
	client redis.UniversalClient
	prefix string
}

func NewRedisNotificationTickets(client redis.UniversalClient) *RedisNotificationTickets {
	return &RedisNotificationTickets{client: client, prefix: "ff:admin-notification-ticket:"}
}

func (s *RedisNotificationTickets) Issue(ctx context.Context, ticket NotificationTicket, ttl time.Duration) (string, error) {
	token, err := newNotificationTicketToken()
	if err != nil {
		return "", err
	}
	payload, err := json.Marshal(ticket)
	if err != nil {
		return "", err
	}
	if err := s.client.Set(ctx, s.key(token), payload, ttl).Err(); err != nil {
		return "", err
	}
	return token, nil
}

func (s *RedisNotificationTickets) Consume(ctx context.Context, token string) (NotificationTicket, bool, error) {
	payload, err := s.client.GetDel(ctx, s.key(token)).Bytes()
	if errors.Is(err, redis.Nil) {
		return NotificationTicket{}, false, nil
	}
	if err != nil {
		return NotificationTicket{}, false, err
	}
	var ticket NotificationTicket
	if err := json.Unmarshal(payload, &ticket); err != nil {
		return NotificationTicket{}, false, err
	}
	return ticket, true, nil
}

func (s *RedisNotificationTickets) key(token string) string {
	sum := sha256.Sum256([]byte(token))
	return s.prefix + hex.EncodeToString(sum[:])
}

func newNotificationTicketToken() (string, error) {
	var token [32]byte
	if _, err := rand.Read(token[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(token[:]), nil
}

func (s *Server) notificationTicket(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !s.alerts.IsAvailable() {
		http.Error(w, "flux de notifications indisponible", http.StatusServiceUnavailable)
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" && !s.originAllowed(origin) {
		http.Error(w, "origin refusée", http.StatusForbidden)
		return
	}
	token := bearerOf(r)
	claims, err := s.keys.Verify(r.Context(), jwtx.AudStaff, token)
	if err != nil || claims.Subject == "" {
		http.Error(w, "authentification requise", http.StatusUnauthorized)
		return
	}
	if !hasAlertPermission(claims.Perms) {
		http.Error(w, "permission insuffisante", http.StatusForbidden)
		return
	}
	if claims.ExpiresAt == nil || !s.now().Before(claims.ExpiresAt.Time) {
		http.Error(w, "authentification requise", http.StatusUnauthorized)
		return
	}
	ticket, err := s.tickets.Issue(r.Context(), NotificationTicket{
		StaffID: claims.Subject, Permissions: claims.Perms, ExpiresAt: claims.ExpiresAt.Time,
	}, notificationTicketTTL)
	if err != nil {
		s.log.Error("création de ticket de notification impossible", "error", err.Error())
		http.Error(w, "service de notification indisponible", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(struct {
		Ticket string `json:"ticket"`
	}{Ticket: ticket})
}

func hasAlertPermission(permissions []string) bool {
	for _, permission := range permissions {
		if permission == "*" || permission == "audit:read" || strings.HasSuffix(permission, ":read") {
			return true
		}
	}
	return false
}
