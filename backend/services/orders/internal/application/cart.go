package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
)

// ── vue du panier ─────────────────────────────────────────────────────────────

type Availability struct {
	Status             string // in_stock | low_stock | out_of_stock | made_to_order | on_request
	Quantity           *int64 // low_stock seulement
	ShipsMin, ShipsMax int
	LeadTimeDays       *int
}

type CartItem struct {
	ProductID, SKU, Name string
	ImageURL, ImageAlt   *string
	Quantity             int
	UnitPrice, LineTotal int64
	Availability         Availability
	MaxQuantity          *int64
	Orderable            bool
	PriceAtAdd           *int64
	PriceChanged         bool
}

type CartAlert struct{ Code, ProductID, Message string }

type QuoteEligibility struct {
	Eligible                  bool
	MinItems, RemainingItems  int
	MinAmount, RemainingAmont int64
}

type CartView struct {
	Cart
	Items, Saved []CartItem
	Totals       domain.Totals
	Alerts       []CartAlert
	Quote        QuoteEligibility
}

// pricing : ce qu'il faut pour chiffrer un panier ou une commande.
type pricing struct {
	commerce *domain.Commerce
	zone     *domain.Zone
	promo    *domain.Promo
	lowStock int64
}

func (s *Service) pricing(ctx context.Context, zoneCode string, promoCode *string) (*pricing, error) {
	c, err := s.Content.Commerce(ctx)
	if err != nil {
		return nil, unavailable("réglages commerce indisponibles : réessayez dans un instant", err)
	}
	p := &pricing{commerce: c, lowStock: 5}
	if c.LowStockThreshold != nil {
		p.lowStock = int64(*c.LowStockThreshold)
	}
	var fs domain.FulfillmentSettings
	if ok, err := s.Store.GetSetting(ctx, "fulfillment", &fs); err == nil && ok && fs.LowStockThreshold != nil {
		p.lowStock = int64(*fs.LowStockThreshold)
	}
	if zoneCode == "" {
		zoneCode = c.DefaultZone
	}
	if zoneCode != "" {
		z, err := s.Content.Zone(ctx, zoneCode)
		switch {
		case err == nil && z.Active:
			p.zone = z
		case err != nil && !errors.Is(err, ErrNotFound):
			return nil, unavailable("zones de livraison indisponibles : réessayez dans un instant", err)
		}
	}
	if promoCode != nil && *promoCode != "" {
		pr, err := s.Content.Promo(ctx, *promoCode)
		switch {
		case err == nil:
			p.promo = pr
		case !errors.Is(err, ErrNotFound):
			return nil, unavailable("codes promo indisponibles : réessayez dans un instant", err)
		}
	}
	return p, nil
}

func (s *Service) products(ctx context.Context, ids []string, locale string) (map[string]*Product, error) {
	out := make(map[string]*Product, len(ids))
	for _, id := range ids {
		if _, done := out[id]; done {
			continue
		}
		p, err := s.Catalog.Product(ctx, id, locale)
		switch {
		case errors.Is(err, ErrNotFound):
			out[id] = nil
		case err != nil:
			return nil, unavailable("catalogue indisponible : réessayez dans un instant", err)
		default:
			out[id] = p
		}
	}
	return out, nil
}

func availability(p *Product, lvl *StockLevel, pr *pricing) Availability {
	a := Availability{}
	if pr.zone != nil {
		a.ShipsMin, a.ShipsMax = pr.zone.DaysMin, pr.zone.DaysMax
	}
	if !p.Orderable() {
		a.Status = "on_request"
		return a
	}
	return stockAvailability(AvailabilityInput{ProductID: p.ID, MadeToOrder: p.MadeToOrder(), LeadTimeDays: p.LeadTimeDays}, lvl, pr)
}

