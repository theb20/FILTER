// Package domain : règles de la commande directe (phase 1, docs/PROPOSITION-COMMANDE.md). Aucune dépendance technique.
package domain

import (
	"fmt"
	"math"
	"strings"
	"time"
)

const (
	Currency = "XOF" // devise de commande (phase 1)

	// Statuts logistiques (PROPOSITION-STATUTS.md, validé).
	StatusPlaced    = "placed"
	StatusPreparing = "preparing"
	StatusShipped   = "shipped"
	StatusDelivered = "delivered"
	StatusCancelled = "cancelled"

	// Statuts de paiement de la commande.
	PayPending           = "pending"
	PayPaid              = "paid"
	PayPartiallyRefunded = "partially_refunded"
	PayRefunded          = "refunded"
	PayFailed            = "failed"
	PayVoided            = "voided"

	KindMobileMoney    = "mobile_money"
	KindCard           = "card"
	KindBankTransfer   = "bank_transfer"
	KindCashOnDelivery = "cash_on_delivery"
	KindDeferred       = "deferred_invoice"

	FulfillStock       = "stock"
	FulfillMadeToOrder = "made_to_order"

	MaxLineQuantity = 9999
	MaxCartLines    = 100

	ActorSystem   = "system"
	ActorCustomer = "customer"
)

// Motifs d'annulation (contrat).
var CancellationReasons = []string{"customer_request", "payment_expired", "payment_failed", "delivery_refused", "lost_parcel", "undeliverable", "stock_issue", "other"}

// Prepaid : le paiement doit arriver AVANT la préparation (Mobile Money, carte, virement).
func Prepaid(kind string) bool {
	return kind == KindMobileMoney || kind == KindCard || kind == KindBankTransfer
}

// ── totaux ────────────────────────────────────────────────────────────────────

// Commerce : réglages commerce du site (service content). nil = non renseigné : la règle ne s'applique pas.
type Commerce struct {
	VATRate               *float64 // pourcentage (18 = 18 %)
	FreeShippingThreshold *int64
	QuoteMinItems         *int
	QuoteMinAmount        *int64
	LowStockThreshold     *int
	DefaultZone           string
}

// TaxRateBP : taux de TVA en points de base (1800 = 18 %).
func (c *Commerce) TaxRateBP() int {
	if c == nil || c.VATRate == nil {
		return 0
	}
	return int(math.Round(*c.VATRate * 100))
}

type Zone struct {
	Code             string
	Name             map[string]string
	Fee              int64
	DaysMin, DaysMax int
	FreeEligible     bool
	Active           bool
}

type Promo struct {
	Code, Type  string // percent | fixed
	Value       int64
	MinSubtotal *int64
	StartsAt    *time.Time
	ExpiresAt   *time.Time
	Active      bool
}

// PromoCheck : "" si le code s'applique ; sinon PROMO_INVALID, PROMO_EXPIRED, PROMO_NOT_STARTED ou PROMO_MINIMUM.
func (p *Promo) Check(subtotal int64, now time.Time) string {
	switch {
	case p == nil || !p.Active:
		return "PROMO_INVALID"
	case p.StartsAt != nil && now.Before(*p.StartsAt):
		return "PROMO_NOT_STARTED"
	case p.ExpiresAt != nil && now.After(*p.ExpiresAt):
		return "PROMO_EXPIRED"
	case p.MinSubtotal != nil && subtotal < *p.MinSubtotal:
		return "PROMO_MINIMUM"
	}
	return ""
}

// Discount : jamais supérieure au sous-total.
func (p *Promo) Discount(subtotal int64) int64 {
	if p == nil {
		return 0
	}
	d := p.Value
	if p.Type == "percent" {
		d = int64(math.Round(float64(subtotal) * float64(p.Value) / 100))
	}
	return min(d, subtotal)
}

type Totals struct {
	Subtotal, PromoDiscount, Shipping int64
	FreeShipping                      bool
	TotalExclTax                      int64
	TaxRateBP                         int
	Tax, TotalInclTax                 int64
	FreeShippingRemaining             *int64
}

