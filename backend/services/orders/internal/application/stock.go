package application

import (
	"context"
	"errors"
	"strings"
	"time"
)

// Entrepôt unique en phase 1 (« Principal ») : identifiant fixe, le contrat attend un UUID.
const WarehouseID = "00000000-0000-0000-0000-000000000001"

var stockReasons = map[string]bool{"receipt": true, "correction": true, "damage": true, "return": true, "other": true}

type StockRow struct {
	StockLevel
	Available int64
}

type AvailabilityInput struct {
	ProductID    string
	MadeToOrder  bool
	LeadTimeDays *int
}

func stockAvailability(item AvailabilityInput, level *StockLevel, pr *pricing) Availability {
	a := Availability{}
	if pr.zone != nil {
		a.ShipsMin, a.ShipsMax = pr.zone.DaysMin, pr.zone.DaysMax
	}
	if item.MadeToOrder {
		a.Status, a.LeadTimeDays = "made_to_order", item.LeadTimeDays
		if item.LeadTimeDays != nil {
			a.ShipsMin += *item.LeadTimeDays
			a.ShipsMax += *item.LeadTimeDays
		}
		return a
	}
	available := level.Available()
	switch {
	case available <= 0:
		a.Status = "out_of_stock"
	case available <= pr.lowStock:
		a.Status, a.Quantity = "low_stock", &available
	default:
		a.Status = "in_stock"
	}
	return a
}

func (s *Service) GetAvailability(ctx context.Context, items []AvailabilityInput, zoneCode string) ([]Availability, error) {
	if len(items) == 0 {
		return []Availability{}, nil
	}
	ids := make([]string, len(items))
	for i, item := range items {
		ids[i] = item.ProductID
	}
	levels, err := s.Store.StockLevels(ctx, ids, false)
	if err != nil {
		return nil, fail(err)
	}
	pr, err := s.pricing(ctx, zoneCode, nil)
	if err != nil {
		return nil, err
	}
	out := make([]Availability, len(items))
	for i, item := range items {
		out[i] = stockAvailability(item, levels[item.ProductID], pr)
	}
	return out, nil
}

func (s *Service) lowStock(ctx context.Context) int64 {
	fs, err := s.FulfillmentSettings(ctx)
	if err == nil && fs.LowStockThreshold != nil {
		return int64(*fs.LowStockThreshold)
	}
	if c, err := s.Content.Commerce(ctx); err == nil && c.LowStockThreshold != nil {
		return int64(*c.LowStockThreshold)
	}
	return 5
}

func (s *Service) ListStock(ctx context.Context, f StockFilter, page, size int) (*Page[*StockLevel], error) {
	page, size = paging(page, size)
	if f.LowOnly {
		f.LowThreshold = s.lowStock(ctx)
	}
	items, total, err := s.Store.ListStock(ctx, f, size, (page-1)*size)
	if err != nil {
		return nil, fail(err)
	}
	return pageOf(items, total, page, size), nil
}

type AdjustInput struct {
	ProductID       string
	Delta           int64
	Reason          string
	Reference, Note *string
}

// AdjustStock : entrée, correction ou inventaire par l'équipe. Le stock ne descend jamais sous ce qui est réservé.
func (s *Service) AdjustStock(ctx context.Context, a Actor, in AdjustInput) (*Movement, error) {
	if a.ID == "" {
		return nil, invalid("/actor", "auteur inconnu")
	}
	switch {
	case in.Delta == 0 || in.Delta > 1_000_000 || in.Delta < -1_000_000:
		return nil, invalid("/delta", "variation non nulle, ±1 000 000 au plus")
	case !stockReasons[in.Reason]:
		return nil, invalid("/reason", "motif : receipt, correction, damage, return ou other")
	}
	for ptr, v := range map[string]*string{"/reference": in.Reference, "/note": in.Note} {
		if v != nil {
			t := strings.TrimSpace(*v)
			if len([]rune(t)) > map[string]int{"/reference": 100, "/note": 500}[ptr] {
				return nil, invalid(ptr, "texte trop long")
			}
			*v = t
		}
	}
	p, err := s.Catalog.Product(ctx, in.ProductID, "fr")
	if errors.Is(err, ErrNotFound) {
		return nil, invalidCode("/productId", "PRODUCT_NOT_FOUND", "produit introuvable")
	}
	if err != nil {
		return nil, unavailable("catalogue indisponible : réessayez dans un instant", err)
	}
	var mv *Movement
	err = s.Store.Do(ctx, func(ctx context.Context) error {
		lv, err := s.Store.StockLevels(ctx, []string{p.ID}, true)
		if err != nil {
			return err
		}
		now := s.Now()
		l := lv[p.ID]
		if l == nil {
			l = &StockLevel{ProductID: p.ID}
		}
		before := l.OnHand
		l.SKU, l.UpdatedAt = p.SKU, now
		l.OnHand += in.Delta
		if l.OnHand < 0 {
			return invalidCode("/delta", "STOCK_NEGATIVE", "le stock ne peut pas devenir négatif")
		}
		if l.OnHand < l.Reserved {
			return invalidCode("/delta", "STOCK_RESERVED", "une partie de ce stock est réservée par des commandes en cours")
		}
		if err := s.Store.PutStockLevel(ctx, l); err != nil {
			return err
		}
		mv = &Movement{ID: s.NewID(), ProductID: p.ID, Delta: in.Delta, Reason: in.Reason, Reference: in.Reference, Note: in.Note, Actor: a.label(), At: now}
		if err := s.Store.InsertMovement(ctx, mv); err != nil {
			return err
		}
		return s.audit(ctx, a, "stock.adjust", "stock", p.ID, map[string]any{"onHand": before},
			map[string]any{"onHand": l.OnHand, "delta": in.Delta, "reason": in.Reason, "sku": p.SKU})
	})
	if err != nil {
		return nil, fail(err)
	}
	return mv, nil
}

// Movements : du plus récent au plus ancien ; `after` = curseur (identifiant du dernier mouvement lu).
func (s *Service) Movements(ctx context.Context, f MovementFilter, after string, limit int) ([]*Movement, string, error) {
	if limit < 1 || limit > 200 {
		limit = 50
	}
	items, err := s.Store.Movements(ctx, f, after, limit+1)
	if err != nil {
		return nil, "", fail(err)
	}
	next := ""
	if len(items) > limit {
		items = items[:limit]
		next = items[limit-1].ID
	}
	return items, next, nil
}

func (s *Service) ConversionStats(ctx context.Context, from, to *time.Time) (int64, int64, error) {
	a, b, err := s.Store.ConversionStats(ctx, from, to)
	return a, b, fail(err)
}
