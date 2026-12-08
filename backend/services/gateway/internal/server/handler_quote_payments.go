package server

import (
	"context"
	"encoding/json"
	"net/url"
	"strings"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	pb "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	finv1 "github.com/theb20/FILTER/backend/pkg/gen/financeadmin/v1"
	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
	"google.golang.org/grpc/codes"
)

// Paiement des devis (décision du 7 déc. 2026). Le gateway lit le devis ENVOYÉ (service content), en déduit le montant
// demandé (acompte ou total) et les moyens autorisés, vérifie que la demande appartient au client, puis délègue au
// service finance, qui seul décide du reste à payer et parle au prestataire.

// Limites d'un paiement CinetPay (API v1) : au-delà, seul le virement est proposé. Doublées dans le service finance,
// qui refuse de toute façon un montant hors limites.
const (
	mmMin = 100
	mmMax = 2_500_000
)

// quoteTerms : ce que le devis envoyé demande de payer, et comment.
type quoteTerms struct {
	number     string
	methods    []string
	dueKind    string
	amountDue  int64
	validUntil *time.Time
}

func termsOf(resp map[string]any) *quoteTerms {
	t := &quoteTerms{number: str(resp, "number"), dueKind: str(resp, "amountDue")}
	if l, ok := resp["paymentMethods"].([]any); ok {
		for _, x := range l {
			if s, _ := x.(string); s == "mobile_money" || s == "bank_transfer" {
				t.methods = append(t.methods, s)
			}
		}
	}
	if t.dueKind != "total" {
		t.dueKind = "deposit"
	}
	total, deposit := int64(fnum(resp, "total")), int64(fnum(resp, "acompte"))
	t.amountDue = total
	if t.dueKind == "deposit" && deposit > 0 && deposit < total {
		t.amountDue = deposit
	}
	if v, err := time.Parse(time.RFC3339, str(resp, "validUntil")); err == nil {
		t.validUntil = &v
	}
	return t
}

func (t *quoteTerms) allows(m string) bool {
	for _, x := range t.methods {
		if x == m {
			return true
		}
	}
	return false
}

func (t *quoteTerms) expired(now time.Time) bool {
	return t.validUntil != nil && now.After(*t.validUntil)
}

func myPayment(p *finv1.QuotePayment) api.MyQuotePayment {
	out := api.MyQuotePayment{ID: uuidOf(p.GetId()), Method: api.QuotePaymentMethodKind(p.GetMethod()), Status: api.QuotePaymentStatus(p.GetStatus()),
		Amount: p.GetAmount(), CreatedAt: p.GetCreatedAt().AsTime()}
	if p.SettledAt != nil {
		out.SettledAt = api.NewNilDateTime(p.GetSettledAt().AsTime())
	} else {
		out.SettledAt.SetToNull()
	}
	return out
}

func bankReady(s *finv1.PaymentSettings) bool {
	return strings.TrimSpace(s.GetAccountHolder()) != "" && (s.GetIban() != "" || s.GetAccountNumber() != "")
}

