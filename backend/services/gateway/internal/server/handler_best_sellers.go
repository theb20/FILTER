package server

import (
	"context"
	"sort"

	catalogpb "github.com/theb20/FILTER/backend/pkg/gen/catalogadmin/v1"
	contentpb "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
)

// maxBestSellers : taille du classement public (le contrat borne la réponse à 24).
const maxBestSellers = 24

// ListBestSellers classe les produits publiés selon les demandes de devis qui les contiennent. Seul l'ordre est
// exposé : les compteurs (activité commerciale) restent internes.
func (h *handler) ListBestSellers(ctx context.Context, p api.ListBestSellersParams) (api.ListBestSellersRes, error) {
	docs, err := h.publicAll(ctx, "quote_request", nil)
	if err != nil {
		return nil, err
	}
	ids := bestSellerIDs(docs)
	out := api.ListBestSellersOKApplicationJSON{}
	if len(ids) == 0 {
		return &out, nil
	}
	c, err := h.catalog()
	if err != nil {
		return nil, err
	}
	locale := wantLocale(ctx, p.AcceptLanguage)
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	_, cats, err := h.allCategories(ctx, c)
	if err != nil {
		return nil, err
	}
	brands, err := h.brandIndex(ctx, c)
	if err != nil {
		return nil, err
	}
	products := make([]*catalogpb.Product, 0, maxBestSellers)
	for _, id := range ids {
		if len(products) == maxBestSellers {
			break
		}
		res, err := c.GetProduct(ctx, &catalogpb.GetProductRequest{Id: id})
		if err != nil || res.GetProduct().GetStatus() != "active" {
			continue // produit supprimé ou dépublié depuis le devis : ignoré
		}
		products = append(products, res.GetProduct())
	}
	availability, err := h.publicAvailabilities(ctx, products)
	if err != nil {
		return nil, err
	}
	for _, product := range products {
		out = append(out, h.summaryWithAvailability(product, cats, brands, locale, availability))
	}
	return &out, nil
}

// bestSellerIDs : identifiants de produits du plus au moins demandé (nombre de devis qui le contiennent, puis
// quantité totale, puis identifiant pour un ordre stable). Les lignes sans produit du catalogue sont ignorées.
func bestSellerIDs(docs []*contentpb.Document) []string {
	type agg struct{ requests, qty float64 }
	by := map[string]*agg{}
	for _, d := range docs {
		items, _ := d.GetData().AsMap()["items"].([]any)
		inDoc := map[string]bool{}
		for _, it := range items {
			m, _ := it.(map[string]any)
			id, _ := m["productId"].(string)
			if id == "" {
				continue
			}
			a := by[id]
			if a == nil {
				a = &agg{}
				by[id] = a
			}
			if q, ok := m["quantity"].(float64); ok && q > 0 {
				a.qty += q
			}
			if !inDoc[id] {
				inDoc[id] = true
				a.requests++
			}
		}
	}
	ids := make([]string, 0, len(by))
	for id := range by {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool {
		a, b := by[ids[i]], by[ids[j]]
		if a.requests != b.requests {
			return a.requests > b.requests
		}
		if a.qty != b.qty {
			return a.qty > b.qty
		}
		return ids[i] < ids[j]
	})
	return ids
}
