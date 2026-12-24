package application

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/pkg/events"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/protobuf/types/known/structpb"
)

const (
	EvOrderPlaced         = "order.placed.v1"
	EvOrderPaid           = "order.paid.v1"
	EvOrderStatusChanged  = "order.status_changed.v1"
	EvOrderCancelled      = "order.cancelled.v1"
	EvOrderPaymentExpired = "order.payment_expired.v1"
	EvAudit               = "audit.recorded.v1"
)

type CreateOrderInput struct {
	UserID, IdempotencyKey  string
	CustomerEmail, Locale   string
	CustomerName            *string
	Billing, Shipping       domain.Address
	PaymentMethodCode       string
	CustomerReference, Note *string
	AcceptTerms             bool
}

func money(v int64) *commonv1.Money {
	return &commonv1.Money{Amount: strconv.FormatInt(v, 10), Currency: domain.Currency}
}

// CreateOrder transforme le panier du client en commande. Refus LIGNE PAR LIGNE (`fields`) si un produit n'est plus
// commandable ou si le stock manque ; le prix est relu dans le catalogue et figé ; le stock est réservé selon le moyen
// de paiement. Idempotent par (client, clé).
func (s *Service) CreateOrder(ctx context.Context, in CreateOrderInput) (*Order, error) {
	in.Billing.Normalize()
	in.Shipping.Normalize()
	in.PaymentMethodCode = strings.TrimSpace(in.PaymentMethodCode)
	switch {
	case in.UserID == "":
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "connectez-vous pour commander")
	case strings.TrimSpace(in.IdempotencyKey) == "" || len(in.IdempotencyKey) > 200:
		return nil, invalid("/idempotencyKey", "clé d'idempotence manquante")
	case !in.AcceptTerms:
		return nil, invalidCode("/acceptTerms", "TERMS_NOT_ACCEPTED", "acceptez les conditions générales de vente")
	case !strings.Contains(in.CustomerEmail, "@"):
		return nil, precondition("EMAIL_REQUIRED", "adresse e-mail du compte manquante")
	case in.PaymentMethodCode == "":
		return nil, invalid("/paymentMethodCode", "choisissez un moyen de paiement")
	}
	if f := in.Shipping.Problem(); f != "" {
		return nil, invalid("/shippingAddress/"+f, "adresse de livraison incomplète")
	}
	if f := in.Billing.Problem(); f != "" {
		return nil, invalid("/billingAddress/"+f, "adresse de facturation incomplète")
	}
	for ptr, v := range map[string]*string{"/customerReference": in.CustomerReference, "/note": in.Note} {
		if v != nil {
			t := strings.TrimSpace(*v)
			limit := map[string]int{"/customerReference": 100, "/note": 500}[ptr]
			if len([]rune(t)) > limit {
				return nil, invalid(ptr, "texte trop long")
			}
		}
	}
	// Langue des e-mails au client : l'une des trois servies, français par défaut.
	switch l := strings.ToLower(strings.TrimSpace(in.Locale)); {
	case strings.HasPrefix(l, "en"):
		in.Locale = "en"
	case strings.HasPrefix(l, "es"):
		in.Locale = "es"
	default:
		in.Locale = "fr"
	}
	if o, err := s.Store.OrderByKey(ctx, in.UserID, in.IdempotencyKey); err == nil {
		return o, nil // même tentative rejouée
	} else if !errors.Is(err, ErrNotFound) {
		return nil, fail(err)
	}

	owner := Owner{UserID: in.UserID}
	c, err := s.cart(ctx, owner, false)
	if err != nil {
		return nil, err
	}
	lines, err := s.Store.CartLines(ctx, c.ID)
	if err != nil {
		return nil, fail(err)
	}
	active := []CartLine{}
	for _, l := range lines {
		if !l.Saved {
			active = append(active, l)
		}
	}
	if len(active) == 0 {
		return nil, precondition("CART_EMPTY", "votre panier est vide")
	}
	ids := make([]string, 0, len(active))
	for _, l := range active {
		ids = append(ids, l.ProductID)
	}
	prods, err := s.products(ctx, ids, in.Locale)
	if err != nil {
		return nil, err
	}
	pr, err := s.pricing(ctx, c.ZoneCode, c.PromoCode)
	if err != nil {
		return nil, err
	}
	if pr.zone == nil {
		return nil, invalidCode("/zoneCode", "ZONE_REQUIRED", "choisissez une zone de livraison")
	}

	// Lignes : prix relus et figés ; produit non commandable = refus de la ligne.
	var notOrderable []apperr.Field
	var subtotal int64
	rate := pr.commerce.TaxRateBP()
	olines := make([]OrderLine, 0, len(active))
	for i, l := range active {
		p := prods[l.ProductID]
		if p == nil || !p.Orderable() {
			notOrderable = append(notOrderable, apperr.Field{Pointer: "/lines/" + strconv.Itoa(i), Code: "NOT_ORDERABLE",
				Message: "produit " + l.ProductID + " : plus commandable en ligne"})
			continue
		}
		ol := OrderLine{ProductID: p.ID, SKU: p.SKU, Name: p.Name, Quantity: l.Quantity, UnitPrice: *p.PriceAmount, TaxRateBP: rate,
			LineTotal: *p.PriceAmount * int64(l.Quantity), FulfillmentMode: domain.FulfillStock}
		if p.MinOrderQty != nil && l.Quantity < *p.MinOrderQty {
			notOrderable = append(notOrderable, apperr.Field{Pointer: "/lines/" + strconv.Itoa(i), Code: "MIN_QUANTITY",
				Message: p.Name + " se commande par " + strconv.Itoa(*p.MinOrderQty) + " unités minimum ; votre panier en contient " +
					strconv.Itoa(l.Quantity) + ". Augmentez la quantité dans le panier ou retirez cet article."})
			continue
		}
		if p.MadeToOrder() {
			ol.FulfillmentMode, ol.LeadTimeDays = domain.FulfillMadeToOrder, p.LeadTimeDays
		}
		subtotal += ol.LineTotal
		olines = append(olines, ol)
	}
	if len(notOrderable) > 0 {
		return nil, apperr.Validation("certains produits ne sont plus commandables : retirez-les du panier", notOrderable...)
	}
	promo := pr.promo
	if c.PromoCode != nil {
		if reason := promo.Check(subtotal, s.Now()); reason != "" {
			return nil, conflict(reason, "le code promo ne s'applique plus : retirez-le ou changez-le")
		}
	}
	totals := domain.ComputeTotals(subtotal, promo, pr.zone, pr.commerce)

	// Moyen de paiement : doit être proposé pour ce pays, cette zone et ce montant.
	methods, err := s.Payments.Methods(ctx, in.Shipping.Country, totals.TotalInclTax, pr.zone.Code)
	if err != nil {
		return nil, unavailable("moyens de paiement indisponibles : réessayez dans un instant", err)
	}
	var method *PaymentMethod
	for i := range methods {
		if methods[i].Code == in.PaymentMethodCode {
			method = &methods[i]
		}
	}
	if method == nil {
		return nil, invalidCode("/paymentMethodCode", "PAYMENT_METHOD_UNAVAILABLE", "ce moyen de paiement n'est pas disponible pour cette commande")
	}
	if (method.MinAmount != nil && totals.TotalInclTax < *method.MinAmount) || (method.MaxAmnt != nil && totals.TotalInclTax > *method.MaxAmnt) {
		return nil, invalidCode("/paymentMethodCode", "PAYMENT_AMOUNT_OUT_OF_RANGE", "montant hors des limites de ce moyen de paiement : choisissez-en un autre")
	}
	var payExp *time.Time
	if domain.Prepaid(method.Kind) {
		if payExp, err = s.Payments.Window(ctx, method.Kind); err != nil {
			return nil, unavailable("moyens de paiement indisponibles : réessayez dans un instant", err)
		}
	}
	var fs domain.FulfillmentSettings
	if ok, err := s.Store.GetSetting(ctx, "fulfillment", &fs); err != nil {
		return nil, fail(err)
	} else if !ok {
		fs = domain.DefaultFulfillmentSettings()
	}

	now := s.Now()
	o := &Order{ID: s.NewID(), UserID: in.UserID, CustomerEmail: strings.TrimSpace(in.CustomerEmail), CustomerName: in.CustomerName,
		Locale: in.Locale, IdempotencyKey: in.IdempotencyKey, Status: domain.StatusPlaced, PaymentStatus: domain.PayPending,
		Currency: domain.Currency, Totals: totals, ZoneCode: pr.zone.Code, PaymentMethodCode: method.Code, PaymentKind: method.Kind,
		PaymentExpiresAt: payExp, Billing: in.Billing, Shipping: in.Shipping, Country: in.Shipping.Country, PlacedAt: now, UpdatedAt: now, Lines: olines}
	if promo != nil {
		o.PromoCode = &promo.Code
	}
	if in.CustomerReference != nil && strings.TrimSpace(*in.CustomerReference) != "" {
		o.CustomerReference = ptr(strings.TrimSpace(*in.CustomerReference))
	}
	if in.Note != nil && strings.TrimSpace(*in.Note) != "" {
		o.Note = ptr(strings.TrimSpace(*in.Note))
	} else if c.Note != nil {
		o.Note = c.Note
	}
	resExp := fs.ReservationExpiry(method.Kind, now, payExp)

	err = s.Store.Do(ctx, func(ctx context.Context) error {
		if _, err := s.Store.Cart(ctx, owner, true); err != nil { // une seule commande à la fois par panier
			return err
		}
		if prev, err := s.Store.OrderByKey(ctx, in.UserID, in.IdempotencyKey); err == nil {
			o = prev
			return errReplay
		}
		// Stock : verrou des produits en stock, dans un ordre fixe (pas d'interblocage), puis réservation.
		stockIDs := []string{}
		need := map[string]int64{}
		for _, l := range olines {
			if l.FulfillmentMode == domain.FulfillStock {
				if need[l.ProductID] == 0 {
					stockIDs = append(stockIDs, l.ProductID)
				}
				need[l.ProductID] += int64(l.Quantity)
			}
		}
		sort.Strings(stockIDs)
		levels, err := s.Store.StockLevels(ctx, stockIDs, true)
		if err != nil {
			return err
		}
		var short []apperr.Field
		for i, l := range olines {
			if l.FulfillmentMode != domain.FulfillStock {
				continue
			}
			if av := levels[l.ProductID].Available(); av < need[l.ProductID] {
				msg := l.Name + " : rupture de stock"
				if av > 0 {
					msg = l.Name + " : " + strconv.FormatInt(av, 10) + " disponible(s) seulement"
				}
				short = append(short, apperr.Field{Pointer: "/lines/" + strconv.Itoa(i), Code: "OUT_OF_STOCK", Message: msg})
			}
		}
		if len(short) > 0 {
			return apperr.New(codes.Aborted, "OUT_OF_STOCK", "stock insuffisant pour certains produits : ajustez les quantités").WithFields(short...)
		}
		for _, id := range stockIDs {
			lv := levels[id]
			lv.Reserved += need[id]
			lv.UpdatedAt = now
			if err := s.Store.PutStockLevel(ctx, lv); err != nil {
				return err
			}
			if err := s.Store.InsertReservation(ctx, &Reservation{OwnerRef: o.ID, ProductID: id, Quantity: need[id], Status: "active", ExpiresAt: resExp, CreatedAt: now}); err != nil {
				return err
			}
		}
		seq, err := s.Store.NextNumber(ctx, now.Year())
		if err != nil {
			return err
		}
		o.Number = domain.Number(now.Year(), seq)
		if err := s.Store.InsertOrder(ctx, o); err != nil {
			return err
		}
		h := History{Kind: "order", To: domain.StatusPlaced, At: now, Actor: domain.ActorCustomer}
		if err := s.Store.AddHistory(ctx, o.ID, h); err != nil {
			return err
		}
		o.History = []History{h}
		if err := s.Store.ClearCart(ctx, c.ID); err != nil {
			return err
		}
		pids := make([]string, 0, len(olines))
		for _, l := range olines {
			pids = append(pids, l.ProductID)
		}
		return s.Events.Publish(ctx, events.Event{Type: EvOrderPlaced, AggregateID: o.ID, ActorID: o.UserID, ActorType: "customer", Locale: o.Locale,
			Payload: &eventsv1.OrderPlaced{OrderId: o.ID, Number: o.Number, UserId: o.UserID, Currency: o.Currency, Total: money(o.Totals.TotalInclTax),
				ProductIds: pids, CustomerEmail: o.CustomerEmail, Locale: o.Locale}})
	})
	if errors.Is(err, errReplay) {
		return s.Store.Order(ctx, o.ID, false)
	}
	if err != nil {
		return nil, fail(err)
	}
	return o, nil
}