// paymentState : vue client du paiement d'un devis. `open` = la demande accepte encore un paiement (devis « quoted »).
func paymentState(t *quoteTerms, set *finv1.PaymentSettings, list []*finv1.QuotePayment, open bool, now time.Time) api.MyQuotePaymentState {
	st := api.MyQuotePaymentState{DueKind: api.MyQuotePaymentStateDueKind(t.dueKind), AmountDue: t.amountDue, Expired: t.expired(now),
		Options: []api.QuotePaymentOption{}, Payments: []api.MyQuotePayment{}}
	var paid, pending int64
	processing := false
	for _, p := range list {
		st.Payments = append(st.Payments, myPayment(p))
		switch p.GetStatus() {
		case "succeeded":
			paid += p.GetAmount()
		case "pending", "awaiting_confirmation":
			pending += p.GetAmount()
			processing = true
		}
	}
	st.Paid = paid
	st.Remaining = max(t.amountDue-paid, 0)
	switch {
	case paid >= t.amountDue:
		st.Status = api.MyQuotePaymentStateStatusPaid
	case processing:
		st.Status = api.MyQuotePaymentStateStatusProcessing
	default:
		st.Status = api.MyQuotePaymentStateStatusDue
	}
	payable := max(t.amountDue-paid-pending, 0)
	for _, m := range t.methods {
		o := api.QuotePaymentOption{Method: api.QuotePaymentMethodKind(m), Available: true}
		o.UnavailableReason.SetToNull()
		no := func(r api.QuotePaymentOptionUnavailableReason) {
			o.Available = false
			o.UnavailableReason = api.NewNilQuotePaymentOptionUnavailableReason(r)
		}
		switch {
		case m == "mobile_money" && (set == nil || !set.GetMobileMoneyEnabled() || !set.GetProviderConfigured()):
			no(api.QuotePaymentOptionUnavailableReasonNotConfigured)
		case m == "mobile_money" && payable > mmMax:
			no(api.QuotePaymentOptionUnavailableReasonOverLimit)
		case m == "mobile_money" && payable > 0 && payable < mmMin:
			no(api.QuotePaymentOptionUnavailableReasonUnderLimit)
		case m == "bank_transfer" && (set == nil || !bankReady(set)):
			no(api.QuotePaymentOptionUnavailableReasonNotConfigured)
		}
		if !open || st.Expired || payable == 0 {
			o.Available = false // rien à payer maintenant (ou devis expiré) : le motif reste celui du moyen, s'il y en a un
		}
		st.Options = append(st.Options, o)
	}
	if t.allows("bank_transfer") && set != nil && bankReady(set) {
		st.BankTransfer = api.NewNilBankTransferInstructions(api.BankTransferInstructions{BankName: set.GetBankName(), AccountHolder: set.GetAccountHolder(),
			Iban: set.GetIban(), Bic: set.GetBic(), AccountNumber: set.GetAccountNumber(), Reference: t.number, Instructions: set.GetBankInstructions()})
	} else {
		st.BankTransfer.SetToNull()
	}
	return st
}

// attachPayments complète le suivi client : état du paiement de chaque devis qui en autorise un. Une panne du service
// finance n'empêche jamais de lire ses devis (le bloc de paiement est simplement absent).
func (h *handler) attachPayments(ctx context.Context, out *api.MyQuoteRequestList, terms map[string]*quoteTerms, open map[string]bool) {
	if len(terms) == 0 || h.fin == nil {
		return
	}
	ids := make([]string, 0, len(terms))
	for id := range terms {
		ids = append(ids, id)
	}
	set, err := h.fin.GetPaymentSettings(ctx, &finv1.GetPaymentSettingsRequest{})
	if err != nil {
		return
	}
	res, err := h.fin.ListQuotePayments(ctx, &finv1.ListQuotePaymentsRequest{RequestIds: ids, Page: &commonv1.PageRequest{Page: 1, PageSize: 100}})
	if err != nil {
		return
	}
	by := map[string][]*finv1.QuotePayment{}
	for _, p := range res.GetItems() {
		by[p.GetRequestId()] = append(by[p.GetRequestId()], p)
	}
	now := time.Now()
	for i := range out.Items {
		id := out.Items[i].ID.String()
		if t := terms[id]; t != nil {
			out.Items[i].Payment = api.NewOptMyQuotePaymentState(paymentState(t, set.GetSettings(), by[id], open[id], now))
		}
	}
}

// myQuote : la demande du client (adresse VÉRIFIÉE et identique), son devis envoyé et ses conditions de paiement.
func (h *handler) myQuote(ctx context.Context, requestID string) (*identityv1.User, map[string]any, *quoteTerms, error) {
	owner, err := h.draftOwner(ctx)
	if err != nil {
		return nil, nil, nil, err
	}
	c, err := h.content()
	if err != nil {
		return nil, nil, nil, err
	}
	u, err := h.id.GetUser(ctx, &identityv1.GetUserRequest{Id: owner})
	if err != nil {
		return nil, nil, nil, err
	}
	if !u.GetUser().GetEmailVerified() {
		return nil, nil, nil, apperr.PermissionDenied("EMAIL_NOT_VERIFIED", "confirmez votre adresse e-mail pour payer vos devis")
	}
	notFound := apperr.New(codes.NotFound, apperr.CodeNotFound, "devis introuvable")
	r, err := c.GetDocument(ctx, &pb.GetDocumentRequest{Kind: "quote_request", IdOrKey: requestID})
	if err != nil {
		return nil, nil, nil, notFound
	}
	req := r.GetDocument().GetData().AsMap()
	if !strings.EqualFold(str(req, "email"), u.GetUser().GetEmail()) {
		return nil, nil, nil, notFound // la demande d'un autre : rien n'est révélé
	}
	q, err := c.GetDocument(ctx, &pb.GetDocumentRequest{Kind: "quote_response", IdOrKey: requestID})
	if err != nil || str(q.GetDocument().GetData().AsMap(), "status") != "sent" {
		return nil, nil, nil, notFound
	}
	return u.GetUser(), req, termsOf(q.GetDocument().GetData().AsMap()), nil
}