// view chiffre le panier : prix relus, disponibilité, alertes, totaux.
func (s *Service) view(ctx context.Context, c *Cart, lines []CartLine, locale string) (*CartView, error) {
	ids := make([]string, 0, len(lines))
	for _, l := range lines {
		ids = append(ids, l.ProductID)
	}
	prods, err := s.products(ctx, ids, locale)
	if err != nil {
		return nil, err
	}
	levels, err := s.Store.StockLevels(ctx, ids, false)
	if err != nil {
		return nil, fail(err)
	}
	pr, err := s.pricing(ctx, c.ZoneCode, c.PromoCode)
	if err != nil {
		return nil, err
	}
	v := &CartView{Cart: *c, Items: []CartItem{}, Saved: []CartItem{}, Alerts: []CartAlert{}}
	if pr.zone != nil {
		v.ZoneCode = pr.zone.Code
	}
	var subtotal int64
	count := 0
	for _, l := range lines {
		p := prods[l.ProductID]
		if p == nil {
			continue // produit supprimé du catalogue : la ligne disparaît de la vue
		}
		it := CartItem{ProductID: p.ID, SKU: p.SKU, Name: p.Name, ImageURL: p.ImageURL, ImageAlt: p.ImageAlt, Quantity: l.Quantity,
			Orderable: p.Orderable(), PriceAtAdd: l.PriceAtAdd}
		if p.PriceAmount != nil {
			it.UnitPrice = *p.PriceAmount
		}
		it.LineTotal = it.UnitPrice * int64(l.Quantity)
		it.Availability = availability(p, levels[p.ID], pr)
		if it.Orderable && !p.MadeToOrder() {
			av := levels[p.ID].Available()
			if av > 0 {
				it.MaxQuantity = &av
			}
			if av <= 0 {
				it.Orderable = false
			}
		}
		it.PriceChanged = l.PriceAtAdd != nil && p.PriceAmount != nil && *l.PriceAtAdd != *p.PriceAmount
		if l.Saved {
			v.Saved = append(v.Saved, it)
			continue
		}
		switch {
		case !p.Orderable():
			v.Alerts = append(v.Alerts, CartAlert{"NOT_ORDERABLE", p.ID, p.Name + " n'est plus commandable en ligne : demandez un devis."})
		case !it.Orderable:
			v.Alerts = append(v.Alerts, CartAlert{"OUT_OF_STOCK", p.ID, p.Name + " est en rupture de stock."})
		case it.MaxQuantity != nil && int64(l.Quantity) > *it.MaxQuantity:
			v.Alerts = append(v.Alerts, CartAlert{"QUANTITY_REDUCED", p.ID, "Stock limité pour " + p.Name + " : la quantité sera ajustée à la commande."})
		}
		if it.PriceChanged {
			v.Alerts = append(v.Alerts, CartAlert{"PRICE_CHANGED", p.ID, "Le prix de " + p.Name + " a changé depuis son ajout au panier."})
		}
		if it.Orderable {
			subtotal += it.LineTotal
			count += l.Quantity
		}
		v.Items = append(v.Items, it)
	}
	v.Totals = domain.ComputeTotals(subtotal, s.validPromo(pr.promo, subtotal), pr.zone, pr.commerce)
	if pr.promo == nil || pr.promo.Check(subtotal, s.Now()) != "" {
		v.PromoCode = nil
	}
	v.Quote = quoteEligibility(count, subtotal, pr.commerce)
	return v, nil
}

func (s *Service) validPromo(p *domain.Promo, subtotal int64) *domain.Promo {
	if p == nil || p.Check(subtotal, s.Now()) != "" {
		return nil
	}
	return p
}

func quoteEligibility(count int, subtotal int64, c *domain.Commerce) QuoteEligibility {
	q := QuoteEligibility{}
	if c.QuoteMinItems != nil {
		q.MinItems = *c.QuoteMinItems
		q.RemainingItems = max(0, q.MinItems-count)
		q.Eligible = q.Eligible || count >= q.MinItems
	}
	if c.QuoteMinAmount != nil {
		q.MinAmount = *c.QuoteMinAmount
		q.RemainingAmont = max(0, q.MinAmount-subtotal)
		q.Eligible = q.Eligible || subtotal >= q.MinAmount
	}
	return q
}