var errReplay = errors.New("commande déjà créée")

// ── lecture ───────────────────────────────────────────────────────────────────

// GetOrder : userID non vide = vue client (une commande d'un autre compte est « introuvable »).
func (s *Service) GetOrder(ctx context.Context, id, userID string) (*Order, error) {
	o, err := s.Store.Order(ctx, id, false)
	if errors.Is(err, ErrNotFound) || (err == nil && userID != "" && o.UserID != userID) {
		return nil, notFound("commande introuvable")
	}
	if err != nil {
		return nil, fail(err)
	}
	return o, nil
}

func (s *Service) ListOrders(ctx context.Context, f OrderFilter, page, size int, sortKey string) (*Page[*Order], error) {
	page, size = paging(page, size)
	if f.Status != nil && !oneOf(*f.Status, domain.StatusPlaced, domain.StatusPreparing, domain.StatusShipped, domain.StatusDelivered, domain.StatusCancelled) {
		return nil, invalid("/status", "statut inconnu")
	}
	if f.PaymentStatus != nil && !oneOf(*f.PaymentStatus, domain.PayPending, domain.PayPaid, domain.PayPartiallyRefunded, domain.PayRefunded, domain.PayFailed, domain.PayVoided) {
		return nil, invalid("/paymentStatus", "statut de paiement inconnu")
	}
	items, total, err := s.Store.Orders(ctx, f, size, (page-1)*size, sortKey)
	if err != nil {
		return nil, fail(err)
	}
	return pageOf(items, total, page, size), nil
}