// ComputeTotals : MÊMES règles que le récapitulatif du site (frontend/src/assets/lib/cartTotals.js) — remise, puis
// livraison (gratuite au-delà du seuil si la zone y est éligible), puis TVA sur (HT après remise + livraison).
func ComputeTotals(subtotal int64, promo *Promo, zone *Zone, c *Commerce) Totals {
	t := Totals{Subtotal: subtotal, TaxRateBP: c.TaxRateBP()}
	t.PromoDiscount = promo.Discount(subtotal)
	after := subtotal - t.PromoDiscount
	has := subtotal > 0
	freeKnown := zone != nil && zone.FreeEligible && c != nil && c.FreeShippingThreshold != nil
	t.FreeShipping = has && freeKnown && after >= *c.FreeShippingThreshold
	if has && !t.FreeShipping && zone != nil {
		t.Shipping = zone.Fee
	}
	t.TotalExclTax = after + t.Shipping
	if c != nil && c.VATRate != nil {
		t.Tax = int64(math.Round(float64(t.TotalExclTax) * *c.VATRate / 100))
	}
	t.TotalInclTax = t.TotalExclTax + t.Tax
	if freeKnown {
		r := max(0, *c.FreeShippingThreshold-after)
		t.FreeShippingRemaining = &r
	}
	return t
}

// ── statuts ───────────────────────────────────────────────────────────────────

// CanTransition : cycle logistique placed → preparing → shipped → delivered, annulation possible avant livraison.
func CanTransition(from, to string) bool {
	switch from {
	case StatusPlaced:
		return to == StatusPreparing || to == StatusCancelled
	case StatusPreparing:
		return to == StatusShipped || to == StatusCancelled
	case StatusShipped:
		return to == StatusDelivered || to == StatusCancelled
	}
	return false
}

func ValidReason(r string) bool {
	for _, x := range CancellationReasons {
		if x == r {
			return true
		}
	}
	return false
}

// Number : CMD-2026-000001.
func Number(year int, seq int64) string { return fmt.Sprintf("CMD-%d-%06d", year, seq) }

// ── réglages ──────────────────────────────────────────────────────────────────

type OrderSettings struct {
	OrdersDays                  *int     `json:"ordersDays,omitempty"`
	InvoicesDays                *int     `json:"invoicesDays,omitempty"`
	CustomerCancellableStatuses []string `json:"customerCancellableStatuses"`
	InvoiceIssuanceMoment       string   `json:"invoiceIssuanceMoment,omitempty"`
	AutoCancelExpiredPrepayment bool     `json:"autoCancelExpiredPrepayments"`
}

// DefaultOrderSettings : validés le 10 déc. 2026 (annulation par le client tant que la commande est « placed »).
func DefaultOrderSettings() OrderSettings {
	return OrderSettings{CustomerCancellableStatuses: []string{StatusPlaced}, AutoCancelExpiredPrepayment: true}
}

func (s *OrderSettings) Validate() string {
	for _, st := range s.CustomerCancellableStatuses {
		if st != StatusPlaced && st != StatusPreparing {
			return "le client ne peut annuler qu'une commande enregistrée ou en préparation"
		}
	}
	if s.InvoiceIssuanceMoment != "" && s.InvoiceIssuanceMoment != "on_payment" && s.InvoiceIssuanceMoment != "on_shipment" {
		return "moment d'émission de facture : on_payment ou on_shipment"
	}
	for _, d := range []*int{s.OrdersDays, s.InvoicesDays} {
		if d != nil && (*d < 1 || *d > 3650) {
			return "durée de conservation : de 1 à 3650 jours"
		}
	}
	return ""
}

func (s *OrderSettings) Cancellable(status string) bool {
	for _, x := range s.CustomerCancellableStatuses {
		if x == status {
			return true
		}
	}
	return false
}

const (
	ResPaymentWindow = "payment_window"
	ResFixedMinutes  = "fixed_minutes"
	ResUntilDelivery = "until_delivery"
)

type ReservationPolicy struct {
	Mode    string `json:"mode"`
	Minutes *int   `json:"minutes,omitempty"`
}

type FulfillmentSettings struct {
	MobileMoney       ReservationPolicy `json:"mobileMoney"`
	Card              ReservationPolicy `json:"card"`
	BankTransfer      ReservationPolicy `json:"bankTransfer"`
	CashOnDelivery    ReservationPolicy `json:"cashOnDelivery"`
	DeferredInvoice   ReservationPolicy `json:"deferredInvoice"`
	LowStockThreshold *int              `json:"lowStockThreshold,omitempty"`
}