// ── opérations ────────────────────────────────────────────────────────────────

// cart : panier du propriétaire, créé au besoin.
func (s *Service) cart(ctx context.Context, o Owner, lock bool) (*Cart, error) {
	if !o.valid() {
		return nil, invalid("/owner", "panier sans propriétaire")
	}
	c, err := s.Store.Cart(ctx, o, lock)
	if err == nil {
		return c, nil
	}
	if !errors.Is(err, ErrNotFound) {
		return nil, fail(err)
	}
	now := s.Now()
	c = &Cart{ID: s.NewID(), CreatedAt: now, Updated: now}
	if o.UserID != "" {
		c.UserID = &o.UserID
	} else {
		c.Guest = &o.GuestToken
	}
	if err := s.Store.CreateCart(ctx, c); err != nil {
		if errors.Is(err, ErrTaken) { // créé en parallèle
			return s.Store.Cart(ctx, o, lock)
		}
		return nil, fail(err)
	}
	return c, nil
}

func (s *Service) GetCart(ctx context.Context, o Owner, locale string) (*CartView, error) {
	c, err := s.cart(ctx, o, false)
	if err != nil {
		return nil, err
	}
	lines, err := s.Store.CartLines(ctx, c.ID)
	if err != nil {
		return nil, fail(err)
	}
	return s.view(ctx, c, lines, locale)
}

// mutate : verrouille le panier, applique fn, puis renvoie la vue à jour.
func (s *Service) mutate(ctx context.Context, o Owner, locale string, fn func(ctx context.Context, c *Cart, lines []CartLine) error) (*CartView, error) {
	err := s.Store.Do(ctx, func(ctx context.Context) error {
		c, err := s.cart(ctx, o, true)
		if err != nil {
			return err
		}
		lines, err := s.Store.CartLines(ctx, c.ID)
		if err != nil {
			return err
		}
		if err := fn(ctx, c, lines); err != nil {
			return err
		}
		c.Updated = s.Now()
		return s.Store.UpdateCart(ctx, c)
	})
	if err != nil {
		return nil, fail(err)
	}
	return s.GetCart(ctx, o, locale)
}

func findLine(lines []CartLine, id string) *CartLine {
	for i := range lines {
		if lines[i].ProductID == id {
			return &lines[i]
		}
	}
	return nil
}

// orderableProduct : le produit existe, est publié et a un prix.
func (s *Service) orderableProduct(ctx context.Context, id, locale string) (*Product, error) {
	p, err := s.Catalog.Product(ctx, id, locale)
	if errors.Is(err, ErrNotFound) {
		return nil, invalidCode("/productId", "PRODUCT_NOT_FOUND", "produit introuvable")
	}
	if err != nil {
		return nil, unavailable("catalogue indisponible : réessayez dans un instant", err)
	}
	if !p.Orderable() {
		return nil, invalidCode("/productId", "NOT_ORDERABLE", "ce produit n'est pas commandable en ligne : demandez un devis")
	}
	return p, nil
}

// capQty : quantité plafonnée au stock disponible (produits en stock). 0 = rupture.
func (s *Service) capQty(ctx context.Context, p *Product, want int) (int, error) {
	want = min(want, domain.MaxLineQuantity)
	if p.MadeToOrder() {
		return want, nil
	}
	lv, err := s.Store.StockLevels(ctx, []string{p.ID}, false)
	if err != nil {
		return 0, err
	}
	return int(min(int64(want), lv[p.ID].Available())), nil
}