func oneOf(v string, set ...string) bool {
	for _, x := range set {
		if v == x {
			return true
		}
	}
	return false
}

// ── changements d'état ────────────────────────────────────────────────────────

// releaseStock libère les réservations actives de la commande (annulation, expiration).
func (s *Service) releaseStock(ctx context.Context, orderID string, now time.Time) error {
	rs, err := s.Store.Reservations(ctx, orderID)
	if err != nil {
		return err
	}
	ids := []string{}
	for _, r := range rs {
		if r.Status == "active" {
			ids = append(ids, r.ProductID)
		}
	}
	sort.Strings(ids)
	levels, err := s.Store.StockLevels(ctx, ids, true)
	if err != nil {
		return err
	}
	for _, r := range rs {
		if r.Status != "active" {
			continue
		}
		if lv := levels[r.ProductID]; lv != nil {
			lv.Reserved = max(0, lv.Reserved-r.Quantity)
			lv.UpdatedAt = now
			if err := s.Store.PutStockLevel(ctx, lv); err != nil {
				return err
			}
		}
		if err := s.Store.SetReservationStatus(ctx, orderID, r.ProductID, "released"); err != nil {
			return err
		}
	}
	return nil
}

// consumeStock : à l'expédition, le stock réservé sort physiquement (mouvement « sale »).
func (s *Service) consumeStock(ctx context.Context, o *Order, actor string, now time.Time) error {
	rs, err := s.Store.Reservations(ctx, o.ID)
	if err != nil {
		return err
	}
	byProduct := map[string]*Reservation{}
	for _, r := range rs {
		byProduct[r.ProductID] = r
	}
	need := map[string]int64{}
	ids := []string{}
	for _, l := range o.Lines {
		if l.FulfillmentMode == domain.FulfillStock {
			if need[l.ProductID] == 0 {
				ids = append(ids, l.ProductID)
			}
			need[l.ProductID] += int64(l.Quantity)
		}
	}
	sort.Strings(ids)
	levels, err := s.Store.StockLevels(ctx, ids, true)
	if err != nil {
		return err
	}
	var short []apperr.Field
	for _, id := range ids {
		lv := levels[id]
		r := byProduct[id]
		reserved := int64(0)
		if r != nil && r.Status == "active" {
			reserved = r.Quantity
		}
		// Réservation expirée entre-temps : le stock doit être encore là.
		if lv == nil || lv.OnHand-(lv.Reserved-reserved) < need[id] {
			short = append(short, apperr.Field{Pointer: "/lines", Code: "OUT_OF_STOCK", Message: "stock insuffisant pour expédier le produit " + id})
			continue
		}
		lv.OnHand -= need[id]
		lv.Reserved = max(0, lv.Reserved-reserved)
		lv.UpdatedAt = now
		if err := s.Store.PutStockLevel(ctx, lv); err != nil {
			return err
		}
		ref := o.Number
		if err := s.Store.InsertMovement(ctx, &Movement{ID: s.NewID(), ProductID: id, Delta: -need[id], Reason: "sale", Reference: &ref, Actor: actor, At: now}); err != nil {
			return err
		}
		if r != nil {
			if err := s.Store.SetReservationStatus(ctx, o.ID, id, "consumed"); err != nil {
				return err
			}
		}
	}
	if len(short) > 0 {
		return apperr.New(codes.FailedPrecondition, "OUT_OF_STOCK", "stock insuffisant pour expédier : corrigez le stock d'abord").WithFields(short...)
	}
	return nil
}

