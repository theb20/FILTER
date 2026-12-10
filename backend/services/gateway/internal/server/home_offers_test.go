package server

import (
	"testing"
	"time"

	"github.com/google/uuid"
	pb "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
)

// Seules les offres en cours sont montrées : début passé (ou absent), fin non atteinte ; le prix barré suit s'il est saisi.
func TestOffresEnCours(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	pid := uuid.NewString()
	docs := []*pb.Document{
		mkdoc(t, "offer", map[string]any{"productId": pid, "placement": "week", "endsAt": "2026-12-31T23:59:59Z", "compareAtPrice": 25000.0}),
		mkdoc(t, "offer", map[string]any{"productId": pid, "placement": "deal", "endsAt": "2026-12-08T00:00:00Z"}),                                     // terminée
		mkdoc(t, "offer", map[string]any{"productId": pid, "placement": "deal", "startsAt": "2026-12-10T00:00:00Z", "endsAt": "2026-12-20T00:00:00Z"}), // pas commencée
		mkdoc(t, "offer", map[string]any{"productId": pid, "placement": "deal", "startsAt": "2026-12-01T00:00:00Z", "endsAt": "2026-12-20T00:00:00Z"}),
		mkdoc(t, "offer", map[string]any{"productId": pid, "placement": "deal", "endsAt": "2026-12-09T12:00:00Z"}), // se termine maintenant
	}
	got := *activeOffers(docs, now)
	if len(got) != 2 {
		t.Fatalf("offres en cours : %d, attendu 2 (%+v)", len(got), got)
	}
	if got[0].Placement != "week" || got[0].CompareAtPrice.Or(0) != 25000 || got[0].StartsAt.Set {
		t.Fatalf("offre de la semaine : %+v", got[0])
	}
	if got[1].CompareAtPrice.Set || !got[1].StartsAt.Set || got[1].ProductId.String() != pid {
		t.Fatalf("bonne affaire : %+v", got[1])
	}
}

// La moyenne est calculée par produit, au dixième ; les témoignages sans produit sont ignorés.
func TestNotesMoyennesParProduit(t *testing.T) {
	a, b := uuid.NewString(), uuid.NewString()
	docs := []*pb.Document{
		mkdoc(t, "review", map[string]any{"productId": a, "rating": 5.0}),
		mkdoc(t, "review", map[string]any{"productId": a, "rating": 4.0}),
		mkdoc(t, "review", map[string]any{"productId": a, "rating": 4.0}),
		mkdoc(t, "review", map[string]any{"productId": b, "rating": 3.0}),
		mkdoc(t, "review", map[string]any{"rating": 1.0}),
	}
	got := *reviewRatings(docs)
	if len(got) != 2 {
		t.Fatalf("produits notés : %d, attendu 2", len(got))
	}
	if got[0].ProductId.String() != a || got[0].Average != 4.3 || got[0].Count != 3 {
		t.Fatalf("produit A : %+v", got[0])
	}
	if got[1].ProductId.String() != b || got[1].Average != 3 || got[1].Count != 1 {
		t.Fatalf("produit B : %+v", got[1])
	}
}
