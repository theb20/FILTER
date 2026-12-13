package server

import (
	"context"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/theb20/FILTER/backend/pkg/apperr"
	cartv1 "github.com/theb20/FILTER/backend/pkg/gen/cart/v1"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	fulfillmentv1 "github.com/theb20/FILTER/backend/pkg/gen/fulfillment/v1"
	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	orderv1 "github.com/theb20/FILTER/backend/pkg/gen/order/v1"
	paymentv1 "github.com/theb20/FILTER/backend/pkg/gen/payment/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
	"google.golang.org/grpc/codes"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Commande directe, phase 1 (décisions du 10 déc. 2026, docs/PROPOSITION-COMMANDE.md). Le gateway traduit le contrat
// HTTP vers les services orders (panier, commandes, stock) et finance (paiement). Il ne calcule AUCUN montant : il
// relit la commande pour connaître le reste à payer et le transmet à finance.

func (h *handler) orders() error {
	if h.cart == nil || h.ord == nil || h.ful == nil {
		return apperr.New(codes.Unimplemented, apperr.CodeNotImplemented, "le service orders n'est pas configuré")
	}
	return nil
}

func (h *handler) payments() error {
	if h.pay == nil {
		return apperr.New(codes.Unimplemented, apperr.CodeNotImplemented, "le paiement des commandes n'est pas configuré")
	}
	return nil
}

// ── conversions ───────────────────────────────────────────────────────────────

func amountOf(m *commonv1.Money) int64 {
	v, _ := strconv.ParseInt(m.GetAmount(), 10, 64)
	return v
}

func moneyOut(m *commonv1.Money) api.Money {
	cur := m.GetCurrency()
	if cur == "" {
		cur = "XOF"
	}
	amt := m.GetAmount()
	if amt == "" {
		amt = "0"
	}
	return api.Money{Amount: amt, Currency: cur}
}

func nilMoney(m *commonv1.Money) api.NilMoney {
	if m == nil {
		return api.NilMoney{Null: true}
	}
	return api.NewNilMoney(moneyOut(m))
}

func oNilStr(p *string) api.NilString {
	if p == nil {
		return api.NilString{Null: true}
	}
	return api.NewNilString(*p)
}

func optNilStr(p *string) api.OptNilString {
	if p == nil {
		v := api.OptNilString{}
		v.SetToNull()
		return v
	}
	return api.NewOptNilString(*p)
}

func oNilI32(p *int32) api.NilInt32 {
	if p == nil {
		return api.NilInt32{Null: true}
	}
	return api.NewNilInt32(*p)
}

func optNilTime(t *timestamppb.Timestamp) api.OptNilDateTime {
	if t == nil {
		v := api.OptNilDateTime{}
		v.SetToNull()
		return v
	}
	return api.NewOptNilDateTime(t.AsTime())
}

func strOrNil(v api.OptNilString) *string {
	if !v.Set || v.Null {
		return nil
	}
	s := v.Value
	return &s
}

func totalsOut(t *commonv1.Totals) api.Totals {
	return api.Totals{Subtotal: moneyOut(t.GetSubtotal()), VolumeDiscountTotal: moneyOut(t.GetVolumeDiscountTotal()), PromoDiscount: moneyOut(t.GetPromoDiscount()),
		Shipping: moneyOut(t.GetShipping()), FreeShipping: t.GetFreeShipping(), TotalExclTax: moneyOut(t.GetTotalExclTax()), TaxRateBp: t.GetTaxRateBp(),
		Tax: moneyOut(t.GetTax()), TotalInclTax: moneyOut(t.GetTotalInclTax()), FreeShippingRemaining: nilMoney(t.FreeShippingRemaining)}
}

func phoneOut(p *string) api.OptNilPhoneE164 {
	if p == nil {
		v := api.OptNilPhoneE164{}
		v.SetToNull()
		return v
	}
	return api.NewOptNilPhoneE164(api.PhoneE164(*p))
}

func addressOut(a *commonv1.Address) api.Address {
	return api.Address{Line1: a.GetLine1(), Line2: optNilStr(a.Line2), City: a.GetCity(), Region: optNilStr(a.Region), PostalCode: optNilStr(a.PostalCode),
		Country: api.CountryCode(a.GetCountry()), ContactName: optNilStr(a.ContactName), Phone: phoneOut(a.PhoneE164)}
}

func addressIn(a api.Address) *commonv1.Address {
	out := &commonv1.Address{Line1: a.Line1, Line2: strOrNil(a.Line2), City: a.City, Region: strOrNil(a.Region), PostalCode: strOrNil(a.PostalCode),
		Country: string(a.Country), ContactName: strOrNil(a.ContactName)}
	if a.Phone.Set && !a.Phone.Null {
		p := string(a.Phone.Value)
		out.PhoneE164 = &p
	}
	return out
}

// ── panier ────────────────────────────────────────────────────────────────────

// cartOwner : client connecté, sinon jeton d'invité (cookie). Sans l'un ni l'autre : 401.
func cartOwner(ctx context.Context) (*cartv1.Owner, error) {
	if c := claimsFrom(ctx); c != nil && c.Subject != "" {
		return &cartv1.Owner{Owner: &cartv1.Owner_UserId{UserId: c.Subject}}, nil
	}
	if g := guestTokenFrom(ctx); g != "" {
		return &cartv1.Owner{Owner: &cartv1.Owner_GuestToken{GuestToken: g}}, nil
	}
	return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "connectez-vous pour retrouver votre panier")
}