func (s *Service) publishStatus(ctx context.Context, o *Order, from, actor string, reason *string) error {
	msg := &eventsv1.OrderStatusChanged{OrderId: o.ID, From: from, To: o.Status, Actor: actor, Reason: reason,
		CustomerEmail: o.CustomerEmail, Locale: o.Locale, Number: o.Number}
	return s.Events.Publish(ctx, events.Event{Type: EvOrderStatusChanged, AggregateID: o.ID, Locale: o.Locale, Payload: msg})
}

// cancel : annulation dans la transaction de l'appelant (commande verrouillée).
func (s *Service) cancel(ctx context.Context, o *Order, reason, actor string, note *string, now time.Time) error {
	from := o.Status
	if from == domain.StatusPlaced || from == domain.StatusPreparing {
		if err := s.releaseStock(ctx, o.ID, now); err != nil {
			return err
		}
	}
	o.Status, o.CancelledAt, o.CancellationReason, o.UpdatedAt = domain.StatusCancelled, &now, &reason, now
	payFrom := o.PaymentStatus
	switch o.PaymentStatus {
	case domain.PayPending, domain.PayFailed:
		o.PaymentStatus = domain.PayVoided
	case domain.PayPaid, domain.PayPartiallyRefunded:
		o.RefundPending = true // invariant du contrat : l'argent encaissé doit être rendu
	}
	if err := s.Store.UpdateOrder(ctx, o); err != nil {
		return err
	}
	if err := s.Store.AddHistory(ctx, o.ID, History{Kind: "order", From: &from, To: o.Status, At: now, Actor: actor, Note: note, Reason: &reason}); err != nil {
		return err
	}
	if payFrom != o.PaymentStatus {
		if err := s.Store.AddHistory(ctx, o.ID, History{Kind: "payment", From: &payFrom, To: o.PaymentStatus, At: now, Actor: actor}); err != nil {
			return err
		}
	}
	return s.Events.Publish(ctx, events.Event{Type: EvOrderCancelled, AggregateID: o.ID, Locale: o.Locale,
		Payload: &eventsv1.OrderCancelled{OrderId: o.ID, Reason: reason, CustomerEmail: o.CustomerEmail, Locale: o.Locale, Number: o.Number, RefundPending: o.RefundPending}})
}

