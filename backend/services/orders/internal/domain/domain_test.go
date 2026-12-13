package domain

import (
	"testing"
	"time"
)

func i64(v int64) *int64     { return &v }
func f64(v float64) *float64 { return &v }

func TestTotauxCommeLeSite(t *testing.T) {
	c := &Commerce{VATRate: f64(18), FreeShippingThreshold: i64(100000)}
	zone := &Zone{Code: "abidjan", Fee: 2000, FreeEligible: true, Active: true}

	// Sous le seuil : livraison payante, TVA sur (HT + livraison).
	got := ComputeTotals(50000, nil, zone, c)
	if got.Shipping != 2000 || got.TotalExclTax != 52000 || got.Tax != 9360 || got.TotalInclTax != 61360 || got.TaxRateBP != 1800 {
		t.Fatalf("sous le seuil : %+v", got)
	}
	if got.FreeShippingRemaining == nil || *got.FreeShippingRemaining != 50000 {
		t.Fatalf("reste pour la livraison gratuite : %+v", got.FreeShippingRemaining)
	}

	// Remise de 10 % : le seuil se juge APRÈS remise.
	promo := &Promo{Code: "DIX", Type: "percent", Value: 10, Active: true}
	got = ComputeTotals(110000, promo, zone, c)
	if got.PromoDiscount != 11000 || got.FreeShipping || got.Shipping != 2000 {
		t.Fatalf("remise puis seuil : %+v", got)
	}

	// Au-delà du seuil : livraison offerte.
	got = ComputeTotals(120000, nil, zone, c)
	if !got.FreeShipping || got.Shipping != 0 || got.Tax != 21600 {
		t.Fatalf("livraison offerte : %+v", got)
	}

	// Zone non éligible : livraison toujours payante, pas de « reste ».
	got = ComputeTotals(120000, nil, &Zone{Fee: 5000}, c)
	if got.FreeShipping || got.Shipping != 5000 || got.FreeShippingRemaining != nil {
		t.Fatalf("zone non éligible : %+v", got)
	}

	// TVA non renseignée : aucune TVA inventée.
	got = ComputeTotals(1000, nil, nil, &Commerce{})
	if got.Tax != 0 || got.TaxRateBP != 0 || got.TotalInclTax != 1000 {
		t.Fatalf("sans TVA : %+v", got)
	}

	// Remise fixe plafonnée au sous-total.
	got = ComputeTotals(500, &Promo{Type: "fixed", Value: 2000, Active: true}, nil, &Commerce{})
	if got.PromoDiscount != 500 || got.TotalExclTax != 0 {
		t.Fatalf("remise plafonnée : %+v", got)
	}
}

func TestCodePromo(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	cases := map[string]struct {
		p    *Promo
		want string
	}{
		"inconnu":      {nil, "PROMO_INVALID"},
		"inactif":      {&Promo{Active: false}, "PROMO_INVALID"},
		"pas commencé": {&Promo{Active: true, StartsAt: &future}, "PROMO_NOT_STARTED"},
		"expiré":       {&Promo{Active: true, ExpiresAt: &past}, "PROMO_EXPIRED"},
		"minimum":      {&Promo{Active: true, MinSubtotal: i64(5000)}, "PROMO_MINIMUM"},
		"valide":       {&Promo{Active: true, ExpiresAt: &future, MinSubtotal: i64(1000)}, ""},
	}
	for name, c := range cases {
		if got := c.p.Check(2000, now); got != c.want {
			t.Errorf("%s : %q, attendu %q", name, got, c.want)
		}
	}
}

func TestTransitions(t *testing.T) {
	ok := [][2]string{{"placed", "preparing"}, {"placed", "cancelled"}, {"preparing", "shipped"}, {"preparing", "cancelled"}, {"shipped", "delivered"}, {"shipped", "cancelled"}}
	for _, p := range ok {
		if !CanTransition(p[0], p[1]) {
			t.Errorf("%s → %s devrait être permis", p[0], p[1])
		}
	}
	ko := [][2]string{{"placed", "shipped"}, {"delivered", "cancelled"}, {"cancelled", "placed"}, {"shipped", "preparing"}}
	for _, p := range ko {
		if CanTransition(p[0], p[1]) {
			t.Errorf("%s → %s devrait être refusé", p[0], p[1])
		}
	}
}

func TestReservation(t *testing.T) {
	s := DefaultFulfillmentSettings()
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	pay := now.Add(30 * time.Minute)
	if got := s.ReservationExpiry(KindMobileMoney, now, &pay); got == nil || !got.Equal(pay) {
		t.Fatalf("Mobile Money : %v", got)
	}
	week := now.Add(7 * 24 * time.Hour)
	if got := s.ReservationExpiry(KindBankTransfer, now, &week); got == nil || !got.Equal(week) {
		t.Fatalf("virement : %v", got)
	}
	if got := s.ReservationExpiry(KindCashOnDelivery, now, nil); got != nil {
		t.Fatalf("à la livraison : %v", got)
	}
	if Number(2026, 1) != "CMD-2026-000001" {
		t.Fatal(Number(2026, 1))
	}
}