func cartItemOut(it *cartv1.CartItem) api.CartItem {
	out := api.CartItem{ProductId: uuidOf(it.GetProductId()), Sku: it.GetSku(), Name: it.GetName(), Quantity: int64(it.GetQuantity()),
		ListUnitPrice: api.NewOptMoney(moneyOut(it.GetListUnitPrice())), UnitPrice: moneyOut(it.GetUnitPrice()), LineTotal: moneyOut(it.GetLineTotal()),
		Orderable: it.GetOrderable(), PriceChanged: it.GetPriceChanged(),
		Availability: api.Availability{Status: api.AvailabilityStatus(it.GetAvailabilityStatus()),
			ShipsWithinDays: api.DayRange{Min: it.GetShipsWithinDays().GetMin(), Max: it.GetShipsWithinDays().GetMax()}}}
	out.Image.SetToNull()
	if it.ImageUrl != nil {
		if u, err := url.Parse(it.GetImageUrl()); err == nil {
			img := api.ImageRef{URL: *u, Alt: optNilStr(it.ImageAlt)}
			out.Image = api.NewOptNilImageRef(img)
		}
	}
	out.Discount.SetToNull()
	if it.MaxQuantity != nil {
		out.MaxQuantity = api.NewOptNilInt64(it.GetMaxQuantity())
	} else {
		out.MaxQuantity.SetToNull()
	}
	if it.PriceAtAdd != nil {
		out.PriceAtAdd = api.NewOptNilMoney(moneyOut(it.GetPriceAtAdd()))
	} else {
		out.PriceAtAdd.SetToNull()
	}
	if it.AvailabilityQuantity != nil {
		out.Availability.Quantity = api.NewOptNilInt64(it.GetAvailabilityQuantity())
	} else {
		out.Availability.Quantity.SetToNull()
	}
	if it.LeadTimeDays != nil {
		out.Availability.LeadTimeDays = api.NewOptNilInt32(it.GetLeadTimeDays())
	} else {
		out.Availability.LeadTimeDays.SetToNull()
	}
	return out
}

func cartOut(c *cartv1.Cart) *api.Cart {
	q := c.GetQuoteEligibility()
	out := &api.Cart{ID: uuidOf(c.GetId()), Currency: c.GetCurrency(), ZoneCode: c.GetZoneCode(), PromoCode: optNilStr(c.PromoCode), Note: optNilStr(c.Note),
		Items: []api.CartItem{}, Saved: []api.CartItem{}, Totals: totalsOut(c.GetTotals()), Alerts: []api.CartAlert{},
		QuoteEligibility: api.QuoteEligibility{Eligible: q.GetEligible(), MinItems: q.GetMinItems(), MinAmount: moneyOut(q.GetMinAmount()),
			RemainingItems: q.GetRemainingItems(), RemainingAmount: moneyOut(q.GetRemainingAmount())}}
	if c.UpdatedAt != nil {
		out.UpdatedAt = api.NewOptDateTime(c.GetUpdatedAt().AsTime())
	}
	for _, it := range c.GetItems() {
		out.Items = append(out.Items, cartItemOut(it))
	}
	for _, it := range c.GetSaved() {
		out.Saved = append(out.Saved, cartItemOut(it))
	}
	for _, a := range c.GetAlerts() {
		out.Alerts = append(out.Alerts, api.CartAlert{Code: api.CartAlertCode(a.GetCode()), ProductId: uuidOf(a.GetProductId()), Message: a.GetMessage()})
	}
	return out
}

// cartCall : prépare l'appel au panier (service configuré, propriétaire connu).
func (h *handler) cartCall(ctx context.Context) (context.Context, context.CancelFunc, *cartv1.Owner, error) {
	if err := h.orders(); err != nil {
		return nil, nil, nil, err
	}
	o, err := cartOwner(ctx)
	if err != nil {
		return nil, nil, nil, err
	}
	ctx, cancel := h.rpc(ctx)
	return ctx, cancel, o, nil
}