// CancelOrder : annulation par le client, tant que le statut le permet (réglages : « placed » par défaut).
func (s *Service) CancelOrder(ctx context.Context, id, userID string) (*Order, error) {
	set, err := s.OrderSettings(ctx)
	if err != nil {
		return nil, err
	}
	err = s.Store.Do(ctx, func(ctx context.Context) error {
		o, err := s.Store.Order(ctx, id, true)
		if errors.Is(err, ErrNotFound) || (err == nil && o.UserID != userID) {
			return notFound("commande introuvable")
		}
		if err != nil {
			return err
		}
		if o.Status == domain.StatusCancelled {
			return nil // déjà annulée : idempotent
		}
		if !set.Cancellable(o.Status) {
			return precondition("ORDER_NOT_CANCELLABLE", "cette commande ne peut plus être annulée en ligne : contactez-nous")
		}
		return s.cancel(ctx, o, "customer_request", domain.ActorCustomer, nil, s.Now())
	})
	if err != nil {
		return nil, fail(err)
	}
	return s.Store.Order(ctx, id, false)
}

// Transition : changement de statut par l'équipe.
func (s *Service) Transition(ctx context.Context, a Actor, id, to string, reason, note *string) (*Order, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	if note != nil {
		if t := strings.TrimSpace(*note); t == "" {
			note = nil
		} else if len([]rune(t)) > 2000 {
			return nil, invalid("/note", "2000 caractères au plus")
		} else {
			note = &t
		}
	}
	err := s.Store.Do(ctx, func(ctx context.Context) error {
		o, err := s.Store.Order(ctx, id, true)
		if errors.Is(err, ErrNotFound) {
			return notFound("commande introuvable")
		}
		if err != nil {
			return err
		}
		if !domain.CanTransition(o.Status, to) {
			return precondition("INVALID_TRANSITION", "passage de « "+o.Status+" » à « "+to+" » impossible")
		}
		now := s.Now()
		from := o.Status
		before := map[string]any{"status": from, "paymentStatus": o.PaymentStatus}
		switch to {
		case domain.StatusCancelled:
			r := "other"
			if reason != nil && *reason != "" {
				r = *reason
			}
			if !domain.ValidReason(r) {
				return invalid("/reason", "motif d'annulation inconnu")
			}
			if from == domain.StatusShipped && (reason == nil || *reason == "") {
				return invalid("/reason", "motif obligatoire pour annuler une commande expédiée (colis perdu, refus…)")
			}
			if err := s.cancel(ctx, o, r, a.label(), note, now); err != nil {
				return err
			}
		case domain.StatusPreparing:
			if domain.Prepaid(o.PaymentKind) && o.PaymentStatus != domain.PayPaid {
				return precondition("PAYMENT_REQUIRED", "paiement non reçu : une commande prépayée se prépare une fois payée")
			}
			fallthrough
		default:
			if to == domain.StatusShipped {
				if err := s.consumeStock(ctx, o, a.label(), now); err != nil {
					return err
				}
			}
			if to == domain.StatusDelivered && o.PaymentStatus != domain.PayPaid {
				return precondition("PAYMENT_REQUIRED", "enregistrez d'abord le paiement (paiement à la livraison : « Marquer payé »)")
			}
			o.Status, o.UpdatedAt = to, now
			if err := s.Store.UpdateOrder(ctx, o); err != nil {
				return err
			}
			if err := s.Store.AddHistory(ctx, o.ID, History{Kind: "order", From: &from, To: to, At: now, Actor: a.label(), Note: note}); err != nil {
				return err
			}
			if err := s.publishStatus(ctx, o, from, a.label(), nil); err != nil {
				return err
			}
		}
		return s.audit(ctx, a, "order.transition", "order", o.ID, before, map[string]any{"status": o.Status, "paymentStatus": o.PaymentStatus})
	})
	if err != nil {
		return nil, fail(err)
	}
	return s.Store.Order(ctx, id, false)
}