func (s *Service) AddItem(ctx context.Context, o Owner, locale, productID string, qty int) (*CartView, error) {
	if qty < 1 || qty > domain.MaxLineQuantity {
		return nil, invalid("/quantity", "quantité de 1 à 9999")
	}
	p, err := s.orderableProduct(ctx, productID, locale)
	if err != nil {
		return nil, err
	}
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		l := findLine(lines, p.ID)
		total := qty
		if l != nil && !l.Saved {
			total += l.Quantity
		} else if l == nil && countActive(lines) >= domain.MaxCartLines {
			return invalid("/productId", "panier plein (100 lignes au plus)")
		}
		capped, err := s.capQty(ctx, p, total)
		if err != nil {
			return err
		}
		if capped <= 0 {
			return conflict("OUT_OF_STOCK", p.Name+" est en rupture de stock")
		}
		return s.Store.PutCartLine(ctx, c.ID, CartLine{ProductID: p.ID, Quantity: capped, PriceAtAdd: p.PriceAmount, AddedAt: s.Now()})
	})
}

func countActive(lines []CartLine) int {
	n := 0
	for _, l := range lines {
		if !l.Saved {
			n++
		}
	}
	return n
}

func (s *Service) SetQuantity(ctx context.Context, o Owner, locale, productID string, qty int) (*CartView, error) {
	if qty < 1 || qty > domain.MaxLineQuantity {
		return nil, invalid("/quantity", "quantité de 1 à 9999")
	}
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		l := findLine(lines, productID)
		if l == nil || l.Saved {
			return notFound("produit absent du panier")
		}
		p, err := s.Catalog.Product(ctx, productID, locale)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return unavailable("catalogue indisponible : réessayez dans un instant", err)
		}
		if p != nil && p.Orderable() {
			if qty, err = s.capQty(ctx, p, qty); err != nil {
				return err
			}
			if qty <= 0 {
				return conflict("OUT_OF_STOCK", p.Name+" est en rupture de stock")
			}
		}
		l.Quantity = qty
		return s.Store.PutCartLine(ctx, c.ID, *l)
	})
}

func (s *Service) RemoveItem(ctx context.Context, o Owner, locale, productID string) (*CartView, error) {
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		if l := findLine(lines, productID); l == nil || l.Saved {
			return nil // déjà retiré : idempotent
		}
		return s.Store.DeleteCartLine(ctx, c.ID, productID)
	})
}

func (s *Service) SaveForLater(ctx context.Context, o Owner, locale, productID string) (*CartView, error) {
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		l := findLine(lines, productID)
		if l == nil {
			return notFound("produit absent du panier")
		}
		l.Saved = true
		return s.Store.PutCartLine(ctx, c.ID, *l)
	})
}

func (s *Service) MoveToCart(ctx context.Context, o Owner, locale, productID string) (*CartView, error) {
	p, err := s.orderableProduct(ctx, productID, locale)
	if err != nil {
		return nil, err
	}
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		l := findLine(lines, productID)
		if l == nil || !l.Saved {
			return notFound("produit absent de la liste « plus tard »")
		}
		capped, err := s.capQty(ctx, p, l.Quantity)
		if err != nil {
			return err
		}
		if capped <= 0 {
			return conflict("OUT_OF_STOCK", p.Name+" est en rupture de stock")
		}
		l.Saved, l.Quantity, l.PriceAtAdd = false, capped, p.PriceAmount
		return s.Store.PutCartLine(ctx, c.ID, *l)
	})
}

func (s *Service) RemoveSaved(ctx context.Context, o Owner, locale, productID string) (*CartView, error) {
	return s.mutate(ctx, o, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		if l := findLine(lines, productID); l == nil || !l.Saved {
			return nil
		}
		return s.Store.DeleteCartLine(ctx, c.ID, productID)
	})
}

func (s *Service) SetZone(ctx context.Context, o Owner, locale, code string) (*CartView, error) {
	code = strings.TrimSpace(code)
	z, err := s.Content.Zone(ctx, code)
	if errors.Is(err, ErrNotFound) || (err == nil && !z.Active) {
		return nil, invalidCode("/zoneCode", "ZONE_UNKNOWN", "zone de livraison inconnue")
	}
	if err != nil {
		return nil, unavailable("zones de livraison indisponibles : réessayez dans un instant", err)
	}
	return s.mutate(ctx, o, locale, func(_ context.Context, c *Cart, _ []CartLine) error {
		c.ZoneCode = z.Code
		return nil
	})
}

