// Package clients : accès gRPC du service orders aux services catalog, content et finance (paiement).
package clients

import (
	"context"
	"strconv"
	"strings"
	"sync"
	"time"

	catalogv1 "github.com/theb20/FILTER/backend/pkg/gen/catalogadmin/v1"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	contentv1 "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	paymentv1 "github.com/theb20/FILTER/backend/pkg/gen/payment/v1"
	app "github.com/theb20/FILTER/backend/services/orders/internal/application"
	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

const timeout = 5 * time.Second

func call(ctx context.Context) (context.Context, context.CancelFunc) {
	ctx = metadata.AppendToOutgoingContext(ctx, "x-actor-type", "system", "x-caller", "orders")
	return context.WithTimeout(ctx, timeout)
}

func notFound(err error) bool { return status.Code(err) == codes.NotFound }

// ── catalogue ─────────────────────────────────────────────────────────────────

type Catalog struct {
	C catalogv1.CatalogAdminServiceClient
}

func localized(m map[string]string, locale string) string {
	for _, l := range []string{locale, "fr", "en", "es"} {
		if v := strings.TrimSpace(m[l]); v != "" {
			return v
		}
	}
	for _, v := range m {
		if v != "" {
			return v
		}
	}
	return ""
}

func (c Catalog) Product(ctx context.Context, id, locale string) (*app.Product, error) {
	ctx, cancel := call(ctx)
	defer cancel()
	r, err := c.C.GetProduct(ctx, &catalogv1.GetProductRequest{Id: id})
	if notFound(err) || status.Code(err) == codes.InvalidArgument {
		return nil, app.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	p := r.GetProduct()
	out := &app.Product{ID: p.GetId(), SKU: p.GetSku(), Name: localized(p.GetName().GetTexts(), locale), Status: p.GetStatus(),
		PriceMode: p.GetPriceMode(), FulfillmentMode: p.GetFulfillmentMode()}
	if p.PriceAmount != nil {
		v := p.GetPriceAmount()
		out.PriceAmount = &v
	}
	if p.LeadTimeDays != nil {
		v := int(p.GetLeadTimeDays())
		out.LeadTimeDays = &v
	}
	if p.MinOrderQuantity != nil {
		v := int(p.GetMinOrderQuantity())
		out.MinOrderQty = &v
	}
	if m := p.GetMedia(); len(m) > 0 {
		best := m[0]
		for _, x := range m {
			if x.GetSortOrder() < best.GetSortOrder() {
				best = x
			}
		}
		u := best.GetUrl()
		out.ImageURL, out.ImageAlt = &u, best.Alt
	}
	if out.Name == "" {
		out.Name = out.SKU
	}
	return out, nil
}

// ── contenu (réglages commerce, zones, codes promo) ───────────────────────────

// Content garde les réglages 30 s en mémoire : ils changent rarement et chaque panier les relit.
type Content struct {
	C  contentv1.ContentAdminServiceClient
	mu sync.Mutex
	at time.Time
	cm *domain.Commerce
}

func num(m map[string]any, k string) (float64, bool) {
	v, ok := m[k].(float64)
	return v, ok
}

func (c *Content) Commerce(ctx context.Context) (*domain.Commerce, error) {
	c.mu.Lock()
	if c.cm != nil && time.Since(c.at) < 30*time.Second {
		cm := c.cm
		c.mu.Unlock()
		return cm, nil
	}
	c.mu.Unlock()
	ctx, cancel := call(ctx)
	defer cancel()
	r, err := c.C.GetSettings(ctx, &contentv1.GetSettingsRequest{Key: "commerce"})
	if err != nil && !notFound(err) {
		return nil, err
	}
	d := r.GetData().AsMap()
	cm := &domain.Commerce{}
	if v, ok := num(d, "vatRate"); ok {
		cm.VATRate = &v
	}
	if v, ok := num(d, "freeShippingThreshold"); ok {
		n := int64(v)
		cm.FreeShippingThreshold = &n
	}
	if v, ok := num(d, "quoteMinItems"); ok {
		n := int(v)
		cm.QuoteMinItems = &n
	}
	if v, ok := num(d, "quoteMinAmount"); ok {
		n := int64(v)
		cm.QuoteMinAmount = &n
	}
	if v, ok := num(d, "lowStockThreshold"); ok {
		n := int(v)
		cm.LowStockThreshold = &n
	}
	cm.DefaultZone, _ = d["defaultZone"].(string)
	c.mu.Lock()
	c.cm, c.at = cm, time.Now()
	c.mu.Unlock()
	return cm, nil
}

func (c *Content) doc(ctx context.Context, kind, key string) (map[string]any, error) {
	ctx, cancel := call(ctx)
	defer cancel()
	r, err := c.C.GetDocument(ctx, &contentv1.GetDocumentRequest{Kind: kind, IdOrKey: key})
	if notFound(err) || status.Code(err) == codes.InvalidArgument {
		return nil, app.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return r.GetDocument().GetData().AsMap(), nil
}

func (c *Content) Zone(ctx context.Context, code string) (*domain.Zone, error) {
	if strings.TrimSpace(code) == "" {
		return nil, app.ErrNotFound
	}
	d, err := c.doc(ctx, "shipping_zone", code)
	if err != nil {
		return nil, err
	}
	z := &domain.Zone{Name: map[string]string{}}
	z.Code, _ = d["code"].(string)
	if v, ok := num(d, "fee"); ok {
		z.Fee = int64(v)
	}
	if v, ok := num(d, "daysMin"); ok {
		z.DaysMin = int(v)
	}
	if v, ok := num(d, "daysMax"); ok {
		z.DaysMax = int(v)
	}
	z.FreeEligible, _ = d["freeEligible"].(bool)
	// `active` absent = zone active (champ facultatif, comme l'affiche la vitrine).
	z.Active = true
	if v, ok := d["active"].(bool); ok {
		z.Active = v
	}
	if n, ok := d["name"].(map[string]any); ok {
		for k, v := range n {
			if s, ok := v.(string); ok {
				z.Name[k] = s
			}
		}
	}
	return z, nil
}

func parseTime(v any, endOfDay bool) *time.Time {
	s, _ := v.(string)
	if s == "" {
		return nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return &t
	}
	if t, err := time.Parse("2006-01-02", s); err == nil {
		if endOfDay {
			t = t.Add(24*time.Hour - time.Second) // valable jusqu'à la fin du jour (comme le site)
		}
		return &t
	}
	return nil
}

func (c *Content) Promo(ctx context.Context, code string) (*domain.Promo, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil, app.ErrNotFound
	}
	d, err := c.doc(ctx, "promo_code", code)
	if err != nil {
		return nil, err
	}
	p := &domain.Promo{Active: true}
	p.Code, _ = d["code"].(string)
	p.Type, _ = d["type"].(string)
	if v, ok := num(d, "value"); ok {
		p.Value = int64(v)
	}
	if v, ok := num(d, "minSubtotal"); ok {
		n := int64(v)
		p.MinSubtotal = &n
	}
	if v, ok := d["active"].(bool); ok {
		p.Active = v
	}
	p.StartsAt, p.ExpiresAt = parseTime(d["startsAt"], false), parseTime(d["expiresAt"], true)
	if p.Code == "" {
		p.Code = code
	}
	return p, nil
}

// ── paiement (service finance, contrat payment.v1) ────────────────────────────

type Payments struct {
	C paymentv1.PaymentServiceClient
}

var kindNames = map[paymentv1.PaymentKind]string{
	paymentv1.PaymentKind_PAYMENT_KIND_MOBILE_MONEY: domain.KindMobileMoney, paymentv1.PaymentKind_PAYMENT_KIND_CARD: domain.KindCard,
	paymentv1.PaymentKind_PAYMENT_KIND_BANK_TRANSFER: domain.KindBankTransfer, paymentv1.PaymentKind_PAYMENT_KIND_CASH_ON_DELIVERY: domain.KindCashOnDelivery,
	paymentv1.PaymentKind_PAYMENT_KIND_DEFERRED_INVOICE: domain.KindDeferred,
}

func KindName(k paymentv1.PaymentKind) string { return kindNames[k] }

func KindOf(name string) paymentv1.PaymentKind {
	for k, v := range kindNames {
		if v == name {
			return k
		}
	}
	return paymentv1.PaymentKind_PAYMENT_KIND_UNSPECIFIED
}

func amountOf(m interface{ GetAmount() string }) *int64 {
	if m == nil {
		return nil
	}
	v, err := strconv.ParseInt(m.GetAmount(), 10, 64)
	if err != nil {
		return nil
	}
	return &v
}

func (p Payments) Methods(ctx context.Context, country string, amount int64, zone string) ([]app.PaymentMethod, error) {
	ctx, cancel := call(ctx)
	defer cancel()
	r, err := p.C.ListPaymentMethods(ctx, &paymentv1.ListPaymentMethodsRequest{Country: country, CustomerKind: "individual",
		Amount: moneyPB(amount), ZoneCode: &zone})
	if err != nil {
		return nil, err
	}
	out := []app.PaymentMethod{}
	for _, m := range r.GetItems() {
		pm := app.PaymentMethod{Code: m.GetCode(), Kind: KindName(m.GetKind())}
		if m.MinAmount != nil {
			pm.MinAmount = amountOf(m.GetMinAmount())
		}
		if m.MaxAmount != nil {
			pm.MaxAmnt = amountOf(m.GetMaxAmount())
		}
		out = append(out, pm)
	}
	return out, nil
}

func (p Payments) Window(ctx context.Context, kind string) (*time.Time, error) {
	ctx, cancel := call(ctx)
	defer cancel()
	r, err := p.C.GetPaymentWindow(ctx, &paymentv1.GetPaymentWindowRequest{Kind: KindOf(kind)})
	if err != nil {
		return nil, err
	}
	if r.ExpiresAt == nil {
		return nil, nil
	}
	t := r.GetExpiresAt().AsTime()
	return &t, nil
}

func moneyPB(v int64) *commonv1.Money {
	return &commonv1.Money{Amount: strconv.FormatInt(v, 10), Currency: domain.Currency}
}