func (s *Service) AddNote(ctx context.Context, a Actor, id, text string) error {
	text = strings.TrimSpace(text)
	if text == "" || len([]rune(text)) > 2000 {
		return invalid("/text", "note de 1 à 2000 caractères")
	}
	return fail(s.Store.Do(ctx, func(ctx context.Context) error {
		o, err := s.Store.Order(ctx, id, true)
		if errors.Is(err, ErrNotFound) {
			return notFound("commande introuvable")
		}
		if err != nil {
			return err
		}
		if err := s.Store.AddHistory(ctx, o.ID, History{Kind: "note", To: o.Status, At: s.Now(), Actor: a.label(), Note: &text}); err != nil {
			return err
		}
		return s.audit(ctx, a, "order.note", "order", o.ID, nil, map[string]any{"note": text})
	}))
}

// ── paiement (événements du service finance) ──────────────────────────────────

// PaymentSucceeded : l'argent est reçu. Une commande annulée entre-temps reste annulée, avec un remboursement à faire.
func (s *Service) PaymentSucceeded(ctx context.Context, orderID, paymentID string, amount int64) error {
	o, err := s.Store.Order(ctx, orderID, true)
	if errors.Is(err, ErrNotFound) {
		return nil // paiement d'autre chose (devis) : ignoré
	}
	if err != nil {
		return err
	}
	if o.PaymentStatus == domain.PayPaid && o.TotalPaid >= amount {
		return nil
	}
	now := s.Now()
	from := o.PaymentStatus
	o.TotalPaid += amount
	if o.TotalPaid >= o.Totals.TotalInclTax {
		o.PaymentStatus = domain.PayPaid
		o.PaidAt = &now
	}
	if o.Status == domain.StatusCancelled && o.TotalPaid > 0 {
		o.PaymentStatus, o.RefundPending = domain.PayPaid, true
		if o.PaidAt == nil {
			o.PaidAt = &now
		}
	}
	o.UpdatedAt = now
	if err := s.Store.UpdateOrder(ctx, o); err != nil {
		return err
	}
	if from != o.PaymentStatus {
		if err := s.Store.AddHistory(ctx, o.ID, History{Kind: "payment", From: &from, To: o.PaymentStatus, At: now, Actor: domain.ActorSystem}); err != nil {
			return err
		}
	}
	// Payée : la réservation tient jusqu'à l'expédition.
	if o.PaymentStatus == domain.PayPaid && o.Status != domain.StatusCancelled {
		if err := s.Store.HoldReservations(ctx, o.ID); err != nil {
			return err
		}
	}
	if o.PaymentStatus != domain.PayPaid {
		return nil
	}
	return s.Events.Publish(ctx, events.Event{Type: EvOrderPaid, AggregateID: o.ID, Locale: o.Locale,
		Payload: &eventsv1.OrderPaid{OrderId: o.ID, PaymentId: paymentID, Amount: money(amount), CustomerEmail: o.CustomerEmail, Locale: o.Locale, Number: o.Number}})
}

