package server_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	contentv1 "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	finv1 "github.com/theb20/FILTER/backend/pkg/gen/financeadmin/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/server"
	"google.golang.org/grpc"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Paiement des devis : le gateway calcule le montant DEPUIS le devis envoyé, vérifie la propriété de la demande, puis
// délègue au service finance. Valeurs factices.

var payReqID = "22222222-2222-4222-8222-222222222222"

type payContent struct {
	contentv1.ContentAdminServiceClient
	owner   string // adresse portée par la demande
	methods []any
	status  string // statut de la demande
}

func (p *payContent) reqDoc() *contentv1.Document {
	d := doc("quote_request", map[string]any{"name": "Awa Koné", "email": p.owner, "phone": "+2250700000000", "status": p.status, "items": []any{}})
	d.Id = payReqID
	return d
}

func (p *payContent) ListDocuments(_ context.Context, _ *contentv1.ListDocumentsRequest, _ ...grpc.CallOption) (*contentv1.ListDocumentsResponse, error) {
	return &contentv1.ListDocumentsResponse{Items: []*contentv1.Document{p.reqDoc()}, Page: &commonv1.PageResponse{Page: 1, PageSize: 100, Total: 1, TotalPages: 1}}, nil
}

func (p *payContent) GetDocument(_ context.Context, in *contentv1.GetDocumentRequest, _ ...grpc.CallOption) (*contentv1.GetDocumentResponse, error) {
	if in.GetKind() == "quote_request" {
		return &contentv1.GetDocumentResponse{Document: p.reqDoc()}, nil
	}
	return &contentv1.GetDocumentResponse{Document: doc("quote_response", map[string]any{
		"status": "sent", "number": "DEV-2026-0042", "validUntil": "2030-01-01T00:00:00Z", "total": 2360.0, "acompte": 360.0,
		"amountDue": "deposit", "paymentMethods": p.methods, "internalNote": "SECRET", "lines": []any{},
	})}, nil
}

type payFinance struct {
	finv1.FinanceAdminServiceClient
	started  *finv1.StartQuotePaymentRequest
	checked  int
	notified *finv1.HandlePaymentNotificationRequest
	payments []*finv1.QuotePayment
}

func (f *payFinance) GetPaymentSettings(context.Context, *finv1.GetPaymentSettingsRequest, ...grpc.CallOption) (*finv1.GetPaymentSettingsResponse, error) {
	return &finv1.GetPaymentSettingsResponse{Settings: &finv1.PaymentSettings{MobileMoneyEnabled: true, ProviderConfigured: true, BankName: "Banque factice",
		AccountHolder: "Société factice", Iban: "CI00TEST", Bic: "TESTCIAB", BankInstructions: "Indiquez la référence."}}, nil
}

func (f *payFinance) ListQuotePayments(context.Context, *finv1.ListQuotePaymentsRequest, ...grpc.CallOption) (*finv1.ListQuotePaymentsResponse, error) {
	return &finv1.ListQuotePaymentsResponse{Items: f.payments, Page: &commonv1.PageResponse{Page: 1, PageSize: 100, Total: int64(len(f.payments)), TotalPages: 1}}, nil
}

func (f *payFinance) StartQuotePayment(_ context.Context, in *finv1.StartQuotePaymentRequest, _ ...grpc.CallOption) (*finv1.StartQuotePaymentResponse, error) {
	f.started = in
	url := "https://pay.example.test/x"
	return &finv1.StartQuotePaymentResponse{Payment: &finv1.QuotePayment{Id: uuid.NewString(), RequestId: in.GetRequestId(), Method: in.GetMethod(), Status: "pending",
		Amount: in.GetAmountDue(), CreatedAt: timestamppb.Now()}, RedirectUrl: &url}, nil
}

func (f *payFinance) CheckQuotePayment(_ context.Context, in *finv1.CheckQuotePaymentRequest, _ ...grpc.CallOption) (*finv1.CheckQuotePaymentResponse, error) {
	f.checked++
	return &finv1.CheckQuotePaymentResponse{Payment: &finv1.QuotePayment{Id: in.GetId(), Method: "mobile_money", Status: "succeeded", Amount: 360,
		CreatedAt: timestamppb.Now(), SettledAt: timestamppb.Now()}}, nil
}