// ApplyPromo : un seul code par panier ; un nouveau code remplace le précédent. Erreurs PROMO_*.
func (s *Service) ApplyPromo(ctx context.Context, o Owner, locale, code string) (*CartView, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" || len(code) > 40 {
		return nil, invalidCode("/code", "PROMO_INVALID", "code promo invalide")
	}
	cur, err := s.GetCart(ctx, o, locale)
	if err != nil {
		return nil, err
	}
	p, err := s.Content.Promo(ctx, code)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return nil, unavailable("codes promo indisponibles : réessayez dans un instant", err)
	}
	if reason := p.Check(cur.Totals.Subtotal, s.Now()); reason != "" {
		msg := map[string]string{"PROMO_INVALID": "code promo inconnu", "PROMO_EXPIRED": "ce code promo a expiré",
			"PROMO_NOT_STARTED": "ce code promo n'est pas encore valable", "PROMO_MINIMUM": "montant minimum non atteint pour ce code"}[reason]
		return nil, invalidCode("/code", reason, msg)
	}
	return s.mutate(ctx, o, locale, func(_ context.Context, c *Cart, _ []CartLine) error {
		c.PromoCode = &p.Code
		return nil
	})
}

func (s *Service) RemovePromo(ctx context.Context, o Owner, locale string) (*CartView, error) {
	return s.mutate(ctx, o, locale, func(_ context.Context, c *Cart, _ []CartLine) error {
		c.PromoCode = nil
		return nil
	})
}

func (s *Service) SetNote(ctx context.Context, o Owner, locale, note string) (*CartView, error) {
	note = strings.TrimSpace(note)
	if len([]rune(note)) > 200 {
		return nil, invalid("/note", "200 caractères au plus")
	}
	return s.mutate(ctx, o, locale, func(_ context.Context, c *Cart, _ []CartLine) error {
		c.Note = nil
		if note != "" {
			c.Note = &note
		}
		return nil
	})
}

type MergeLine struct {
	ProductID string
	Quantity  int
}

type MergeInput struct {
	Items, Saved        []MergeLine
	PromoCode, ZoneCode *string
	Note                *string
}