// PaymentFailed : la tentative a échoué ; la commande attend un nouvel essai jusqu'à l'échéance.
func (s *Service) PaymentFailed(ctx context.Context, orderID string) error {
	o, err := s.Store.Order(ctx, orderID, true)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if o.PaymentStatus != domain.PayPending {
		return nil
	}
	now := s.Now()
	o.PaymentStatus, o.UpdatedAt = domain.PayFailed, now
	if err := s.Store.UpdateOrder(ctx, o); err != nil {
		return err
	}
	from := domain.PayPending
	return s.Store.AddHistory(ctx, o.ID, History{Kind: "payment", From: &from, To: domain.PayFailed, At: now, Actor: domain.ActorSystem})
}

// ── échéances ─────────────────────────────────────────────────────────────────

// Sweep : annule les prépaiements non payés à l'échéance (si le réglage le permet) et libère les réservations
// expirées. Renvoie le nombre de commandes annulées.
func (s *Service) Sweep(ctx context.Context) (int, error) {
	set, err := s.OrderSettings(ctx)
	if err != nil {
		return 0, err
	}
	now := s.Now()
	n := 0
	if set.AutoCancelExpiredPrepayment {
		ids, err := s.Store.ExpiredOrders(ctx, now, 100)
		if err != nil {
			return 0, err
		}
		for _, id := range ids {
			err := s.Store.Do(ctx, func(ctx context.Context) error {
				o, err := s.Store.Order(ctx, id, true)
				if err != nil {
					return err
				}
				if o.Status != domain.StatusPlaced || (o.PaymentStatus != domain.PayPending && o.PaymentStatus != domain.PayFailed) ||
					o.PaymentExpiresAt == nil || o.PaymentExpiresAt.After(now) {
					return nil
				}
				if err := s.cancel(ctx, o, "payment_expired", domain.ActorSystem, nil, now); err != nil {
					return err
				}
				n++
				return s.Events.Publish(ctx, events.Event{Type: EvOrderPaymentExpired, AggregateID: o.ID, Locale: o.Locale,
					Payload: &eventsv1.OrderPaymentExpired{OrderId: o.ID, PaymentKind: o.PaymentKind, CustomerEmail: o.CustomerEmail, Locale: o.Locale, Number: o.Number}})
			})
			if err != nil {
				return n, err
			}
		}
	}
	// Réservations échues d'une commande non payée : le stock redevient disponible (la commande reste ouverte).
	rs, err := s.Store.ExpiredReservations(ctx, now, 200)
	if err != nil {
		return n, err
	}
	for _, r := range rs {
		err := s.Store.Do(ctx, func(ctx context.Context) error {
			o, err := s.Store.Order(ctx, r.OwnerRef, true)
			if err == nil && o.PaymentStatus == domain.PayPaid {
				// Payée : la réservation est gardée jusqu'à l'expédition.
				return s.Store.HoldReservations(ctx, r.OwnerRef)
			}
			lv, err := s.Store.StockLevels(ctx, []string{r.ProductID}, true)
			if err != nil {
				return err
			}
			if l := lv[r.ProductID]; l != nil {
				l.Reserved = max(0, l.Reserved-r.Quantity)
				l.UpdatedAt = now
				if err := s.Store.PutStockLevel(ctx, l); err != nil {
					return err
				}
			}
			return s.Store.SetReservationStatus(ctx, r.OwnerRef, r.ProductID, "released")
		})
		if err != nil {
			return n, err
		}
	}
	return n, nil
}

