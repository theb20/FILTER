// Package grpcserver expose le service orders : cart.v1 (panier), order.v1 (commandes) et fulfillment.v1 (stock et
// réglages de réservation ; le reste de fulfillment est hors phase 1 et répond Unimplemented).
package grpcserver

import (
	"context"
	"strconv"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	cartv1 "github.com/theb20/FILTER/backend/pkg/gen/cart/v1"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	fulfillmentv1 "github.com/theb20/FILTER/backend/pkg/gen/fulfillment/v1"
	orderv1 "github.com/theb20/FILTER/backend/pkg/gen/order/v1"
	app "github.com/theb20/FILTER/backend/services/orders/internal/application"
	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

func meta(ctx context.Context, key string) string {
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if v := md.Get(key); len(v) > 0 {
			return v[0]
		}
	}
	return ""
}

func locale(ctx context.Context) string {
	switch l := meta(ctx, "x-locale"); l {
	case "fr", "en", "es":
		return l
	}
	return "fr"
}

func staff(ctx context.Context) app.Actor {
	a := app.Actor{IP: meta(ctx, "x-client-ip"), TraceID: meta(ctx, "x-request-id"), Type: "system"}
	if meta(ctx, "x-actor-type") == "staff" {
		a.ID, a.Type = meta(ctx, "x-actor-id"), "staff"
	}
	return a
}

func money(v int64) *commonv1.Money {
	return &commonv1.Money{Amount: strconv.FormatInt(v, 10), Currency: domain.Currency}
}

func optMoney(v *int64) *commonv1.Money {
	if v == nil {
		return nil
	}
	return money(*v)
}

func ts(t *time.Time) *timestamppb.Timestamp {
	if t == nil {
		return nil
	}
	return timestamppb.New(*t)
}

func totals(t domain.Totals) *commonv1.Totals {
	return &commonv1.Totals{Subtotal: money(t.Subtotal), VolumeDiscountTotal: money(0), PromoDiscount: money(t.PromoDiscount), Shipping: money(t.Shipping),
		FreeShipping: t.FreeShipping, TotalExclTax: money(t.TotalExclTax), TaxRateBp: int32(t.TaxRateBP), Tax: money(t.Tax),
		TotalInclTax: money(t.TotalInclTax), FreeShippingRemaining: optMoney(t.FreeShippingRemaining)}
}

func i32p(v *int) *int32 {
	if v == nil {
		return nil
	}
	x := int32(*v)
	return &x
}

// ── panier ────────────────────────────────────────────────────────────────────

type Cart struct {
	cartv1.UnimplementedCartServiceServer
	Svc *app.Service
}

func owner(o *cartv1.Owner) app.Owner {
	return app.Owner{UserID: o.GetUserId(), GuestToken: o.GetGuestToken()}
}

func cartItem(it app.CartItem) *cartv1.CartItem {
	a := it.Availability
	out := &cartv1.CartItem{ProductId: it.ProductID, Sku: it.SKU, Name: it.Name, ImageUrl: it.ImageURL, ImageAlt: it.ImageAlt, Quantity: int32(it.Quantity),
		ListUnitPrice: money(it.UnitPrice), UnitPrice: money(it.UnitPrice), LineTotal: money(it.LineTotal), AvailabilityStatus: a.Status,
		MaxQuantity: it.MaxQuantity, Orderable: it.Orderable, PriceAtAdd: optMoney(it.PriceAtAdd), PriceChanged: it.PriceChanged,
		AvailabilityQuantity: a.Quantity, ShipsWithinDays: &commonv1.DayRange{Min: int32(a.ShipsMin), Max: int32(a.ShipsMax)}, LeadTimeDays: i32p(a.LeadTimeDays)}
	return out
}

func cartOut(v *app.CartView) *cartv1.Cart {
	c := &cartv1.Cart{Id: v.ID, Currency: domain.Currency, ZoneCode: v.ZoneCode, PromoCode: v.PromoCode, Note: v.Note, Totals: totals(v.Totals),
		UpdatedAt: timestamppb.New(v.Updated), QuoteEligibility: &cartv1.QuoteEligibility{Eligible: v.Quote.Eligible, MinItems: int32(v.Quote.MinItems),
			MinAmount: money(v.Quote.MinAmount), RemainingItems: int32(v.Quote.RemainingItems), RemainingAmount: money(v.Quote.RemainingAmont)}}
	for _, it := range v.Items {
		c.Items = append(c.Items, cartItem(it))
	}
	for _, it := range v.Saved {
		c.Saved = append(c.Saved, cartItem(it))
	}
	for _, a := range v.Alerts {
		c.Alerts = append(c.Alerts, &cartv1.CartAlert{Code: a.Code, ProductId: a.ProductID, Message: a.Message})
	}
	return c
}

