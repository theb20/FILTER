package grpcserver

import (
	"context"
	"strconv"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	pv1 "github.com/theb20/FILTER/backend/pkg/gen/payment/v1"
	"github.com/theb20/FILTER/backend/services/finance/internal/application"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Payments expose le contrat payment.v1 (paiement des commandes, phase 1). Remboursements, carte, paiement différé et
// conditions de crédit sont hors phase 1 (Unimplemented).
type Payments struct {
	pv1.UnimplementedPaymentServiceServer
	Svc *application.Service
}

var kindPB = map[string]pv1.PaymentKind{
	domain.KindMobileMoney: pv1.PaymentKind_PAYMENT_KIND_MOBILE_MONEY, domain.KindBankTransfer: pv1.PaymentKind_PAYMENT_KIND_BANK_TRANSFER,
	domain.KindCashOnDelivery: pv1.PaymentKind_PAYMENT_KIND_CASH_ON_DELIVERY, "card": pv1.PaymentKind_PAYMENT_KIND_CARD,
	"deferred_invoice": pv1.PaymentKind_PAYMENT_KIND_DEFERRED_INVOICE,
}

var intentPB = map[string]pv1.IntentStatus{
	domain.IntentRequiresAction: pv1.IntentStatus_INTENT_STATUS_REQUIRES_ACTION, domain.IntentProcessing: pv1.IntentStatus_INTENT_STATUS_PROCESSING,
	domain.IntentSucceeded: pv1.IntentStatus_INTENT_STATUS_SUCCEEDED, domain.IntentFailed: pv1.IntentStatus_INTENT_STATUS_FAILED,
	domain.IntentCancelled: pv1.IntentStatus_INTENT_STATUS_CANCELLED, domain.IntentExpired: pv1.IntentStatus_INTENT_STATUS_EXPIRED,
}

func keyOf[K comparable](m map[string]K, v K) string {
	for k, x := range m {
		if x == v {
			return k
		}
	}
	return ""
}

func moneyXOF(v int64, cur string) *commonv1.Money {
	if cur == "" {
		cur = "XOF"
	}
	return &commonv1.Money{Amount: strconv.FormatInt(v, 10), Currency: cur}
}

func amountIn(m *commonv1.Money) int64 {
	v, _ := strconv.ParseInt(m.GetAmount(), 10, 64)
	return v
}

func intentOut(p *domain.OrderPayment, instructions string) *pv1.PaymentIntent {
	out := &pv1.PaymentIntent{Id: p.ID, OrderId: p.OrderID, MethodCode: p.MethodCode, Kind: kindPB[p.Kind], Status: intentPB[p.Status],
		Amount: moneyXOF(p.Amount, p.Currency), CreatedAt: timestamppb.New(p.CreatedAt), Provider: p.Provider, ProviderReference: p.ProviderTxID,
		FailureReason: p.FailureReason, OrderNumber: &p.OrderNumber, UserId: &p.UserID, PayerPhoneE164: p.PayerPhone,
		Action: &pv1.PaymentAction{Type: pv1.ActionType_ACTION_TYPE_NONE}}
	if p.ExpiresAt != nil {
		out.ExpiresAt = timestamppb.New(*p.ExpiresAt)
	}
	if p.PaidAt != nil {
		out.PaidAt = timestamppb.New(*p.PaidAt)
	}
	switch {
	case p.Kind == domain.KindMobileMoney && p.Status == domain.IntentRequiresAction && p.PaymentURL != nil:
		out.Action = &pv1.PaymentAction{Type: pv1.ActionType_ACTION_TYPE_REDIRECT, Url: p.PaymentURL}
	case instructions != "":
		out.Action = &pv1.PaymentAction{Type: pv1.ActionType_ACTION_TYPE_INSTRUCTIONS, Instructions: &instructions}
	}
	return out
}

func (s *Payments) ListPaymentMethods(ctx context.Context, r *pv1.ListPaymentMethodsRequest) (*pv1.ListPaymentMethodsResponse, error) {
	amount := int64(0)
	if r.Amount != nil {
		amount = amountIn(r.GetAmount())
	}
	list, err := s.Svc.PaymentMethods(ctx, r.GetCountry(), amount, r.GetZoneCode())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &pv1.ListPaymentMethodsResponse{}
	for _, m := range list {
		pm := &pv1.PaymentMethod{Code: m.Code, Kind: kindPB[m.Kind], DisplayName: m.DisplayName, Countries: m.Countries, RequiresPayerPhone: m.RequiresPayerPhone}
		if m.MinAmount != nil {
			pm.MinAmount = moneyXOF(*m.MinAmount, "")
		}
		if m.MaxAmount != nil {
			pm.MaxAmount = moneyXOF(*m.MaxAmount, "")
		}
		out.Items = append(out.Items, pm)
	}
	return out, nil
}

func (s *Payments) GetPaymentWindow(ctx context.Context, r *pv1.GetPaymentWindowRequest) (*pv1.GetPaymentWindowResponse, error) {
	t, err := s.Svc.PaymentWindow(ctx, keyOf(kindPB, r.GetKind()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &pv1.GetPaymentWindowResponse{}
	if t != nil {
		out.ExpiresAt = timestamppb.New(*t)
	}
	return out, nil
}

func (s *Payments) CreatePayment(ctx context.Context, r *pv1.CreatePaymentRequest) (*pv1.CreatePaymentResponse, error) {
	in := application.CreateOrderPaymentInput{OrderID: r.GetOrderId(), OrderNumber: r.GetOrderNumber(), UserID: r.GetUserId(), Amount: amountIn(r.GetAmount()),
		MethodCode: r.GetMethodCode(), ReturnURL: r.GetReturnUrl(), PayerPhone: r.GetPayerPhoneE164(), IdempotencyKey: r.GetIdempotencyKey(),
		CustomerEmail: r.GetCustomerEmail(), CustomerName: r.GetCustomerName(), Lang: r.GetLocale()}
	if r.ExpiresAt != nil {
		t := r.GetExpiresAt().AsTime()
		in.ExpiresAt = &t
	}
	p, instr, err := s.Svc.CreateOrderPayment(ctx, in)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pv1.CreatePaymentResponse{Intent: intentOut(p, instr)}, nil
}

func (s *Payments) GetPayment(ctx context.Context, r *pv1.GetPaymentRequest) (*pv1.GetPaymentResponse, error) {
	p, instr, err := s.Svc.GetOrderPayment(ctx, r.GetId(), r.GetUserId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pv1.GetPaymentResponse{Intent: intentOut(p, instr)}, nil
}

func (s *Payments) MarkPaymentPaid(ctx context.Context, r *pv1.MarkPaymentPaidRequest) (*pv1.MarkPaymentPaidResponse, error) {
	var at time.Time // zéro : « maintenant » côté service
	if r.ReceivedAt != nil {
		at = r.GetReceivedAt().AsTime()
	}
	p, err := s.Svc.MarkOrderPaymentPaid(ctx, actor(ctx), r.GetPaymentId(), amountIn(r.GetReceivedAmount()), at, r.GetBankReference(), r.GetNote())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pv1.MarkPaymentPaidResponse{Intent: intentOut(p, "")}, nil
}

func (s *Payments) ListPayments(ctx context.Context, r *pv1.ListPaymentsRequest) (*pv1.ListPaymentsResponse, error) {
	f := application.OrderPaymentFilter{Query: r.GetQuery()}
	if r.Status != nil {
		v := keyOf(intentPB, r.GetStatus())
		f.Status = &v
	}
	if r.From != nil {
		t := r.GetFrom().AsTime()
		f.From = &t
	}
	if r.To != nil {
		t := r.GetTo().AsTime()
		f.To = &t
	}
	p, err := s.Svc.ListOrderPayments(ctx, f, int(r.GetPage().GetPage()), int(r.GetPage().GetPageSize()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &pv1.ListPaymentsResponse{Page: pageResp(p)}
	for _, x := range p.Items {
		out.Items = append(out.Items, intentOut(x, ""))
	}
	return out, nil
}

func settingsOut(set *domain.OrderPaymentSettings) *pv1.PaymentSettings {
	mm, bd := int32(set.MobileMoneyMinutes), int32(set.BankTransferBusinessDays)
	out := &pv1.PaymentSettings{Windows: &pv1.PaymentWindows{MobileMoneyMinutes: &mm, BankTransferBusinessDays: &bd},
		CashOnDelivery: &pv1.CashOnDeliverySettings{EligibleZoneCodes: set.CODZoneCodes}}
	if set.CODMaxAmount != nil {
		out.CashOnDelivery.MaxAmount = moneyXOF(*set.CODMaxAmount, "")
	}
	for _, k := range set.EnabledKinds {
		out.EnabledMethodKinds = append(out.EnabledMethodKinds, kindPB[k])
	}
	return out
}

func (s *Payments) GetSettings(ctx context.Context, _ *pv1.GetSettingsRequest) (*pv1.GetSettingsResponse, error) {
	set, err := s.Svc.OrderPaymentSettings(ctx)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pv1.GetSettingsResponse{Settings: settingsOut(set)}, nil
}

func (s *Payments) PutSettings(ctx context.Context, r *pv1.PutSettingsRequest) (*pv1.PutSettingsResponse, error) {
	in := r.GetSettings()
	set := domain.OrderPaymentSettings{EnabledKinds: []string{}, MobileMoneyMinutes: 30, BankTransferBusinessDays: 5, CODZoneCodes: in.GetCashOnDelivery().GetEligibleZoneCodes()}
	for _, k := range in.GetEnabledMethodKinds() {
		set.EnabledKinds = append(set.EnabledKinds, keyOf(kindPB, k))
	}
	if w := in.GetWindows(); w != nil {
		if w.MobileMoneyMinutes != nil {
			set.MobileMoneyMinutes = int(w.GetMobileMoneyMinutes())
		}
		if w.BankTransferBusinessDays != nil {
			set.BankTransferBusinessDays = int(w.GetBankTransferBusinessDays())
		}
	}
	if m := in.GetCashOnDelivery().GetMaxAmount(); m != nil {
		v := amountIn(m)
		set.CODMaxAmount = &v
	}
	out, err := s.Svc.PutOrderPaymentSettings(ctx, actor(ctx), set)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pv1.PutSettingsResponse{Settings: settingsOut(out)}, nil
}