func (h *handler) StartMyQuotePayment(ctx context.Context, req *api.StartQuotePaymentInput, params api.StartMyQuotePaymentParams) (api.StartMyQuotePaymentRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	id := params.ID.String()
	u, request, t, err := h.myQuote(ctx, id)
	if err != nil {
		return nil, err
	}
	method := string(req.Method)
	switch {
	case str(request, "status") != "quoted":
		return nil, apperr.New(codes.FailedPrecondition, apperr.CodeConflict, "ce devis n'accepte plus de paiement en ligne")
	case !t.allows(method):
		return nil, apperr.New(codes.FailedPrecondition, apperr.CodeConflict, "ce moyen de paiement n'est pas proposé pour ce devis")
	case t.expired(time.Now()):
		return nil, apperr.New(codes.FailedPrecondition, apperr.CodeConflict, "ce devis a expiré : demandez-en une mise à jour")
	case t.number == "" || t.amountDue <= 0:
		return nil, apperr.New(codes.FailedPrecondition, apperr.CodeConflict, "ce devis n'a pas de montant à payer")
	}
	name := str(request, "name")
	if name == "" {
		name = strings.TrimSpace(u.GetFirstName() + " " + u.GetLastName())
	}
	lang := "fr"
	if strings.HasPrefix(u.GetLocale(), "en") {
		lang = "en"
	}
	res, err := fin.StartQuotePayment(ctx, &finv1.StartQuotePaymentRequest{RequestId: id, QuoteNumber: t.number, DueKind: t.dueKind, AmountDue: t.amountDue,
		Method: method, CustomerEmail: u.GetEmail(), CustomerName: name, CustomerPhone: str(request, "phone"), Lang: lang,
		ReturnUrl: h.srv.cfg.SiteURL + "/paiement/retour"})
	if err != nil {
		return nil, err
	}
	out := &api.QuotePaymentStarted{Payment: myPayment(res.GetPayment())}
	if ru := res.GetRedirectUrl(); ru != "" {
		pu, perr := url.Parse(ru)
		if perr != nil {
			return nil, apperr.Internal(perr)
		}
		out.RedirectUrl = api.NewNilURI(*pu)
	} else {
		out.RedirectUrl.SetToNull()
	}
	return out, nil
}

func (h *handler) CheckMyQuotePayment(ctx context.Context, params api.CheckMyQuotePaymentParams) (api.CheckMyQuotePaymentRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	owner, err := h.draftOwner(ctx)
	if err != nil {
		return nil, err
	}
	c, err := h.content()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	u, err := h.id.GetUser(ctx, &identityv1.GetUserRequest{Id: owner})
	if err != nil {
		return nil, err
	}
	if !u.GetUser().GetEmailVerified() {
		return nil, apperr.PermissionDenied("EMAIL_NOT_VERIFIED", "confirmez votre adresse e-mail pour suivre vos paiements")
	}
	// Le paiement doit appartenir à l'une des demandes du client ; sinon 404, sans interroger le prestataire.
	var ids []string
	for p := int32(1); p < 20; p++ {
		res, err := c.ListDocuments(ctx, &pb.ListDocumentsRequest{Kind: "quote_request", Page: &commonv1.PageRequest{Page: p, PageSize: 100},
			Where: map[string]string{"email": strings.ToLower(u.GetUser().GetEmail())}})
		if err != nil {
			return nil, err
		}
		for _, d := range res.GetItems() {
			ids = append(ids, d.GetId())
		}
		if p >= res.GetPage().GetTotalPages() {
			break
		}
	}
	notFound := apperr.New(codes.NotFound, apperr.CodeNotFound, "paiement introuvable")
	if len(ids) == 0 {
		return nil, notFound
	}
	mine, err := fin.ListQuotePayments(ctx, &finv1.ListQuotePaymentsRequest{RequestIds: ids, Page: &commonv1.PageRequest{Page: 1, PageSize: 100}})
	if err != nil {
		return nil, err
	}
	found := false
	for _, p := range mine.GetItems() {
		found = found || p.GetId() == params.ID.String()
	}
	if !found {
		return nil, notFound
	}
	res, err := fin.CheckQuotePayment(ctx, &finv1.CheckQuotePaymentRequest{Id: params.ID.String()})
	if err != nil {
		return nil, err
	}
	out := myPayment(res.GetPayment())
	return &out, nil
}