func (s *Cart) GetCart(ctx context.Context, r *cartv1.GetCartRequest) (*cartv1.GetCartResponse, error) {
	v, err := s.Svc.GetCart(ctx, owner(r.GetOwner()), locale(ctx))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.GetCartResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) AddItem(ctx context.Context, r *cartv1.AddItemRequest) (*cartv1.AddItemResponse, error) {
	v, err := s.Svc.AddItem(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId(), int(r.GetQuantity()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.AddItemResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) SetQuantity(ctx context.Context, r *cartv1.SetQuantityRequest) (*cartv1.SetQuantityResponse, error) {
	v, err := s.Svc.SetQuantity(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId(), int(r.GetQuantity()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.SetQuantityResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) RemoveItem(ctx context.Context, r *cartv1.RemoveItemRequest) (*cartv1.RemoveItemResponse, error) {
	v, err := s.Svc.RemoveItem(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.RemoveItemResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) SaveForLater(ctx context.Context, r *cartv1.SaveForLaterRequest) (*cartv1.SaveForLaterResponse, error) {
	v, err := s.Svc.SaveForLater(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.SaveForLaterResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) MoveToCart(ctx context.Context, r *cartv1.MoveToCartRequest) (*cartv1.MoveToCartResponse, error) {
	v, err := s.Svc.MoveToCart(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.MoveToCartResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) RemoveSaved(ctx context.Context, r *cartv1.RemoveSavedRequest) (*cartv1.RemoveSavedResponse, error) {
	v, err := s.Svc.RemoveSaved(ctx, owner(r.GetOwner()), locale(ctx), r.GetProductId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.RemoveSavedResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) SetZone(ctx context.Context, r *cartv1.SetZoneRequest) (*cartv1.SetZoneResponse, error) {
	v, err := s.Svc.SetZone(ctx, owner(r.GetOwner()), locale(ctx), r.GetZoneCode())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.SetZoneResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) ApplyPromo(ctx context.Context, r *cartv1.ApplyPromoRequest) (*cartv1.ApplyPromoResponse, error) {
	v, err := s.Svc.ApplyPromo(ctx, owner(r.GetOwner()), locale(ctx), r.GetCode())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.ApplyPromoResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) RemovePromo(ctx context.Context, r *cartv1.RemovePromoRequest) (*cartv1.RemovePromoResponse, error) {
	v, err := s.Svc.RemovePromo(ctx, owner(r.GetOwner()), locale(ctx))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.RemovePromoResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) SetNote(ctx context.Context, r *cartv1.SetNoteRequest) (*cartv1.SetNoteResponse, error) {
	v, err := s.Svc.SetNote(ctx, owner(r.GetOwner()), locale(ctx), r.GetNote())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.SetNoteResponse{Cart: cartOut(v)}, nil
}

func mergeLines(ls []*cartv1.MergeLine) []app.MergeLine {
	out := make([]app.MergeLine, 0, len(ls))
	for _, l := range ls {
		out = append(out, app.MergeLine{ProductID: l.GetProductId(), Quantity: int(l.GetQuantity())})
	}
	return out
}

func (s *Cart) MergeCart(ctx context.Context, r *cartv1.MergeCartRequest) (*cartv1.MergeCartResponse, error) {
	v, err := s.Svc.Merge(ctx, r.GetUserId(), r.GetGuestToken(), locale(ctx), app.MergeInput{Items: mergeLines(r.GetItems()), Saved: mergeLines(r.GetSaved()),
		PromoCode: r.PromoCode, ZoneCode: r.ZoneCode, Note: r.Note})
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.MergeCartResponse{Cart: cartOut(v)}, nil
}

func (s *Cart) GetConversionStats(ctx context.Context, r *cartv1.GetConversionStatsRequest) (*cartv1.GetConversionStatsResponse, error) {
	var from, to *time.Time
	if r.From != nil {
		t := r.GetFrom().AsTime()
		from = &t
	}
	if r.To != nil {
		t := r.GetTo().AsTime()
		to = &t
	}
	a, b, err := s.Svc.ConversionStats(ctx, from, to)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &cartv1.GetConversionStatsResponse{SessionsWithCart: a, CartsConverted: b}, nil
}

// ── commandes ─────────────────────────────────────────────────────────────────

type Order struct {
	orderv1.UnimplementedOrderServiceServer
	Svc *app.Service
}

var statusPB = map[string]orderv1.OrderStatus{
	domain.StatusPlaced: orderv1.OrderStatus_ORDER_STATUS_PLACED, domain.StatusPreparing: orderv1.OrderStatus_ORDER_STATUS_PREPARING,
	domain.StatusShipped: orderv1.OrderStatus_ORDER_STATUS_SHIPPED, domain.StatusDelivered: orderv1.OrderStatus_ORDER_STATUS_DELIVERED,
	domain.StatusCancelled: orderv1.OrderStatus_ORDER_STATUS_CANCELLED,
}

var payPB = map[string]orderv1.PaymentStatus{
	domain.PayPending: orderv1.PaymentStatus_PAYMENT_STATUS_PENDING, domain.PayPaid: orderv1.PaymentStatus_PAYMENT_STATUS_PAID,
	domain.PayPartiallyRefunded: orderv1.PaymentStatus_PAYMENT_STATUS_PARTIALLY_REFUNDED, domain.PayRefunded: orderv1.PaymentStatus_PAYMENT_STATUS_REFUNDED,
	domain.PayFailed: orderv1.PaymentStatus_PAYMENT_STATUS_FAILED, domain.PayVoided: orderv1.PaymentStatus_PAYMENT_STATUS_VOIDED,
}

var reasonPB = map[string]orderv1.CancellationReason{
	"customer_request": orderv1.CancellationReason_CANCELLATION_REASON_CUSTOMER_REQUEST, "payment_expired": orderv1.CancellationReason_CANCELLATION_REASON_PAYMENT_EXPIRED,
	"payment_failed": orderv1.CancellationReason_CANCELLATION_REASON_PAYMENT_FAILED, "delivery_refused": orderv1.CancellationReason_CANCELLATION_REASON_DELIVERY_REFUSED,
	"lost_parcel": orderv1.CancellationReason_CANCELLATION_REASON_LOST_PARCEL, "undeliverable": orderv1.CancellationReason_CANCELLATION_REASON_UNDELIVERABLE,
	"stock_issue": orderv1.CancellationReason_CANCELLATION_REASON_STOCK_ISSUE, "other": orderv1.CancellationReason_CANCELLATION_REASON_OTHER,
}

func keyOf[K comparable](m map[string]K, v K) string {
	for k, x := range m {
		if x == v {
			return k
		}
	}
	return ""
}

func reasonOut(r *string) *orderv1.CancellationReason {
	if r == nil {
		return nil
	}
	v, ok := reasonPB[*r]
	if !ok {
		return nil
	}
	return &v
}

func addrOut(a domain.Address) *commonv1.Address {
	return &commonv1.Address{Line1: a.Line1, Line2: a.Line2, City: a.City, Region: a.Region, PostalCode: a.PostalCode, Country: a.Country,
		ContactName: a.ContactName, PhoneE164: a.Phone}
}

func addrIn(a *commonv1.Address) domain.Address {
	return domain.Address{Line1: a.GetLine1(), Line2: a.Line2, City: a.GetCity(), Region: a.Region, PostalCode: a.PostalCode, Country: a.GetCountry(),
		ContactName: a.ContactName, Phone: a.PhoneE164}
}

func orderOut(o *app.Order) *orderv1.Order {
	out := &orderv1.Order{Id: o.ID, Number: o.Number, Status: statusPB[o.Status], PaymentStatus: payPB[o.PaymentStatus], RefundPending: o.RefundPending,
		Currency: o.Currency, Totals: totals(o.Totals), PromoCode: o.PromoCode, PaymentMethod: &orderv1.PaymentMethodRef{Code: o.PaymentMethodCode, Kind: o.PaymentKind},
		PaymentExpiresAt: ts(o.PaymentExpiresAt), TotalPaid: money(o.TotalPaid), TotalRefunded: money(o.TotalRefunded),
		CancellationReason: reasonOut(o.CancellationReason), BillingAddress: addrOut(o.Billing), ShippingAddress: addrOut(o.Shipping),
		CustomerReference: o.CustomerReference, Note: o.Note, UserId: &o.UserID, CustomerEmail: o.CustomerEmail, PlacedAt: timestamppb.New(o.PlacedAt),
		PaidAt: ts(o.PaidAt), CancelledAt: ts(o.CancelledAt), ItemCount: int32(o.ItemCount), CustomerName: o.CustomerName, ZoneCode: o.ZoneCode}
	for _, l := range o.Lines {
		out.Lines = append(out.Lines, &orderv1.OrderLine{ProductId: l.ProductID, Sku: l.SKU, Name: l.Name, Quantity: int32(l.Quantity),
			ListUnitPrice: money(l.UnitPrice), UnitPrice: money(l.UnitPrice), TaxRateBp: int32(l.TaxRateBP), LineTotal: money(l.LineTotal),
			FulfillmentMode: l.FulfillmentMode, LeadTimeDays: i32p(l.LeadTimeDays)})
	}
	for _, h := range o.History {
		sc := &orderv1.StatusChange{Kind: h.Kind, From: h.From, To: h.To, At: timestamppb.New(h.At), Actor: h.Actor, Note: h.Note, Reason: reasonOut(h.Reason)}
		out.History = append(out.History, sc)
	}
	return out
}

func (s *Order) CreateOrder(ctx context.Context, r *orderv1.CreateOrderRequest) (*orderv1.CreateOrderResponse, error) {
	o, err := s.Svc.CreateOrder(ctx, app.CreateOrderInput{UserID: r.GetUserId(), IdempotencyKey: r.GetIdempotencyKey(), CustomerEmail: r.GetCustomerEmail(),
		CustomerName: r.CustomerName, Locale: r.GetLocale(), Billing: addrIn(r.GetBillingAddress()), Shipping: addrIn(r.GetShippingAddress()),
		PaymentMethodCode: r.GetPaymentMethodCode(), CustomerReference: r.CustomerReference, Note: r.Note, AcceptTerms: r.GetAcceptTerms()})
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.CreateOrderResponse{Order: orderOut(o)}, nil
}

func (s *Order) GetOrder(ctx context.Context, r *orderv1.GetOrderRequest) (*orderv1.GetOrderResponse, error) {
	o, err := s.Svc.GetOrder(ctx, r.GetId(), r.GetUserId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.GetOrderResponse{Order: orderOut(o)}, nil
}

func pageOut[T any](p *app.Page[T]) *commonv1.PageResponse {
	return &commonv1.PageResponse{Page: int32(p.Page), PageSize: int32(p.PageSize), Total: p.Total, TotalPages: int32(p.Pages)}
}

func (s *Order) ListOrders(ctx context.Context, r *orderv1.ListOrdersRequest) (*orderv1.ListOrdersResponse, error) {
	uid := r.GetUserId()
	if uid == "" {
		return nil, apperr.ToGRPC(apperr.Validation("compte requis"))
	}
	f := app.OrderFilter{UserID: &uid}
	if r.Status != nil {
		v := keyOf(statusPB, r.GetStatus())
		f.Status = &v
	}
	if r.PaymentStatus != nil {
		v := keyOf(payPB, r.GetPaymentStatus())
		f.PaymentStatus = &v
	}
	p, err := s.Svc.ListOrders(ctx, f, int(r.GetPage().GetPage()), int(r.GetPage().GetPageSize()), r.GetPage().GetSort())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &orderv1.ListOrdersResponse{Page: pageOut(p)}
	for _, o := range p.Items {
		out.Items = append(out.Items, orderOut(o))
	}
	return out, nil
}

func (s *Order) CancelOrder(ctx context.Context, r *orderv1.CancelOrderRequest) (*orderv1.CancelOrderResponse, error) {
	o, err := s.Svc.CancelOrder(ctx, r.GetId(), r.GetUserId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.CancelOrderResponse{Order: orderOut(o)}, nil
}

func (s *Order) ListOrdersAdmin(ctx context.Context, r *orderv1.ListOrdersAdminRequest) (*orderv1.ListOrdersAdminResponse, error) {
	f := app.OrderFilter{Query: r.GetQuery(), RefundPending: r.RefundPending, PaymentKind: r.PaymentKind, Country: r.Country}
	if r.Status != nil {
		v := keyOf(statusPB, r.GetStatus())
		f.Status = &v
	}
	if r.PaymentStatus != nil {
		v := keyOf(payPB, r.GetPaymentStatus())
		f.PaymentStatus = &v
	}
	if r.From != nil {
		t := r.GetFrom().AsTime()
		f.From = &t
	}
	if r.To != nil {
		t := r.GetTo().AsTime()
		f.To = &t
	}
	p, err := s.Svc.ListOrders(ctx, f, int(r.GetPage().GetPage()), int(r.GetPage().GetPageSize()), r.GetPage().GetSort())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &orderv1.ListOrdersAdminResponse{Page: pageOut(p)}
	for _, o := range p.Items {
		out.Items = append(out.Items, &orderv1.OrderListItem{Id: o.ID, Number: o.Number, Status: statusPB[o.Status], PaymentStatus: payPB[o.PaymentStatus],
			RefundPending: o.RefundPending, PaymentKind: o.PaymentKind, CustomerEmail: o.CustomerEmail, CompanyName: o.CustomerName,
			Total: money(o.Totals.TotalInclTax), Country: o.Country, PlacedAt: timestamppb.New(o.PlacedAt)})
	}
	return out, nil
}

func (s *Order) TransitionOrder(ctx context.Context, r *orderv1.TransitionOrderRequest) (*orderv1.TransitionOrderResponse, error) {
	var reason *string
	if r.Reason != nil {
		v := keyOf(reasonPB, r.GetReason())
		reason = &v
	}
	o, err := s.Svc.Transition(ctx, staff(ctx), r.GetId(), keyOf(statusPB, r.GetTo()), reason, r.Note)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.TransitionOrderResponse{Order: orderOut(o)}, nil
}

func (s *Order) AddOrderNote(ctx context.Context, r *orderv1.AddOrderNoteRequest) (*orderv1.AddOrderNoteResponse, error) {
	if err := s.Svc.AddNote(ctx, staff(ctx), r.GetOrderId(), r.GetText()); err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.AddOrderNoteResponse{}, nil
}

func (s *Order) GetInvoice(ctx context.Context, r *orderv1.GetInvoiceRequest) (*orderv1.GetInvoiceResponse, error) {
	if _, err := s.Svc.GetOrder(ctx, r.GetOrderId(), r.GetUserId()); err != nil {
		return nil, apperr.ToGRPC(err)
	}
	// Phase 1 : les factures ne sont pas encore émises par ce service.
	return nil, apperr.ToGRPC(apperr.NotFound("facture pas encore émise pour cette commande"))
}

func orderSettingsOut(s *domain.OrderSettings) *orderv1.OrderSettings {
	out := &orderv1.OrderSettings{OrdersDays: i32p(s.OrdersDays), InvoicesDays: i32p(s.InvoicesDays), AutoCancelExpiredPrepayments: s.AutoCancelExpiredPrepayment}
	if s.InvoiceIssuanceMoment != "" {
		out.InvoiceIssuanceMoment = &s.InvoiceIssuanceMoment
	}
	for _, st := range s.CustomerCancellableStatuses {
		out.CustomerCancellableStatuses = append(out.CustomerCancellableStatuses, statusPB[st])
	}
	return out
}

func intp(v *int32) *int {
	if v == nil {
		return nil
	}
	x := int(*v)
	return &x
}

func (s *Order) GetSettings(ctx context.Context, _ *orderv1.GetSettingsRequest) (*orderv1.GetSettingsResponse, error) {
	set, err := s.Svc.OrderSettings(ctx)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.GetSettingsResponse{Settings: orderSettingsOut(set)}, nil
}

func (s *Order) PutSettings(ctx context.Context, r *orderv1.PutSettingsRequest) (*orderv1.PutSettingsResponse, error) {
	in := r.GetSettings()
	set := domain.OrderSettings{OrdersDays: intp(in.OrdersDays), InvoicesDays: intp(in.InvoicesDays), InvoiceIssuanceMoment: in.GetInvoiceIssuanceMoment(),
		AutoCancelExpiredPrepayment: in.GetAutoCancelExpiredPrepayments(), CustomerCancellableStatuses: []string{}}
	for _, st := range in.GetCustomerCancellableStatuses() {
		set.CustomerCancellableStatuses = append(set.CustomerCancellableStatuses, keyOf(statusPB, st))
	}
	out, err := s.Svc.PutOrderSettings(ctx, staff(ctx), set)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &orderv1.PutSettingsResponse{Settings: orderSettingsOut(out)}, nil
}

// ── stock et réglages de réservation ──────────────────────────────────────────

type Fulfillment struct {
	fulfillmentv1.UnimplementedFulfillmentServiceServer
	Svc *app.Service
}

var availabilityStatusPB = map[string]fulfillmentv1.AvailabilityStatus{
	"in_stock":      fulfillmentv1.AvailabilityStatus_AVAILABILITY_STATUS_IN_STOCK,
	"low_stock":     fulfillmentv1.AvailabilityStatus_AVAILABILITY_STATUS_LOW_STOCK,
	"out_of_stock":  fulfillmentv1.AvailabilityStatus_AVAILABILITY_STATUS_OUT_OF_STOCK,
	"made_to_order": fulfillmentv1.AvailabilityStatus_AVAILABILITY_STATUS_MADE_TO_ORDER,
}

func (s *Fulfillment) GetAvailability(ctx context.Context, r *fulfillmentv1.GetAvailabilityRequest) (*fulfillmentv1.GetAvailabilityResponse, error) {
	if r == nil {
		return nil, status.Error(codes.InvalidArgument, "availability request is required")
	}
	requestItems := r.GetItems()
	inputs := make([]app.AvailabilityInput, len(requestItems))
	for i, item := range requestItems {
		if item == nil || item.GetProductId() == "" {
			return nil, status.Error(codes.InvalidArgument, "each availability item requires a product id")
		}
		var leadTimeDays *int
		if item.LeadTimeDays != nil {
			value := int(item.GetLeadTimeDays())
			leadTimeDays = &value
		}
		inputs[i] = app.AvailabilityInput{ProductID: item.GetProductId(), MadeToOrder: item.GetMadeToOrder(), LeadTimeDays: leadTimeDays}
	}
	available, err := s.Svc.GetAvailability(ctx, inputs, r.GetZoneCode())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &fulfillmentv1.GetAvailabilityResponse{Items: make([]*fulfillmentv1.Availability, 0, len(available))}
	for i, item := range available {
		mappedStatus, ok := availabilityStatusPB[item.Status]
		if !ok {
			return nil, status.Error(codes.Internal, "availability contains an unsupported status")
		}
		result := &fulfillmentv1.Availability{
			ProductId:       requestItems[i].GetProductId(),
			Status:          mappedStatus,
			ShipsWithinDays: &commonv1.DayRange{Min: int32(item.ShipsMin), Max: int32(item.ShipsMax)},
			LeadTimeDays:    i32p(item.LeadTimeDays),
			Quantity:        item.Quantity,
		}
		out.Items = append(out.Items, result)
	}
	return out, nil
}

var modePB = map[string]fulfillmentv1.ReservationMode{
	domain.ResPaymentWindow: fulfillmentv1.ReservationMode_RESERVATION_MODE_PAYMENT_WINDOW, domain.ResFixedMinutes: fulfillmentv1.ReservationMode_RESERVATION_MODE_FIXED_MINUTES,
	domain.ResUntilDelivery: fulfillmentv1.ReservationMode_RESERVATION_MODE_UNTIL_DELIVERY,
}

func policyOut(p domain.ReservationPolicy) *fulfillmentv1.ReservationPolicy {
	return &fulfillmentv1.ReservationPolicy{Mode: modePB[p.Mode], Minutes: i32p(p.Minutes)}
}

func policyIn(p *fulfillmentv1.ReservationPolicy) domain.ReservationPolicy {
	return domain.ReservationPolicy{Mode: keyOf(modePB, p.GetMode()), Minutes: intp(p.Minutes)}
}

func fsOut(s *domain.FulfillmentSettings) *fulfillmentv1.FulfillmentSettings {
	return &fulfillmentv1.FulfillmentSettings{MobileMoney: policyOut(s.MobileMoney), Card: policyOut(s.Card), BankTransfer: policyOut(s.BankTransfer),
		CashOnDelivery: policyOut(s.CashOnDelivery), DeferredInvoice: policyOut(s.DeferredInvoice), LowStockThreshold: i32p(s.LowStockThreshold)}
}

func (s *Fulfillment) GetSettings(ctx context.Context, _ *fulfillmentv1.GetSettingsRequest) (*fulfillmentv1.GetSettingsResponse, error) {
	set, err := s.Svc.FulfillmentSettings(ctx)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &fulfillmentv1.GetSettingsResponse{Settings: fsOut(set)}, nil
}

func (s *Fulfillment) PutSettings(ctx context.Context, r *fulfillmentv1.PutSettingsRequest) (*fulfillmentv1.PutSettingsResponse, error) {
	in := r.GetSettings()
	set := domain.FulfillmentSettings{MobileMoney: policyIn(in.GetMobileMoney()), Card: policyIn(in.GetCard()), BankTransfer: policyIn(in.GetBankTransfer()),
		CashOnDelivery: policyIn(in.GetCashOnDelivery()), DeferredInvoice: policyIn(in.GetDeferredInvoice()), LowStockThreshold: intp(in.LowStockThreshold)}
	out, err := s.Svc.PutFulfillmentSettings(ctx, staff(ctx), set)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &fulfillmentv1.PutSettingsResponse{Settings: fsOut(out)}, nil
}

func levelOut(l *app.StockLevel) *fulfillmentv1.StockLevel {
	return &fulfillmentv1.StockLevel{ProductId: l.ProductID, Sku: l.SKU, WarehouseId: app.WarehouseID, OnHand: l.OnHand, Reserved: l.Reserved,
		Available: l.Available(), UpdatedAt: timestamppb.New(l.UpdatedAt)}
}

func (s *Fulfillment) ListStock(ctx context.Context, r *fulfillmentv1.ListStockRequest) (*fulfillmentv1.ListStockResponse, error) {
	p, err := s.Svc.ListStock(ctx, app.StockFilter{Query: r.GetQuery(), ProductID: r.ProductId, OutOfStockOnly: r.GetOutOfStockOnly(), LowOnly: r.GetLowStockOnly()},
		int(r.GetPage().GetPage()), int(r.GetPage().GetPageSize()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &fulfillmentv1.ListStockResponse{Page: pageOut(p)}
	for _, l := range p.Items {
		out.Items = append(out.Items, levelOut(l))
	}
	return out, nil
}

func movementOut(m *app.Movement) *fulfillmentv1.StockMovement {
	return &fulfillmentv1.StockMovement{Id: m.ID, ProductId: m.ProductID, WarehouseId: app.WarehouseID, Delta: m.Delta, Reason: m.Reason,
		Reference: m.Reference, Actor: m.Actor, At: timestamppb.New(m.At)}
}

func (s *Fulfillment) AdjustStock(ctx context.Context, r *fulfillmentv1.AdjustStockRequest) (*fulfillmentv1.AdjustStockResponse, error) {
	if w := r.GetWarehouseId(); w != "" && w != app.WarehouseID {
		return nil, apperr.ToGRPC(apperr.Validation("entrepôt inconnu (phase 1 : entrepôt « Principal » seulement)"))
	}
	m, err := s.Svc.AdjustStock(ctx, staff(ctx), app.AdjustInput{ProductID: r.GetProductId(), Delta: r.GetDelta(), Reason: r.GetReason(),
		Reference: r.Reference, Note: r.Note})
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &fulfillmentv1.AdjustStockResponse{Movement: movementOut(m)}, nil
}

func (s *Fulfillment) ListStockMovements(ctx context.Context, r *fulfillmentv1.ListStockMovementsRequest) (*fulfillmentv1.ListStockMovementsResponse, error) {
	f := app.MovementFilter{ProductID: r.ProductId}
	if r.From != nil {
		t := r.GetFrom().AsTime()
		f.From = &t
	}
	if r.To != nil {
		t := r.GetTo().AsTime()
		f.To = &t
	}
	items, next, err := s.Svc.Movements(ctx, f, r.GetCursor().GetCursor(), int(r.GetCursor().GetLimit()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &fulfillmentv1.ListStockMovementsResponse{Cursor: &commonv1.CursorResponse{NextCursor: next}}
	for _, m := range items {
		out.Items = append(out.Items, movementOut(m))
	}
	return out, nil
}