func (h *handler) GetCart(ctx context.Context, _ api.GetCartParams) (api.GetCartRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.GetCart(ctx, &cartv1.GetCartRequest{Owner: o, Currency: "XOF"})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) AddCartItem(ctx context.Context, req *api.CartAddItem, _ api.AddCartItemParams) (api.AddCartItemRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.AddItem(ctx, &cartv1.AddItemRequest{Owner: o, Currency: "XOF", ProductId: req.ProductId.String(), Quantity: int32(min(req.Quantity, 9999))})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) SetCartItemQuantity(ctx context.Context, req *api.CartSetQuantity, p api.SetCartItemQuantityParams) (api.SetCartItemQuantityRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.SetQuantity(ctx, &cartv1.SetQuantityRequest{Owner: o, Currency: "XOF", ProductId: p.ProductId.String(), Quantity: int32(min(req.Quantity, 9999))})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) RemoveCartItem(ctx context.Context, p api.RemoveCartItemParams) (api.RemoveCartItemRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.RemoveItem(ctx, &cartv1.RemoveItemRequest{Owner: o, Currency: "XOF", ProductId: p.ProductId.String()})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) SaveCartItemForLater(ctx context.Context, p api.SaveCartItemForLaterParams) (api.SaveCartItemForLaterRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.SaveForLater(ctx, &cartv1.SaveForLaterRequest{Owner: o, Currency: "XOF", ProductId: p.ProductId.String()})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) MoveSavedItemToCart(ctx context.Context, p api.MoveSavedItemToCartParams) (api.MoveSavedItemToCartRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.MoveToCart(ctx, &cartv1.MoveToCartRequest{Owner: o, Currency: "XOF", ProductId: p.ProductId.String()})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) RemoveSavedItem(ctx context.Context, p api.RemoveSavedItemParams) (api.RemoveSavedItemRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.RemoveSaved(ctx, &cartv1.RemoveSavedRequest{Owner: o, Currency: "XOF", ProductId: p.ProductId.String()})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) SetCartZone(ctx context.Context, req *api.CartZone, _ api.SetCartZoneParams) (api.SetCartZoneRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.SetZone(ctx, &cartv1.SetZoneRequest{Owner: o, Currency: "XOF", ZoneCode: req.ZoneCode})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) ApplyPromoCode(ctx context.Context, req *api.CartPromo, _ api.ApplyPromoCodeParams) (api.ApplyPromoCodeRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.ApplyPromo(ctx, &cartv1.ApplyPromoRequest{Owner: o, Currency: "XOF", Code: req.Code})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) RemovePromoCode(ctx context.Context, _ api.RemovePromoCodeParams) (api.RemovePromoCodeRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.RemovePromo(ctx, &cartv1.RemovePromoRequest{Owner: o, Currency: "XOF"})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func (h *handler) SetCartNote(ctx context.Context, req *api.CartNote, _ api.SetCartNoteParams) (api.SetCartNoteRes, error) {
	ctx, cancel, o, err := h.cartCall(ctx)
	if err != nil {
		return nil, err
	}
	defer cancel()
	r, err := h.cart.SetNote(ctx, &cartv1.SetNoteRequest{Owner: o, Currency: "XOF", Note: req.Note})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

func mergeIn(ls []api.CartMergeLine) []*cartv1.MergeLine {
	out := make([]*cartv1.MergeLine, 0, len(ls))
	for _, l := range ls {
		out = append(out, &cartv1.MergeLine{ProductId: l.ProductId.String(), Quantity: int32(min(l.Quantity, 9999))})
	}
	return out
}

func (h *handler) MergeGuestCart(ctx context.Context, req *api.CartMergeRequest, _ api.MergeGuestCartParams) (api.MergeGuestCartRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.cart.MergeCart(ctx, &cartv1.MergeCartRequest{UserId: uid, GuestToken: guestTokenFrom(ctx), Items: mergeIn(req.Items), Saved: mergeIn(req.Saved),
		PromoCode: strOrNil(req.PromoCode), ZoneCode: strOrNil(req.ZoneCode), Note: strOrNil(req.Note), Currency: "XOF"})
	if err != nil {
		return nil, err
	}
	return cartOut(r.GetCart()), nil
}

// ── commandes (client) ────────────────────────────────────────────────────────

func reasonOut(r *orderv1.CancellationReason) (api.CancellationReason, bool) {
	if r == nil || *r == orderv1.CancellationReason_CANCELLATION_REASON_UNSPECIFIED {
		return "", false
	}
	name := strings.ToLower(strings.TrimPrefix(r.String(), "CANCELLATION_REASON_"))
	return api.CancellationReason(name), true
}

func statusName(s orderv1.OrderStatus) string {
	return strings.ToLower(strings.TrimPrefix(s.String(), "ORDER_STATUS_"))
}

func payStatusName(s orderv1.PaymentStatus) string {
	return strings.ToLower(strings.TrimPrefix(s.String(), "PAYMENT_STATUS_"))
}

func orderLinesOut(ls []*orderv1.OrderLine) []api.OrderLine {
	out := []api.OrderLine{}
	for _, l := range ls {
		ol := api.OrderLine{ProductId: uuidOf(l.GetProductId()), Sku: l.GetSku(), Name: l.GetName(), Quantity: int64(l.GetQuantity()),
			ListUnitPrice: moneyOut(l.GetListUnitPrice()), UnitPrice: moneyOut(l.GetUnitPrice()), TaxRateBp: l.GetTaxRateBp(), LineTotal: moneyOut(l.GetLineTotal()),
			Fulfillment: api.FulfillmentInfo{Mode: api.FulfillmentInfoMode(l.GetFulfillmentMode()), LeadTimeDays: oNilI32(l.LeadTimeDays)}}
		ol.Discount.SetToNull()
		out = append(out, ol)
	}
	return out
}

func historyOut(hs []*orderv1.StatusChange) []api.StatusChange {
	out := []api.StatusChange{}
	for _, x := range hs {
		if x.GetKind() == "note" {
			continue // notes internes de l'équipe : jamais montrées au client
		}
		sc := api.StatusChange{Kind: api.StatusChangeKind(x.GetKind()), From: oNilStr(x.From), To: x.GetTo(), At: x.GetAt().AsTime(), Actor: x.GetActor(),
			Note: api.NilString{Null: true}, Reason: api.NilCancellationReason{Null: true}}
		if r, ok := reasonOut(x.Reason); ok {
			sc.Reason = api.NewNilCancellationReason(r)
		}
		out = append(out, sc)
	}
	return out
}

func orderOut(o *orderv1.Order) *api.Order {
	out := &api.Order{ID: uuidOf(o.GetId()), Number: o.GetNumber(), Status: api.OrderStatus(statusName(o.GetStatus())),
		PaymentStatus: api.OrderPaymentStatus(payStatusName(o.GetPaymentStatus())), RefundPending: o.GetRefundPending(), Currency: o.GetCurrency(),
		Lines: orderLinesOut(o.GetLines()), Totals: totalsOut(o.GetTotals()), PromoCode: optNilStr(o.PromoCode),
		PaymentMethod:    api.PaymentMethodRef{Code: o.GetPaymentMethod().GetCode(), Kind: api.PaymentMethodRefKind(o.GetPaymentMethod().GetKind())},
		PaymentExpiresAt: optNilTime(o.PaymentExpiresAt), TotalPaid: api.NewOptMoney(moneyOut(o.GetTotalPaid())),
		TotalRefunded: api.NewOptMoney(moneyOut(o.GetTotalRefunded())), Refunds: []api.Refund{}, BillingAddress: addressOut(o.GetBillingAddress()),
		ShippingAddress: addressOut(o.GetShippingAddress()), CustomerReference: optNilStr(o.CustomerReference), Note: optNilStr(o.Note),
		PlacedAt: o.GetPlacedAt().AsTime(), PaidAt: optNilTime(o.PaidAt), CancelledAt: optNilTime(o.CancelledAt), History: historyOut(o.GetHistory())}
	out.DueAt.SetToNull()
	out.Fx.SetToNull()
	out.QuoteId.SetToNull()
	out.Invoice.SetToNull()
	if r, ok := reasonOut(o.CancellationReason); ok {
		out.CancellationReason = api.NewOptNilCancellationReason(r)
	} else {
		out.CancellationReason.SetToNull()
	}
	return out
}

func (h *handler) CreateOrder(ctx context.Context, req *api.CreateOrderRequest, p api.CreateOrderParams) (api.CreateOrderRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	// Destinataire des e-mails de la commande : l'adresse du COMPTE (jamais une adresse saisie).
	u, err := h.id.GetUser(ctx, &identityv1.GetUserRequest{Id: uid})
	if err != nil {
		return nil, err
	}
	if !u.GetUser().GetEmailVerified() {
		return nil, apperr.PermissionDenied("EMAIL_NOT_VERIFIED", "confirmez votre adresse e-mail pour commander")
	}
	var name *string
	if n := strings.TrimSpace(u.GetUser().GetFirstName() + " " + u.GetUser().GetLastName()); n != "" {
		name = &n
	}
	r, err := h.ord.CreateOrder(ctx, &orderv1.CreateOrderRequest{UserId: uid, BillingAddress: addressIn(req.BillingAddress), ShippingAddress: addressIn(req.ShippingAddress),
		PaymentMethodCode: req.PaymentMethodCode, CustomerReference: strOrNil(req.CustomerReference), Note: strOrNil(req.Note), AcceptTerms: req.AcceptTerms,
		IdempotencyKey: p.IdempotencyKey, CustomerEmail: u.GetUser().GetEmail(), CustomerName: name, Locale: infoFrom(ctx).Locale})
	if err != nil {
		return nil, err
	}
	return orderOut(r.GetOrder()), nil
}

func (h *handler) GetMyOrder(ctx context.Context, p api.GetMyOrderParams) (api.GetMyOrderRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.ord.GetOrder(ctx, &orderv1.GetOrderRequest{Id: p.ID.String(), UserId: &uid})
	if err != nil {
		return nil, err
	}
	return orderOut(r.GetOrder()), nil
}

func pageReq(page, size api.OptInt, sort api.OptString) *commonv1.PageRequest {
	return &commonv1.PageRequest{Page: int32(page.Or(1)), PageSize: int32(min(size.Or(20), 100)), Sort: sort.Or("")}
}

func pageInfo(p *commonv1.PageResponse) api.PageInfo {
	return api.PageInfo{Page: max(p.GetPage(), 1), PageSize: max(p.GetPageSize(), 1), Total: p.GetTotal(), TotalPages: p.GetTotalPages()}
}

func orderStatusIn(s api.OptOrderStatus) *orderv1.OrderStatus {
	if !s.Set {
		return nil
	}
	v := orderv1.OrderStatus(orderv1.OrderStatus_value["ORDER_STATUS_"+strings.ToUpper(string(s.Value))])
	return &v
}

func payStatusIn(s api.OptOrderPaymentStatus) *orderv1.PaymentStatus {
	if !s.Set {
		return nil
	}
	v := orderv1.PaymentStatus(orderv1.PaymentStatus_value["PAYMENT_STATUS_"+strings.ToUpper(string(s.Value))])
	return &v
}

func (h *handler) ListMyOrders(ctx context.Context, p api.ListMyOrdersParams) (api.ListMyOrdersRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.ord.ListOrders(ctx, &orderv1.ListOrdersRequest{UserId: uid, Page: pageReq(p.Page, p.PageSize, p.Sort), Status: orderStatusIn(p.Status),
		PaymentStatus: payStatusIn(p.PaymentStatus)})
	if err != nil {
		return nil, err
	}
	out := &api.OrderSummaryPage{Items: []api.OrderSummary{}, Page: pageInfo(r.GetPage())}
	for _, o := range r.GetItems() {
		out.Items = append(out.Items, api.OrderSummary{ID: uuidOf(o.GetId()), Number: o.GetNumber(), Status: api.OrderStatus(statusName(o.GetStatus())),
			PaymentStatus: api.OrderPaymentStatus(payStatusName(o.GetPaymentStatus())), RefundPending: o.GetRefundPending(),
			Total: moneyOut(o.GetTotals().GetTotalInclTax()), PlacedAt: o.GetPlacedAt().AsTime(), ItemCount: o.GetItemCount()})
	}
	return out, nil
}

func (h *handler) CancelMyOrder(ctx context.Context, p api.CancelMyOrderParams) (api.CancelMyOrderRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.ord.CancelOrder(ctx, &orderv1.CancelOrderRequest{Id: p.ID.String(), UserId: uid})
	if err != nil {
		return nil, err
	}
	return orderOut(r.GetOrder()), nil
}

// ── paiement (client) ─────────────────────────────────────────────────────────

func kindName(k paymentv1.PaymentKind) string {
	return strings.ToLower(strings.TrimPrefix(k.String(), "PAYMENT_KIND_"))
}

func intentStatusName(s paymentv1.IntentStatus) string {
	return strings.ToLower(strings.TrimPrefix(s.String(), "INTENT_STATUS_"))
}

func intentOut(p *paymentv1.PaymentIntent) *api.PaymentIntent {
	act := p.GetAction()
	out := &api.PaymentIntent{ID: uuidOf(p.GetId()), OrderId: uuidOf(p.GetOrderId()), MethodCode: p.GetMethodCode(), Kind: api.PaymentIntentKind(kindName(p.GetKind())),
		Status: api.PaymentIntentStatus(intentStatusName(p.GetStatus())), Amount: moneyOut(p.GetAmount()), CreatedAt: p.GetCreatedAt().AsTime(),
		Action: api.PaymentAction{Type: api.PaymentActionType(strings.ToLower(strings.TrimPrefix(act.GetType().String(), "ACTION_TYPE_")))}}
	if out.Action.Type == "unspecified" {
		out.Action.Type = api.PaymentActionTypeNone
	}
	out.Action.URL.SetToNull()
	if act.Url != nil {
		if u, err := url.Parse(act.GetUrl()); err == nil {
			out.Action.URL = api.NewOptNilURI(*u)
		}
	}
	out.Action.Instructions = optNilStr(act.Instructions)
	if p.ExpiresAt != nil {
		out.ExpiresAt = api.NewNilDateTime(p.GetExpiresAt().AsTime())
	} else {
		out.ExpiresAt.SetToNull()
	}
	return out
}

func (h *handler) ListPaymentMethods(ctx context.Context, p api.ListPaymentMethodsParams) ([]api.PaymentMethod, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	country := strings.ToUpper(string(p.Country.Or("CI")))
	req := &paymentv1.ListPaymentMethodsRequest{Country: country, CustomerKind: "individual"}
	// Commande précisée (client connecté) : montant et zone réels, pour ne proposer que ce qui s'applique.
	if p.OrderId.Set && h.ord != nil {
		if c := claimsFrom(ctx); c != nil && c.Subject != "" {
			octx, cancel := h.rpc(ctx)
			r, err := h.ord.GetOrder(octx, &orderv1.GetOrderRequest{Id: p.OrderId.Value.String(), UserId: &c.Subject})
			cancel()
			if err != nil {
				return nil, err
			}
			o := r.GetOrder()
			rest := amountOf(o.GetTotals().GetTotalInclTax()) - amountOf(o.GetTotalPaid())
			req.Amount = &commonv1.Money{Amount: strconv.FormatInt(rest, 10), Currency: "XOF"}
			z := o.GetZoneCode()
			req.ZoneCode = &z
		}
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.pay.ListPaymentMethods(ctx, req)
	if err != nil {
		return nil, err
	}
	out := []api.PaymentMethod{}
	for _, m := range r.GetItems() {
		pm := api.PaymentMethod{Code: m.GetCode(), Kind: api.PaymentMethodKind(kindName(m.GetKind())), DisplayName: m.GetDisplayName(),
			Countries: []api.CountryCode{}, RequiresPayerPhone: m.GetRequiresPayerPhone(), MinAmount: nilMoney(m.MinAmount), MaxAmount: nilMoney(m.MaxAmount)}
		pm.LogoUrl.SetToNull()
		for _, c := range m.GetCountries() {
			pm.Countries = append(pm.Countries, api.CountryCode(c))
		}
		out = append(out, pm)
	}
	return out, nil
}

// returnURL : retour du client après Mobile Money. Seule une adresse du SITE est acceptée (pas de redirection ouverte).
func (h *handler) returnURL(u url.URL) string {
	site, err := url.Parse(h.srv.cfg.SiteURL)
	if err == nil && site.Host != "" && u.Scheme == site.Scheme && u.Host == site.Host {
		return u.String()
	}
	return strings.TrimRight(h.srv.cfg.SiteURL, "/") + "/paiement/retour"
}

func (h *handler) CreatePayment(ctx context.Context, req *api.CreatePaymentRequest, p api.CreatePaymentParams) (api.CreatePaymentRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	if err := h.payments(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.ord.GetOrder(ctx, &orderv1.GetOrderRequest{Id: req.OrderId.String(), UserId: &uid})
	if err != nil {
		return nil, err
	}
	o := r.GetOrder()
	switch o.GetStatus() {
	case orderv1.OrderStatus_ORDER_STATUS_CANCELLED:
		return nil, apperr.New(codes.FailedPrecondition, "ORDER_CANCELLED", "cette commande est annulée")
	}
	if o.GetPaymentStatus() == orderv1.PaymentStatus_PAYMENT_STATUS_PAID {
		return nil, apperr.New(codes.Aborted, "ALREADY_PAID", "cette commande est déjà payée")
	}
	if req.MethodCode != o.GetPaymentMethod().GetCode() {
		return nil, apperr.Validation("moyen de paiement différent de celui de la commande",
			apperr.Field{Pointer: "/methodCode", Code: "PAYMENT_METHOD_MISMATCH", Message: "le moyen de paiement est fixé à la commande"})
	}
	rest := amountOf(o.GetTotals().GetTotalInclTax()) - amountOf(o.GetTotalPaid())
	in := &paymentv1.CreatePaymentRequest{OrderId: o.GetId(), Amount: &commonv1.Money{Amount: strconv.FormatInt(rest, 10), Currency: o.GetCurrency()},
		MethodCode: req.MethodCode, ReturnUrl: h.returnURL(req.ReturnUrl), IdempotencyKey: p.IdempotencyKey, UserId: uid, OrderNumber: o.GetNumber(),
		CustomerEmail: o.GetCustomerEmail(), CustomerName: o.CustomerName, Locale: infoFrom(ctx).Locale, ExpiresAt: o.PaymentExpiresAt}
	if req.PayerPhone.Set && !req.PayerPhone.Null {
		ph := string(req.PayerPhone.Value)
		in.PayerPhoneE164 = &ph
	}
	pr, err := h.pay.CreatePayment(ctx, in)
	if err != nil {
		return nil, err
	}
	return intentOut(pr.GetIntent()), nil
}

func (h *handler) GetPayment(ctx context.Context, p api.GetPaymentParams) (api.GetPaymentRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	uid, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	r, err := h.pay.GetPayment(ctx, &paymentv1.GetPaymentRequest{Id: p.ID.String(), UserId: &uid})
	if err != nil {
		return nil, err
	}
	return intentOut(r.GetIntent()), nil
}

// ── administration : commandes ────────────────────────────────────────────────

func (h *handler) staffCall(ctx context.Context) (context.Context, context.CancelFunc) {
	return h.rpcAs(ctx, "staff")
}

func dayStart(d api.OptDate) *timestamppb.Timestamp {
	if !d.Set {
		return nil
	}
	return timestamppb.New(time.Date(d.Value.Year(), d.Value.Month(), d.Value.Day(), 0, 0, 0, 0, time.UTC))
}

func dayEnd(d api.OptDate) *timestamppb.Timestamp {
	if !d.Set {
		return nil
	}
	return timestamppb.New(time.Date(d.Value.Year(), d.Value.Month(), d.Value.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, 1))
}

func (h *handler) AdminOrdersList(ctx context.Context, p api.AdminOrdersListParams) (api.AdminOrdersListRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	req := &orderv1.ListOrdersAdminRequest{Page: pageReq(p.Page, p.PageSize, p.Sort), Query: p.Q.Or(""), Status: orderStatusIn(p.Status),
		PaymentStatus: payStatusIn(p.PaymentStatus), From: dayStart(p.From), To: dayEnd(p.To)}
	if p.RefundPending.Set {
		req.RefundPending = &p.RefundPending.Value
	}
	if p.PaymentKind.Set {
		k := string(p.PaymentKind.Value)
		req.PaymentKind = &k
	}
	if p.Country.Set {
		c := string(p.Country.Value)
		req.Country = &c
	}
	r, err := h.ord.ListOrdersAdmin(ctx, req)
	if err != nil {
		return nil, err
	}
	out := &api.OrderListItemPage{Items: []api.OrderListItem{}, Page: pageInfo(r.GetPage())}
	for _, o := range r.GetItems() {
		out.Items = append(out.Items, api.OrderListItem{ID: uuidOf(o.GetId()), Number: o.GetNumber(), Status: api.OrderStatus(statusName(o.GetStatus())),
			PaymentStatus: api.OrderPaymentStatus(payStatusName(o.GetPaymentStatus())), RefundPending: o.GetRefundPending(),
			PaymentKind: api.OrderListItemPaymentKind(o.GetPaymentKind()), CustomerEmail: o.GetCustomerEmail(), CompanyName: oNilStr(o.CompanyName),
			Total: moneyOut(o.GetTotal()), Country: api.CountryCode(o.GetCountry()), PlacedAt: o.GetPlacedAt().AsTime()})
	}
	return out, nil
}

func adminPaymentOut(p *paymentv1.PaymentIntent) api.PaymentAdmin {
	prov := p.GetProvider()
	if prov == "" {
		prov = kindName(p.GetKind())
	}
	return api.PaymentAdmin{ID: uuidOf(p.GetId()), OrderId: uuidOf(p.GetOrderId()), Provider: prov, MethodCode: p.GetMethodCode(),
		Kind: api.PaymentAdminKind(kindName(p.GetKind())), Status: api.PaymentAdminStatus(intentStatusName(p.GetStatus())), Amount: moneyOut(p.GetAmount()),
		ProviderReference: oNilStr(p.ProviderReference), CreatedAt: p.GetCreatedAt().AsTime(), FailureReason: oNilStr(p.FailureReason)}
}

// orderAdmin : la commande vue par l'équipe (notes internes et paiements compris).
func (h *handler) orderAdmin(ctx context.Context, o *orderv1.Order) *api.OrderAdmin {
	base := orderOut(o)
	out := &api.OrderAdmin{ID: base.ID, Number: base.Number, Status: base.Status, PaymentStatus: base.PaymentStatus, RefundPending: base.RefundPending,
		Currency: base.Currency, Lines: base.Lines, Totals: base.Totals, PromoCode: base.PromoCode, PaymentMethod: base.PaymentMethod,
		PaymentExpiresAt: base.PaymentExpiresAt, DueAt: base.DueAt, TotalPaid: base.TotalPaid, TotalRefunded: base.TotalRefunded, Refunds: base.Refunds,
		CancellationReason: base.CancellationReason, BillingAddress: base.BillingAddress, ShippingAddress: base.ShippingAddress,
		CustomerReference: base.CustomerReference, Note: base.Note, Fx: base.Fx, QuoteId: base.QuoteId, PlacedAt: base.PlacedAt, PaidAt: base.PaidAt,
		CancelledAt: base.CancelledAt, History: []api.StatusChange{}, CustomerEmail: api.NewOptString(o.GetCustomerEmail()),
		Payments: []api.PaymentIntent{}, Notes: []api.OrderAdminNotesItem{}}
	out.Invoice.SetToNull()
	out.CompanyId.SetToNull()
	if o.UserId != nil {
		out.CustomerId = api.NewOptNilUUID(uuidOf(o.GetUserId()))
	} else {
		out.CustomerId.SetToNull()
	}
	for _, x := range o.GetHistory() {
		if x.GetKind() == "note" {
			out.Notes = append(out.Notes, api.OrderAdminNotesItem{At: x.GetAt().AsTime(), StaffId: strings.TrimPrefix(x.GetActor(), "staff:"), Text: x.GetNote()})
			continue
		}
		sc := api.StatusChange{Kind: api.StatusChangeKind(x.GetKind()), From: oNilStr(x.From), To: x.GetTo(), At: x.GetAt().AsTime(), Actor: x.GetActor(),
			Note: oNilStr(x.Note), Reason: api.NilCancellationReason{Null: true}}
		if r, ok := reasonOut(x.Reason); ok {
			sc.Reason = api.NewNilCancellationReason(r)
		}
		out.History = append(out.History, sc)
	}
	if h.pay != nil {
		if r, err := h.pay.ListPayments(ctx, &paymentv1.ListPaymentsRequest{Page: &commonv1.PageRequest{Page: 1, PageSize: 100}, Query: o.GetNumber()}); err == nil {
			for _, p := range r.GetItems() {
				if p.GetOrderId() == o.GetId() {
					out.Payments = append(out.Payments, *intentOut(p))
				}
			}
		}
	}
	return out
}

func (h *handler) AdminOrdersGet(ctx context.Context, p api.AdminOrdersGetParams) (api.AdminOrdersGetRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	r, err := h.ord.GetOrder(ctx, &orderv1.GetOrderRequest{Id: p.ID.String()})
	if err != nil {
		return nil, err
	}
	return h.orderAdmin(ctx, r.GetOrder()), nil
}

func (h *handler) AdminOrdersTransition(ctx context.Context, req *api.OrderTransitionInput, p api.AdminOrdersTransitionParams) (api.AdminOrdersTransitionRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	in := &orderv1.TransitionOrderRequest{Id: p.ID.String(), To: *orderStatusIn(api.NewOptOrderStatus(req.To)), Note: strOrNil(req.Note)}
	if req.Reason.Set && !req.Reason.Null {
		v := orderv1.CancellationReason(orderv1.CancellationReason_value["CANCELLATION_REASON_"+strings.ToUpper(string(req.Reason.Value))])
		in.Reason = &v
	}
	r, err := h.ord.TransitionOrder(ctx, in)
	if err != nil {
		return nil, err
	}
	return h.orderAdmin(ctx, r.GetOrder()), nil
}

func (h *handler) AdminOrdersAddNote(ctx context.Context, req *api.AdminOrdersAddNoteRequest, p api.AdminOrdersAddNoteParams) (api.AdminOrdersAddNoteRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	if _, err := h.ord.AddOrderNote(ctx, &orderv1.AddOrderNoteRequest{OrderId: p.ID.String(), Text: req.Text}); err != nil {
		return nil, err
	}
	return &api.AdminOrdersAddNoteNoContent{}, nil
}

func orderSettingsOut(s *orderv1.OrderSettings) *api.OrderSettings {
	out := &api.OrderSettings{Retention: api.OrderSettingsRetention{OrdersDays: oNilI32(s.OrdersDays), InvoicesDays: oNilI32(s.InvoicesDays)},
		CustomerCancellableStatuses: []api.OrderStatus{}, AutoCancelExpiredPrepayments: s.GetAutoCancelExpiredPrepayments()}
	for _, st := range s.GetCustomerCancellableStatuses() {
		out.CustomerCancellableStatuses = append(out.CustomerCancellableStatuses, api.OrderStatus(statusName(st)))
	}
	if s.InvoiceIssuanceMoment != nil {
		out.InvoiceIssuanceMoment = api.NewNilOrderSettingsInvoiceIssuanceMoment(api.OrderSettingsInvoiceIssuanceMoment(s.GetInvoiceIssuanceMoment()))
	} else {
		out.InvoiceIssuanceMoment.SetToNull()
	}
	return out
}

func i32ptr(v api.NilInt32) *int32 {
	if v.Null {
		return nil
	}
	x := v.Value
	return &x
}

func (h *handler) AdminOrderSettingsGet(ctx context.Context) (api.AdminOrderSettingsGetRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	r, err := h.ord.GetSettings(ctx, &orderv1.GetSettingsRequest{})
	if err != nil {
		return nil, err
	}
	return orderSettingsOut(r.GetSettings()), nil
}

func (h *handler) AdminOrderSettingsPut(ctx context.Context, req *api.OrderSettings) (api.AdminOrderSettingsPutRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	in := &orderv1.OrderSettings{OrdersDays: i32ptr(req.Retention.OrdersDays), InvoicesDays: i32ptr(req.Retention.InvoicesDays),
		AutoCancelExpiredPrepayments: req.AutoCancelExpiredPrepayments}
	for _, st := range req.CustomerCancellableStatuses {
		in.CustomerCancellableStatuses = append(in.CustomerCancellableStatuses, *orderStatusIn(api.NewOptOrderStatus(st)))
	}
	if !req.InvoiceIssuanceMoment.Null && req.InvoiceIssuanceMoment.Value != "" {
		m := string(req.InvoiceIssuanceMoment.Value)
		in.InvoiceIssuanceMoment = &m
	}
	r, err := h.ord.PutSettings(ctx, &orderv1.PutSettingsRequest{Settings: in})
	if err != nil {
		return nil, err
	}
	return orderSettingsOut(r.GetSettings()), nil
}

// ── administration : paiements ────────────────────────────────────────────────

func (h *handler) AdminPaymentsList(ctx context.Context, p api.AdminPaymentsListParams) (api.AdminPaymentsListRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	req := &paymentv1.ListPaymentsRequest{Page: pageReq(p.Page, p.PageSize, api.OptString{}), Query: p.Q.Or(""), From: dayStart(p.From), To: dayEnd(p.To)}
	if p.Status.Set {
		v := paymentv1.IntentStatus(paymentv1.IntentStatus_value["INTENT_STATUS_"+strings.ToUpper(string(p.Status.Value))])
		req.Status = &v
	}
	r, err := h.pay.ListPayments(ctx, req)
	if err != nil {
		return nil, err
	}
	out := &api.PaymentAdminPage{Items: []api.PaymentAdmin{}, Page: pageInfo(r.GetPage())}
	for _, x := range r.GetItems() {
		out.Items = append(out.Items, adminPaymentOut(x))
	}
	return out, nil
}

func (h *handler) AdminPaymentsGet(ctx context.Context, p api.AdminPaymentsGetParams) (api.AdminPaymentsGetRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	r, err := h.pay.GetPayment(ctx, &paymentv1.GetPaymentRequest{Id: p.ID.String()})
	if err != nil {
		return nil, err
	}
	out := adminPaymentOut(r.GetIntent())
	return &out, nil
}

func (h *handler) AdminPaymentsMarkPaid(ctx context.Context, req *api.ManualPaymentInput, p api.AdminPaymentsMarkPaidParams) (api.AdminPaymentsMarkPaidRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	in := &paymentv1.MarkPaymentPaidRequest{PaymentId: p.ID.String(), ReceivedAmount: &commonv1.Money{Amount: req.ReceivedAmount.Amount, Currency: req.ReceivedAmount.Currency},
		ReceivedAt: timestamppb.New(req.ReceivedAt), BankReference: strOrNil(req.BankReference), Note: strOrNil(req.Note), IdempotencyKey: p.IdempotencyKey}
	r, err := h.pay.MarkPaymentPaid(ctx, in)
	if err != nil {
		return nil, err
	}
	out := adminPaymentOut(r.GetIntent())
	return &out, nil
}

func paymentSettingsOut(s *paymentv1.PaymentSettings) *api.PaymentSettings {
	out := &api.PaymentSettings{EnabledMethodKinds: []api.PaymentSettingsEnabledMethodKindsItem{},
		Windows: api.PaymentSettingsWindows{MobileMoneyMinutes: oNilI32(s.GetWindows().MobileMoneyMinutes), CardMinutes: api.NilInt32{Null: true},
			BankTransferBusinessDays: oNilI32(s.GetWindows().BankTransferBusinessDays)},
		CashOnDelivery: api.PaymentSettingsCashOnDelivery{MaxAmount: nilMoney(s.GetCashOnDelivery().MaxAmount), EligibleZoneCodes: []string{}}}
	out.CashOnDelivery.EligibleZoneCodes = append(out.CashOnDelivery.EligibleZoneCodes, s.GetCashOnDelivery().GetEligibleZoneCodes()...)
	for _, k := range s.GetEnabledMethodKinds() {
		out.EnabledMethodKinds = append(out.EnabledMethodKinds, api.PaymentSettingsEnabledMethodKindsItem(kindName(k)))
	}
	return out
}

func (h *handler) AdminPaymentSettingsGet(ctx context.Context) (api.AdminPaymentSettingsGetRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	r, err := h.pay.GetSettings(ctx, &paymentv1.GetSettingsRequest{})
	if err != nil {
		return nil, err
	}
	return paymentSettingsOut(r.GetSettings()), nil
}

func (h *handler) AdminPaymentSettingsPut(ctx context.Context, req *api.PaymentSettings) (api.AdminPaymentSettingsPutRes, error) {
	if err := h.payments(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	in := &paymentv1.PaymentSettings{Windows: &paymentv1.PaymentWindows{MobileMoneyMinutes: i32ptr(req.Windows.MobileMoneyMinutes),
		BankTransferBusinessDays: i32ptr(req.Windows.BankTransferBusinessDays)},
		CashOnDelivery: &paymentv1.CashOnDeliverySettings{EligibleZoneCodes: req.CashOnDelivery.EligibleZoneCodes}}
	if !req.CashOnDelivery.MaxAmount.Null {
		m := req.CashOnDelivery.MaxAmount.Value
		in.CashOnDelivery.MaxAmount = &commonv1.Money{Amount: m.Amount, Currency: m.Currency}
	}
	for _, k := range req.EnabledMethodKinds {
		if k == api.PaymentSettingsEnabledMethodKindsItemCard || k == api.PaymentSettingsEnabledMethodKindsItemDeferredInvoice {
			return nil, apperr.Validation("moyen non disponible en phase 1",
				apperr.Field{Pointer: "/enabledMethodKinds", Code: "NOT_AVAILABLE", Message: "carte et paiement différé ne sont pas encore proposés"})
		}
		in.EnabledMethodKinds = append(in.EnabledMethodKinds, paymentv1.PaymentKind(paymentv1.PaymentKind_value["PAYMENT_KIND_"+strings.ToUpper(string(k))]))
	}
	r, err := h.pay.PutSettings(ctx, &paymentv1.PutSettingsRequest{Settings: in})
	if err != nil {
		return nil, err
	}
	return paymentSettingsOut(r.GetSettings()), nil
}

// ── administration : stock ────────────────────────────────────────────────────

func policyOut(p *fulfillmentv1.ReservationPolicy) api.ReservationPolicy {
	out := api.ReservationPolicy{Mode: api.ReservationPolicyMode(strings.ToLower(strings.TrimPrefix(p.GetMode().String(), "RESERVATION_MODE_")))}
	if p.Minutes != nil {
		out.Minutes = api.NewOptNilInt32(p.GetMinutes())
	} else {
		out.Minutes.SetToNull()
	}
	return out
}

func policyIn(p api.ReservationPolicy) *fulfillmentv1.ReservationPolicy {
	out := &fulfillmentv1.ReservationPolicy{Mode: fulfillmentv1.ReservationMode(fulfillmentv1.ReservationMode_value["RESERVATION_MODE_"+strings.ToUpper(string(p.Mode))])}
	if p.Minutes.Set && !p.Minutes.Null {
		m := p.Minutes.Value
		out.Minutes = &m
	}
	return out
}

func fulfillmentSettingsOut(s *fulfillmentv1.FulfillmentSettings) *api.FulfillmentSettings {
	return &api.FulfillmentSettings{Reservation: api.FulfillmentSettingsReservation{MobileMoney: policyOut(s.GetMobileMoney()), Card: policyOut(s.GetCard()),
		BankTransfer: policyOut(s.GetBankTransfer()), CashOnDelivery: policyOut(s.GetCashOnDelivery()), DeferredInvoice: policyOut(s.GetDeferredInvoice())},
		LowStockThreshold: oNilI32(s.LowStockThreshold)}
}

func (h *handler) AdminFulfillmentSettingsGet(ctx context.Context) (api.AdminFulfillmentSettingsGetRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	r, err := h.ful.GetSettings(ctx, &fulfillmentv1.GetSettingsRequest{})
	if err != nil {
		return nil, err
	}
	return fulfillmentSettingsOut(r.GetSettings()), nil
}

func (h *handler) AdminFulfillmentSettingsPut(ctx context.Context, req *api.FulfillmentSettings) (api.AdminFulfillmentSettingsPutRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	rs := req.Reservation
	in := &fulfillmentv1.FulfillmentSettings{MobileMoney: policyIn(rs.MobileMoney), Card: policyIn(rs.Card), BankTransfer: policyIn(rs.BankTransfer),
		CashOnDelivery: policyIn(rs.CashOnDelivery), DeferredInvoice: policyIn(rs.DeferredInvoice), LowStockThreshold: i32ptr(req.LowStockThreshold)}
	r, err := h.ful.PutSettings(ctx, &fulfillmentv1.PutSettingsRequest{Settings: in})
	if err != nil {
		return nil, err
	}
	return fulfillmentSettingsOut(r.GetSettings()), nil
}

func stockLevelOut(l *fulfillmentv1.StockLevel) api.StockLevel {
	return api.StockLevel{ProductId: uuidOf(l.GetProductId()), Sku: l.GetSku(), WarehouseId: uuidOf(l.GetWarehouseId()), OnHand: l.GetOnHand(),
		Reserved: l.GetReserved(), Available: l.GetAvailable(), UpdatedAt: l.GetUpdatedAt().AsTime()}
}

func movementOut(m *fulfillmentv1.StockMovement) *api.StockMovement {
	return &api.StockMovement{ID: uuidOf(m.GetId()), ProductId: uuidOf(m.GetProductId()), WarehouseId: uuidOf(m.GetWarehouseId()), Delta: m.GetDelta(),
		Reason: m.GetReason(), Reference: oNilStr(m.Reference), Actor: m.GetActor(), At: m.GetAt().AsTime()}
}

func (h *handler) AdminStockList(ctx context.Context, p api.AdminStockListParams) (api.AdminStockListRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	req := &fulfillmentv1.ListStockRequest{Page: pageReq(p.Page, p.PageSize, api.OptString{}), Query: p.Q.Or(""), OutOfStockOnly: p.OutOfStockOnly.Or(false),
		LowStockOnly: p.LowStockOnly.Or(false)}
	if p.ProductId.Set {
		id := p.ProductId.Value.String()
		req.ProductId = &id
	}
	r, err := h.ful.ListStock(ctx, req)
	if err != nil {
		return nil, err
	}
	out := &api.StockLevelPage{Items: []api.StockLevel{}, Page: pageInfo(r.GetPage())}
	for _, l := range r.GetItems() {
		out.Items = append(out.Items, stockLevelOut(l))
	}
	return out, nil
}

func (h *handler) AdminStockAdjust(ctx context.Context, req *api.StockAdjustmentInput) (api.AdminStockAdjustRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	wh := ""
	if req.WarehouseId != uuid.Nil {
		wh = req.WarehouseId.String()
	}
	r, err := h.ful.AdjustStock(ctx, &fulfillmentv1.AdjustStockRequest{ProductId: req.ProductId.String(), WarehouseId: wh, Delta: req.Delta,
		Reason: string(req.Reason), Reference: strOrNil(req.Reference), Note: strOrNil(req.Note)})
	if err != nil {
		return nil, err
	}
	return movementOut(r.GetMovement()), nil
}

func (h *handler) AdminStockMovements(ctx context.Context, p api.AdminStockMovementsParams) (api.AdminStockMovementsRes, error) {
	if err := h.orders(); err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCall(ctx)
	defer cancel()
	req := &fulfillmentv1.ListStockMovementsRequest{Cursor: &commonv1.CursorRequest{Cursor: p.Cursor.Or(""), Limit: int32(p.Limit.Or(50))},
		From: dayStart(p.From), To: dayEnd(p.To)}
	if p.ProductId.Set {
		id := p.ProductId.Value.String()
		req.ProductId = &id
	}
	r, err := h.ful.ListStockMovements(ctx, req)
	if err != nil {
		return nil, err
	}
	out := &api.StockMovementCursorPage{Items: []api.StockMovement{}, NextCursor: api.NilString{Null: true}}
	if n := r.GetCursor().GetNextCursor(); n != "" {
		out.NextCursor = api.NewNilString(n)
	}
	for _, m := range r.GetItems() {
		out.Items = append(out.Items, *movementOut(m))
	}
	return out, nil
}