// ── réglages ──────────────────────────────────────────────────────────────────

func (s *Service) OrderSettings(ctx context.Context) (*domain.OrderSettings, error) {
	set := domain.DefaultOrderSettings()
	if _, err := s.Store.GetSetting(ctx, "order", &set); err != nil {
		return nil, fail(err)
	}
	return &set, nil
}

func (s *Service) PutOrderSettings(ctx context.Context, a Actor, in domain.OrderSettings) (*domain.OrderSettings, error) {
	if msg := in.Validate(); msg != "" {
		return nil, invalid("/settings", msg)
	}
	before, err := s.OrderSettings(ctx)
	if err != nil {
		return nil, err
	}
	err = s.Store.Do(ctx, func(ctx context.Context) error {
		if err := s.Store.PutSetting(ctx, "order", in, nonEmptyPtr(a.ID)); err != nil {
			return err
		}
		return s.audit(ctx, a, "order_settings.update", "settings", "order", structOf(before), structOf(in))
	})
	if err != nil {
		return nil, fail(err)
	}
	return &in, nil
}

func (s *Service) FulfillmentSettings(ctx context.Context) (*domain.FulfillmentSettings, error) {
	set := domain.DefaultFulfillmentSettings()
	if _, err := s.Store.GetSetting(ctx, "fulfillment", &set); err != nil {
		return nil, fail(err)
	}
	return &set, nil
}

func (s *Service) PutFulfillmentSettings(ctx context.Context, a Actor, in domain.FulfillmentSettings) (*domain.FulfillmentSettings, error) {
	if msg := in.Validate(); msg != "" {
		return nil, invalid("/settings", msg)
	}
	before, err := s.FulfillmentSettings(ctx)
	if err != nil {
		return nil, err
	}
	err = s.Store.Do(ctx, func(ctx context.Context) error {
		if err := s.Store.PutSetting(ctx, "fulfillment", in, nonEmptyPtr(a.ID)); err != nil {
			return err
		}
		return s.audit(ctx, a, "fulfillment_settings.update", "settings", "fulfillment", structOf(before), structOf(in))
	})
	if err != nil {
		return nil, fail(err)
	}
	return &in, nil
}

func nonEmptyPtr(v string) *string {
	if v == "" {
		return nil
	}
	return &v
}

// ── audit ─────────────────────────────────────────────────────────────────────

func (s *Service) audit(ctx context.Context, a Actor, action, entity, entityID string, before, after map[string]any) error {
	b, err1 := structpb.NewStruct(before)
	af, err2 := structpb.NewStruct(after)
	if err1 != nil || err2 != nil {
		return apperr.Internal(errors.Join(err1, err2))
	}
	actorType := "staff"
	if a.ID == "" {
		actorType = "system"
	}
	msg := &eventsv1.AuditRecorded{ActorType: actorType, ActorId: a.ID, Action: "orders." + action, Entity: "orders." + entity, EntityId: entityID, Before: b, After: af, Ip: a.IP}
	if before == nil {
		msg.Before = nil
	}
	if after == nil {
		msg.After = nil
	}
	return s.Events.Publish(ctx, events.Event{Type: EvAudit, AggregateID: entityID, ActorID: a.ID, ActorType: actorType, TraceID: a.TraceID, Payload: msg})
}

// structOf : valeur → carte (audit).
func structOf(v any) map[string]any {
	b, err := json.Marshal(v)
	if err != nil {
		return nil
	}
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	return m
}