func (f *payFinance) HandlePaymentNotification(_ context.Context, in *finv1.HandlePaymentNotificationRequest, _ ...grpc.CallOption) (*finv1.HandlePaymentNotificationResponse, error) {
	f.notified = in
	return &finv1.HandlePaymentNotificationResponse{}, nil
}

func payRig(t *testing.T, c *payContent, f *payFinance) (*rig, string) {
	t.Helper()
	r := newRigDeps(t, func(cfg *server.Config) { cfg.SiteURL = "https://site.example.test" }, func(d *server.Deps) {
		d.Identity = verifiedID{&fakeID{}, true}
		d.Content = c
		d.Finance = f
	})
	return r, customerTokenFor(t, r, uuid.NewString())
}

func TestSuiviAvecPaiement(t *testing.T) {
	f := &payFinance{payments: []*finv1.QuotePayment{{Id: uuid.NewString(), RequestId: payReqID, Method: "bank_transfer", Status: "failed", Amount: 360, CreatedAt: timestamppb.Now()}}}
	r, tok := payRig(t, &payContent{owner: "awa@exemple.ci", status: "quoted", methods: []any{"mobile_money", "bank_transfer"}}, f)
	rec := r.do(req{"GET", "/v1/me/quote-requests", "", bearer(tok)})
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	var out struct {
		Items []struct {
			Payment struct {
				DueKind      string `json:"dueKind"`
				AmountDue    int64  `json:"amountDue"`
				Remaining    int64  `json:"remaining"`
				Status       string `json:"status"`
				BankTransfer *struct {
					Reference, Iban string
				} `json:"bankTransfer"`
				Options []struct {
					Method    string `json:"method"`
					Available bool   `json:"available"`
				} `json:"options"`
				Payments []any `json:"payments"`
			} `json:"payment"`
		} `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Items) != 1 {
		t.Fatalf("%v %s", err, rec.Body.String())
	}
	p := out.Items[0].Payment
	if p.DueKind != "deposit" || p.AmountDue != 360 || p.Remaining != 360 || p.Status != "due" || p.BankTransfer == nil ||
		p.BankTransfer.Reference != "DEV-2026-0042" || len(p.Options) != 2 || !p.Options[0].Available || !p.Options[1].Available || len(p.Payments) != 1 {
		t.Fatalf("état du paiement : %+v", p)
	}
	if contains(rec.Body.String(), "SECRET") {
		t.Fatal("une note interne est sortie")
	}
}

func TestPayerUnDevis(t *testing.T) {
	f := &payFinance{}
	r, tok := payRig(t, &payContent{owner: "awa@exemple.ci", status: "quoted", methods: []any{"mobile_money"}}, f)
	rec := r.do(req{"POST", "/v1/me/quote-requests/" + payReqID + "/payments", `{"method":"mobile_money"}`, bearer(tok)})
	if rec.Code != 200 || !contains(rec.Body.String(), `"redirectUrl":"https://pay.example.test/x"`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	s := f.started
	// Le montant vient du DEVIS (acompte), jamais du navigateur ; l'adresse, du compte vérifié.
	if s.GetAmountDue() != 360 || s.GetDueKind() != "deposit" || s.GetQuoteNumber() != "DEV-2026-0042" || s.GetCustomerEmail() != "awa@exemple.ci" ||
		s.GetReturnUrl() != "https://site.example.test/paiement/retour" || s.GetCustomerName() != "Awa Koné" {
		t.Fatalf("transmis au service finance : %+v", s)
	}
	// Un montant fourni par le navigateur est refusé (champ inconnu).
	if rec := r.do(req{"POST", "/v1/me/quote-requests/" + payReqID + "/payments", `{"method":"mobile_money","amount":1}`, bearer(tok)}); rec.Code != 400 {
		t.Fatalf("champ montant accepté : %d", rec.Code)
	}
	// Moyen non proposé sur ce devis.
	if rec := r.do(req{"POST", "/v1/me/quote-requests/" + payReqID + "/payments", `{"method":"bank_transfer"}`, bearer(tok)}); rec.Code != 422 {
		t.Fatalf("moyen non autorisé : %d %s", rec.Code, rec.Body.String())
	}
}

func TestPayerLaDemandeDUnAutre(t *testing.T) {
	f := &payFinance{}
	r, tok := payRig(t, &payContent{owner: "quelquun@autre.ci", status: "quoted", methods: []any{"mobile_money"}}, f)
	if rec := r.do(req{"POST", "/v1/me/quote-requests/" + payReqID + "/payments", `{"method":"mobile_money"}`, bearer(tok)}); rec.Code != 404 || f.started != nil {
		t.Fatalf("demande d'un autre : %d (finance appelée : %v)", rec.Code, f.started != nil)
	}
	// Vérifier un paiement qui n'est pas à soi : 404 sans interroger le prestataire.
	if rec := r.do(req{"POST", "/v1/me/quote-payments/" + uuid.NewString() + "/check", "", bearer(tok)}); rec.Code != 404 || f.checked != 0 {
		t.Fatalf("paiement d'un autre : %d (vérifications : %d)", rec.Code, f.checked)
	}
}

func TestVerifierSonPaiement(t *testing.T) {
	id := uuid.NewString()
	f := &payFinance{payments: []*finv1.QuotePayment{{Id: id, RequestId: payReqID, Method: "mobile_money", Status: "pending", Amount: 360, CreatedAt: timestamppb.New(time.Now())}}}
	r, tok := payRig(t, &payContent{owner: "awa@exemple.ci", status: "quoted", methods: []any{"mobile_money"}}, f)
	rec := r.do(req{"POST", "/v1/me/quote-payments/" + id + "/check", "", bearer(tok)})
	if rec.Code != 200 || !contains(rec.Body.String(), `"status":"succeeded"`) || f.checked != 1 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

func TestDevisClosNonPayable(t *testing.T) {
	f := &payFinance{}
	r, tok := payRig(t, &payContent{owner: "awa@exemple.ci", status: "closed", methods: []any{"mobile_money"}}, f)
	if rec := r.do(req{"POST", "/v1/me/quote-requests/" + payReqID + "/payments", `{"method":"mobile_money"}`, bearer(tok)}); rec.Code != 422 || f.started != nil {
		t.Fatalf("devis clos : %d", rec.Code)
	}
}

func TestWebhookTransmisBrut(t *testing.T) {
	f := &payFinance{}
	r, _ := payRig(t, &payContent{owner: "awa@exemple.ci", status: "quoted"}, f)
	body := `{"notify_token":"nt","merchant_transaction_id":"FFQ1","transaction_id":"CP-1","user":{"name":"A"}}`
	rec := r.do(req{"POST", "/v1/webhooks/payments/cinetpay", body, nil})
	if rec.Code != 200 || f.notified == nil || f.notified.GetProvider() != "cinetpay" {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	var got map[string]any
	if err := json.Unmarshal(f.notified.GetBody(), &got); err != nil || got["notify_token"] != "nt" || got["merchant_transaction_id"] != "FFQ1" {
		t.Fatalf("corps transmis : %s", f.notified.GetBody())
	}
	if rec := r.do(req{"POST", "/v1/webhooks/payments/inconnu", body, nil}); rec.Code != 400 {
		t.Fatalf("prestataire inconnu : %d", rec.Code)
	}
}

func TestReglagesPaiementPermission(t *testing.T) {
	f := &payFinance{}
	r, _ := payRig(t, &payContent{}, f)
	if rec := r.do(req{"GET", "/v1/admin/finance/payment-settings", "", bearer(staffToken(t, r, uuid.NewString(), "finance:read"))}); rec.Code != 403 {
		t.Fatalf("sans payments:read : %d", rec.Code)
	}
	rec := r.do(req{"GET", "/v1/admin/finance/payment-settings", "", bearer(staffToken(t, r, uuid.NewString(), "payments:read"))})
	if rec.Code != 200 || !contains(rec.Body.String(), `"providerConfigured":true`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}