// ReceivePaymentWebhook : corps transmis BRUT au service finance, qui le vérifie (jeton + relecture du statut).
func (h *handler) ReceivePaymentWebhook(ctx context.Context, req api.PaymentWebhookPayload, params api.ReceivePaymentWebhookParams) (api.ReceivePaymentWebhookRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	raw := make(map[string]json.RawMessage, len(req))
	for k, v := range req {
		raw[k] = json.RawMessage(v)
	}
	body, err := json.Marshal(raw)
	if err != nil {
		return nil, apperr.Validation("corps illisible")
	}
	ctx, cancel := h.rpcAs(ctx, "system")
	defer cancel()
	if _, err := fin.HandlePaymentNotification(ctx, &finv1.HandlePaymentNotificationRequest{Provider: string(params.Provider), Body: body}); err != nil {
		return nil, err
	}
	return &api.WebhookAck{Received: true}, nil
}

// ── backoffice ──

func paySettingsAPI(s *finv1.PaymentSettings) *api.FinancePaymentSettings {
	out := &api.FinancePaymentSettings{MobileMoneyEnabled: s.GetMobileMoneyEnabled(), ProviderConfigured: s.GetProviderConfigured(), ProviderSandbox: s.GetProviderSandbox(),
		BankName: s.GetBankName(), AccountHolder: s.GetAccountHolder(), Iban: s.GetIban(), Bic: s.GetBic(), AccountNumber: s.GetAccountNumber(),
		BankInstructions: s.GetBankInstructions(), DepositCategoryId: reqNilUUID(s.DepositCategoryId), TotalCategoryId: reqNilUUID(s.TotalCategoryId),
		MobileMoneyAccountId: reqNilUUID(s.MobileMoneyAccountId), BankTransferAccountId: reqNilUUID(s.BankTransferAccountId), JournalId: reqNilUUID(s.JournalId),
		AccountingReady: s.GetAccountingReady()}
	if s.UpdatedAt != nil {
		out.UpdatedAt = api.NewNilDateTime(s.GetUpdatedAt().AsTime())
	} else {
		out.UpdatedAt.SetToNull()
	}
	return out
}

func reqNilUUID(p *string) api.NilUUID {
	if p == nil {
		var n api.NilUUID
		n.SetToNull()
		return n
	}
	return api.NewNilUUID(uuidOf(*p))
}

func optNilUUIDPtr(o api.OptNilUUID) *string {
	if v, ok := o.Get(); ok {
		s := v.String()
		return &s
	}
	return nil
}

func reqNilStr(p *string) api.NilString {
	if p == nil {
		var n api.NilString
		n.SetToNull()
		return n
	}
	return api.NewNilString(*p)
}

func quotePaymentAPI(p *finv1.QuotePayment) *api.QuotePaymentAdmin {
	out := &api.QuotePaymentAdmin{ID: uuidOf(p.GetId()), RequestId: uuidOf(p.GetRequestId()), QuoteNumber: p.GetQuoteNumber(),
		DueKind: api.QuotePaymentAdminDueKind(p.GetDueKind()), Method: api.QuotePaymentMethodKind(p.GetMethod()), Status: api.QuotePaymentStatus(p.GetStatus()),
		Amount: p.GetAmount(), Currency: p.GetCurrency(), CustomerEmail: p.GetCustomerEmail(), CustomerName: p.GetCustomerName(),
		Provider: reqNilStr(p.Provider), ProviderTransactionId: reqNilStr(p.ProviderTransactionId), PayerPhone: reqNilStr(p.PayerPhone),
		FailureReason: reqNilStr(p.FailureReason), Note: reqNilStr(p.Note), OperationId: reqNilUUID(p.OperationId), DecidedBy: reqNilUUID(p.DecidedBy),
		CreatedAt: p.GetCreatedAt().AsTime()}
	if p.SettledAt != nil {
		out.SettledAt = api.NewNilDateTime(p.GetSettledAt().AsTime())
	} else {
		out.SettledAt.SetToNull()
	}
	return out
}