// DefaultFulfillmentSettings : Mobile Money et carte 30 min ; virement = fenêtre de paiement ; livraison et différé
// jusqu'à la livraison (validé le 10 déc. 2026).
func DefaultFulfillmentSettings() FulfillmentSettings {
	m := 30
	return FulfillmentSettings{
		MobileMoney: ReservationPolicy{Mode: ResFixedMinutes, Minutes: &m}, Card: ReservationPolicy{Mode: ResFixedMinutes, Minutes: &m},
		BankTransfer: ReservationPolicy{Mode: ResPaymentWindow}, CashOnDelivery: ReservationPolicy{Mode: ResUntilDelivery},
		DeferredInvoice: ReservationPolicy{Mode: ResUntilDelivery},
	}
}

func (s *FulfillmentSettings) Policy(kind string) ReservationPolicy {
	switch kind {
	case KindMobileMoney:
		return s.MobileMoney
	case KindCard:
		return s.Card
	case KindBankTransfer:
		return s.BankTransfer
	case KindCashOnDelivery:
		return s.CashOnDelivery
	}
	return s.DeferredInvoice
}

func (s *FulfillmentSettings) Validate() string {
	for _, p := range []ReservationPolicy{s.MobileMoney, s.Card, s.BankTransfer, s.CashOnDelivery, s.DeferredInvoice} {
		switch p.Mode {
		case ResPaymentWindow, ResUntilDelivery:
		case ResFixedMinutes:
			if p.Minutes == nil || *p.Minutes < 5 || *p.Minutes > 7*24*60 {
				return "durée de réservation : de 5 minutes à 7 jours"
			}
		default:
			return "mode de réservation inconnu"
		}
	}
	if s.LowStockThreshold != nil && (*s.LowStockThreshold < 0 || *s.LowStockThreshold > 100000) {
		return "seuil de stock bas invalide"
	}
	return ""
}

// ReservationExpiry : fin de réservation du stock selon le moyen de paiement. nil = jusqu'à la livraison.
func (s *FulfillmentSettings) ReservationExpiry(kind string, now time.Time, paymentExpires *time.Time) *time.Time {
	p := s.Policy(kind)
	switch p.Mode {
	case ResFixedMinutes:
		t := now.Add(time.Duration(*p.Minutes) * time.Minute)
		// Jamais avant la fin de la fenêtre de paiement : un client qui paie à temps trouve son stock.
		if paymentExpires != nil && paymentExpires.After(t) {
			t = *paymentExpires
		}
		return &t
	case ResPaymentWindow:
		return paymentExpires
	}
	return nil
}

// ── adresses ──────────────────────────────────────────────────────────────────

type Address struct {
	Line1       string  `json:"line1"`
	Line2       *string `json:"line2,omitempty"`
	City        string  `json:"city"`
	Region      *string `json:"region,omitempty"`
	PostalCode  *string `json:"postalCode,omitempty"`
	Country     string  `json:"country"`
	ContactName *string `json:"contactName,omitempty"`
	Phone       *string `json:"phone,omitempty"`
}

func (a *Address) Normalize() {
	a.Line1, a.City, a.Country = strings.TrimSpace(a.Line1), strings.TrimSpace(a.City), strings.ToUpper(strings.TrimSpace(a.Country))
	for _, p := range []**string{&a.Line2, &a.Region, &a.PostalCode, &a.ContactName, &a.Phone} {
		if *p != nil {
			v := strings.TrimSpace(**p)
			if v == "" {
				*p = nil
			} else {
				*p = &v
			}
		}
	}
}

// Problem : "" si l'adresse est complète, sinon le champ fautif.
func (a *Address) Problem() string {
	switch {
	case a.Line1 == "" || len([]rune(a.Line1)) > 200:
		return "line1"
	case a.City == "" || len([]rune(a.City)) > 100:
		return "city"
	case len(a.Country) != 2:
		return "country"
	case a.Line2 != nil && len([]rune(*a.Line2)) > 200:
		return "line2"
	}
	return ""
}
