package server

import (
	"context"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func TestMemoryNotificationTicketIsSingleUseAndExpires(t *testing.T) {
	now := time.Now()
	store := NewMemoryNotificationTickets(func() time.Time { return now })
	expected := NotificationTicket{StaffID: "staff-1", Permissions: []string{"orders:read"}}

	token, err := store.Issue(context.Background(), expected, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	got, ok, err := store.Consume(context.Background(), token)
	if err != nil || !ok || got.StaffID != expected.StaffID {
		t.Fatalf("Consume() = (%+v, %v, %v)", got, ok, err)
	}
	if _, ok, err := store.Consume(context.Background(), token); err != nil || ok {
		t.Fatalf("second Consume() = (%v, %v), expected an unused ticket", ok, err)
	}

	expired, err := store.Issue(context.Background(), expected, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(2 * time.Minute)
	if _, ok, err := store.Consume(context.Background(), expired); err != nil || ok {
		t.Fatalf("expired Consume() = (%v, %v), expected rejection", ok, err)
	}
}

func TestRedisNotificationTicketIsSingleUse(t *testing.T) {
	redisServer := miniredis.RunT(t)
	store := NewRedisNotificationTickets(redis.NewClient(&redis.Options{Addr: redisServer.Addr()}))
	expected := NotificationTicket{StaffID: "staff-redis", Permissions: []string{"audit:read"}}

	token, err := store.Issue(context.Background(), expected, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	got, ok, err := store.Consume(context.Background(), token)
	if err != nil || !ok || got.StaffID != expected.StaffID {
		t.Fatalf("Consume() = (%+v, %v, %v)", got, ok, err)
	}
	if _, ok, err := store.Consume(context.Background(), token); err != nil || ok {
		t.Fatalf("second Consume() = (%v, %v), expected an unused ticket", ok, err)
	}
}

func TestCanReceiveAlertUsesDomainPermissionOrAuditRead(t *testing.T) {
	if !canReceiveAlert([]string{"finance:read"}, "finance:read") {
		t.Fatal("finance reader should receive finance alerts")
	}
	if !canReceiveAlert([]string{"audit:read"}, "orders:read") {
		t.Fatal("audit reader should receive all audited alerts")
	}
	if canReceiveAlert([]string{"catalog:read"}, "finance:read") {
		t.Fatal("catalog reader must not receive finance alerts")
	}
}