// Merge : ajoute le panier du navigateur (ou d'un invité) au panier du compte. Les quantités s'additionnent,
// plafonnées au stock ; tout prix venant du navigateur est ignoré. Un produit inconnu, non commandable ou en
// rupture est ignoré sans erreur (le panier affiché le dit).
func (s *Service) Merge(ctx context.Context, userID, guestToken, locale string, in MergeInput) (*CartView, error) {
	if userID == "" {
		return nil, invalid("/userId", "compte requis")
	}
	if len(in.Items)+len(in.Saved) > domain.MaxCartLines*2 {
		return nil, invalid("/items", "trop de lignes")
	}
	owner := Owner{UserID: userID}
	hash := mergeHash(guestToken, in)
	if c, err := s.Store.Cart(ctx, owner, false); err == nil && c.MergeHash != nil && *c.MergeHash == hash {
		return s.GetCart(ctx, owner, locale) // même contenu déjà fusionné : rien de plus (idempotent)
	}
	// Lignes du panier invité serveur (s'il existe) : ajoutées comme celles du navigateur.
	if guestToken != "" {
		if g, err := s.Store.Cart(ctx, Owner{GuestToken: guestToken}, false); err == nil {
			gl, err := s.Store.CartLines(ctx, g.ID)
			if err != nil {
				return nil, fail(err)
			}
			for _, l := range gl {
				ml := MergeLine{l.ProductID, l.Quantity}
				if l.Saved {
					in.Saved = append(in.Saved, ml)
				} else {
					in.Items = append(in.Items, ml)
				}
			}
		}
	}
	ids := []string{}
	for _, l := range append(append([]MergeLine{}, in.Items...), in.Saved...) {
		if l.Quantity < 1 || l.Quantity > domain.MaxLineQuantity {
			return nil, invalid("/items", "quantité de 1 à 9999")
		}
		ids = append(ids, l.ProductID)
	}
	sort.Strings(ids)
	prods, err := s.products(ctx, ids, locale)
	if err != nil {
		return nil, err
	}
	var zone *string
	if in.ZoneCode != nil && strings.TrimSpace(*in.ZoneCode) != "" {
		if z, err := s.Content.Zone(ctx, strings.TrimSpace(*in.ZoneCode)); err == nil && z.Active {
			zone = &z.Code
		}
	}
	var promo *string
	if in.PromoCode != nil && strings.TrimSpace(*in.PromoCode) != "" {
		code := strings.ToUpper(strings.TrimSpace(*in.PromoCode))
		if p, err := s.Content.Promo(ctx, code); err == nil && p.Active {
			promo = &p.Code // validité complète (dates, minimum) jugée à chaque affichage
		}
	}
	view, err := s.mutate(ctx, owner, locale, func(ctx context.Context, c *Cart, lines []CartLine) error {
		cur := map[string]*CartLine{}
		for i := range lines {
			cur[lines[i].ProductID] = &lines[i]
		}
		put := func(ml MergeLine, saved bool) error {
			p := prods[ml.ProductID]
			if p == nil || !p.Orderable() {
				return nil
			}
			l := cur[ml.ProductID]
			if l == nil {
				if !saved && countActive(lines) >= domain.MaxCartLines {
					return nil
				}
				l = &CartLine{ProductID: p.ID, Saved: saved, PriceAtAdd: p.PriceAmount, AddedAt: s.Now()}
				cur[p.ID] = l
				lines = append(lines, *l)
			}
			if l.Saved && !saved { // présent « plus tard » côté serveur, dans le panier côté navigateur : il revient au panier
				l.Saved, l.Quantity = false, 0
			} else if !l.Saved && saved {
				return nil // déjà dans le panier : on ne le range pas
			}
			want := l.Quantity + ml.Quantity
			if !saved {
				q, err := s.capQty(ctx, p, want)
				if err != nil {
					return err
				}
				if q <= 0 {
					return nil
				}
				want = q
			}
			l.Quantity = min(want, domain.MaxLineQuantity)
			return s.Store.PutCartLine(ctx, c.ID, *l)
		}
		for _, ml := range in.Items {
			if err := put(ml, false); err != nil {
				return err
			}
		}
		for _, ml := range in.Saved {
			if err := put(ml, true); err != nil {
				return err
			}
		}
		if zone != nil {
			c.ZoneCode = *zone
		}
		if promo != nil {
			c.PromoCode = promo
		}
		if in.Note != nil {
			if n := strings.TrimSpace(*in.Note); n != "" && len([]rune(n)) <= 200 {
				c.Note = &n
			}
		}
		c.MergeHash = &hash
		return nil
	})
	if err != nil {
		return nil, err
	}
	return view, nil
}

// mergeHash : empreinte du contenu fusionné (ordre des lignes indifférent).
func mergeHash(guest string, in MergeInput) string {
	h := sha256.New()
	enc := func(tag string, ls []MergeLine) {
		cp := append([]MergeLine(nil), ls...)
		sort.Slice(cp, func(i, j int) bool { return cp[i].ProductID < cp[j].ProductID })
		for _, l := range cp {
			fmt.Fprintf(h, "%s|%s|%d\n", tag, l.ProductID, l.Quantity)
		}
	}
	enc("i", in.Items)
	enc("s", in.Saved)
	val := func(p *string) string {
		if p == nil {
			return ""
		}
		return *p
	}
	fmt.Fprintf(h, "g|%s\np|%s\nz|%s\nn|%s\n", guest, val(in.PromoCode), val(in.ZoneCode), val(in.Note))
	return hex.EncodeToString(h.Sum(nil))
}