func (h *handler) AdminFinancePaymentSettingsGet(ctx context.Context) (api.AdminFinancePaymentSettingsGetRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.GetPaymentSettings(ctx, &finv1.GetPaymentSettingsRequest{})
	if err != nil {
		return nil, err
	}
	return paySettingsAPI(r.GetSettings()), nil
}

func (h *handler) AdminFinancePaymentSettingsPut(ctx context.Context, req *api.FinancePaymentSettingsInput) (api.AdminFinancePaymentSettingsPutRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.PutPaymentSettings(ctx, &finv1.PutPaymentSettingsRequest{Settings: &finv1.PaymentSettings{MobileMoneyEnabled: req.MobileMoneyEnabled,
		BankName: req.BankName, AccountHolder: req.AccountHolder, Iban: req.Iban, Bic: req.Bic, AccountNumber: req.AccountNumber, BankInstructions: req.BankInstructions,
		DepositCategoryId: optNilUUIDPtr(req.DepositCategoryId), TotalCategoryId: optNilUUIDPtr(req.TotalCategoryId),
		MobileMoneyAccountId: optNilUUIDPtr(req.MobileMoneyAccountId), BankTransferAccountId: optNilUUIDPtr(req.BankTransferAccountId),
		JournalId: optNilUUIDPtr(req.JournalId)}})
	if err != nil {
		return nil, err
	}
	return paySettingsAPI(r.GetSettings()), nil
}

func (h *handler) AdminFinanceQuotePaymentsList(ctx context.Context, p api.AdminFinanceQuotePaymentsListParams) (api.AdminFinanceQuotePaymentsListRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	in := &finv1.ListQuotePaymentsRequest{Page: &commonv1.PageRequest{Page: int32(p.Page.Or(1)), PageSize: int32(p.PageSize.Or(20))}}
	if v, ok := p.RequestId.Get(); ok {
		s := v.String()
		in.RequestId = &s
	}
	if v, ok := p.Status.Get(); ok {
		s := string(v)
		in.Status = &s
	}
	r, err := fin.ListQuotePayments(ctx, in)
	if err != nil {
		return nil, err
	}
	out := &api.QuotePaymentAdminPage{Items: []api.QuotePaymentAdmin{}, Page: toPageInfo(r.GetPage())}
	for _, x := range r.GetItems() {
		out.Items = append(out.Items, *quotePaymentAPI(x))
	}
	return out, nil
}

func (h *handler) AdminFinanceQuotePaymentsConfirm(ctx context.Context, req *api.ConfirmQuotePaymentInput, p api.AdminFinanceQuotePaymentsConfirmParams) (api.AdminFinanceQuotePaymentsConfirmRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.ConfirmQuotePayment(ctx, &finv1.ConfirmQuotePaymentRequest{Id: p.ID.String(), ReceivedOn: dateStr(req.ReceivedOn), Note: req.Note.Or("")})
	if err != nil {
		return nil, err
	}
	return quotePaymentAPI(r.GetPayment()), nil
}

func (h *handler) AdminFinanceQuotePaymentsReject(ctx context.Context, req *api.RejectQuotePaymentInput, p api.AdminFinanceQuotePaymentsRejectParams) (api.AdminFinanceQuotePaymentsRejectRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.RejectQuotePayment(ctx, &finv1.RejectQuotePaymentRequest{Id: p.ID.String(), Reason: req.Reason})
	if err != nil {
		return nil, err
	}
	return quotePaymentAPI(r.GetPayment()), nil
}

func (h *handler) AdminFinanceQuotePaymentsCheck(ctx context.Context, p api.AdminFinanceQuotePaymentsCheckParams) (api.AdminFinanceQuotePaymentsCheckRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.CheckQuotePayment(ctx, &finv1.CheckQuotePaymentRequest{Id: p.ID.String()})
	if err != nil {
		return nil, err
	}
	return quotePaymentAPI(r.GetPayment()), nil
}

func (h *handler) AdminFinanceQuotePaymentsAccounting(ctx context.Context, p api.AdminFinanceQuotePaymentsAccountingParams) (api.AdminFinanceQuotePaymentsAccountingRes, error) {
	fin, err := h.finance()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	r, err := fin.RecordQuotePaymentAccounting(ctx, &finv1.RecordQuotePaymentAccountingRequest{Id: p.ID.String()})
	if err != nil {
		return nil, err
	}
	return quotePaymentAPI(r.GetPayment()), nil
}
