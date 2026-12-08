package postgres_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/theb20/FILTER/backend/pkg/outbox"
	"github.com/theb20/FILTER/backend/services/finance/internal/application"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
)

// fakeProvider : faux prestataire (aucun appel réseau). Le statut renvoyé se règle par transaction.
type fakeProvider struct {
	mu      sync.Mutex
	inits   int
	status  map[string]string // merchant tx → succeeded | failed | expired | pending
	fail    bool
	lastPay application.ProviderPayment
}

func (f *fakeProvider) Name() string  { return "cinetpay" }
func (f *fakeProvider) Sandbox() bool { return true }
func (f *fakeProvider) Initialize(_ context.Context, p application.ProviderPayment) (*application.ProviderInit, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.fail {
		return nil, errors.New("prestataire indisponible")
	}
	f.inits++
	f.lastPay = p
	return &application.ProviderInit{ProviderTxID: "CP-" + p.MerchantTxID, PaymentURL: "https://pay.example.test/" + p.MerchantTxID, NotifyToken: "jeton-" + p.MerchantTxID}, nil
}
func (f *fakeProvider) Status(_ context.Context, mtx string) (*application.ProviderStatus, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	st := f.status[mtx]
	if st == "" {
		st = "pending"
	}
	return &application.ProviderStatus{Status: st, Label: "TEST", ProviderTxID: "CP-" + mtx, PayerPhone: "+2250700000000"}, nil
}
func (f *fakeProvider) ParseNotification(b []byte) (*application.ProviderNotification, error) {
	// Corps de test : « mtx|jeton ».
	for i := range b {
		if b[i] == '|' {
			return &application.ProviderNotification{MerchantTxID: string(b[:i]), NotifyToken: string(b[i+1:]), ProviderTxID: "x"}, nil
		}
	}
	return nil, errors.New("illisible")
}
func (f *fakeProvider) set(mtx, st string) {
	f.mu.Lock()
	f.status[mtx] = st
	f.mu.Unlock()
}

type payEnv struct {
	*opEnv
	svc      *application.Service
	prov     *fakeProvider
	now      time.Time
	mmAcc    *domain.Account
	advances *domain.OpCategory
}

const reqID = "11111111-1111-4111-8111-111111111111"

func payRig(t *testing.T, accounting bool) *payEnv {
	t.Helper()
	o := opRig(t)
	pe := &payEnv{opEnv: o, prov: &fakeProvider{status: map[string]string{}}, now: time.Date(2026, 3, 15, 10, 0, 0, 0, time.UTC)}
	pe.svc = application.New(application.Config{Store: o.st, Events: &outbox.Publisher{}, Provider: pe.prov,
		NotifyURL: "https://api.example.test/v1/webhooks/payments/cinetpay", Now: func() time.Time { return pe.now }})
	var err error
	if pe.mmAcc, err = o.s.CreateAccount(ctx, alice, domain.Account{Code: "T-MM", Label: "CinetPay de test", Kind: "asset"}); err != nil {
		t.Fatal(err)
	}
	if pe.advances, err = o.s.CreateOpCategory(ctx, alice, domain.OpCategory{Kind: "income", Label: "Acomptes de test", AccountID: o.incAcc.ID}); err != nil {
		t.Fatal(err)
	}
	set := domain.PaymentSettings{MobileMoneyEnabled: true, BankName: "Banque de test", AccountHolder: "Société de test", IBAN: "CI93 CI000 01234 56789012345 67", BIC: "TESTCIAB"}
	if accounting {
		set.DepositCategoryID, set.TotalCategoryID, set.MobileMoneyAccountID, set.BankTransferAccountID, set.JournalID = &pe.advances.ID, &o.incCat.ID, &pe.mmAcc.ID, &o.bank.ID, &o.vt.ID
	}
	if _, err := pe.svc.PutPaymentSettings(ctx, alice, set); err != nil {
		t.Fatal(err)
	}
	return pe
}

func (pe *payEnv) start(t *testing.T, method string, due int64) (*domain.QuotePayment, *string, error) {
	t.Helper()
	return pe.svc.StartQuotePayment(ctx, application.StartPaymentInput{RequestID: reqID, QuoteNumber: "DEV-2026-0001", DueKind: domain.DueDeposit, Method: method,
		AmountDue: due, CustomerEmail: "client@example.test", CustomerName: "Awa Koné", Lang: "fr", ReturnURL: "https://site.example.test/paiement/retour"})
}

func confirmedEvents(t *testing.T, pe *payEnv) int {
	t.Helper()
	var n int
	if err := pe.st.Pool.QueryRow(ctx, `SELECT count(*) FROM outbox WHERE subject = $1`, application.EvQuotePaymentConfirmed).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestPaymentSettings(t *testing.T) {
	pe := payRig(t, true)
	v, err := pe.svc.GetPaymentSettings(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if v.IBAN != "CI93CI000012345678901234567" || !v.AccountingReady() || !v.ProviderConfigured || !v.ProviderSandbox {
		t.Fatalf("réglages : %+v", v)
	}
	// Une catégorie de DÉPENSE ne peut pas recevoir un encaissement.
	bad := v.PaymentSettings
	bad.TotalCategoryID = &pe.expCat.ID
	if _, err := pe.svc.PutPaymentSettings(ctx, alice, bad); code(err) != "VALIDATION_FAILED" {
		t.Fatalf("catégorie de dépense acceptée : %v", err)
	}
	bad = v.PaymentSettings
	bad.BIC = "XX"
	if _, err := pe.svc.PutPaymentSettings(ctx, alice, bad); code(err) != "VALIDATION_FAILED" {
		t.Fatalf("BIC invalide accepté : %v", err)
	}
}

func TestMobileMoneyFlow(t *testing.T) {
	pe := payRig(t, true)
	p, url, err := pe.start(t, domain.PayMobileMoney, 45000)
	if err != nil {
		t.Fatal(err)
	}
	if p.Status != domain.PayPending || p.Amount != 45000 || url == nil || *url == "" || p.MerchantTxID == nil || len(*p.MerchantTxID) > 30 {
		t.Fatalf("ouverture : %+v", p)
	}
	if pe.prov.lastPay.SuccessURL != "https://site.example.test/paiement/retour?p="+p.ID || pe.prov.lastPay.FirstName != "Awa" || pe.prov.lastPay.LastName != "Koné" {
		t.Fatalf("paramètres transmis : %+v", pe.prov.lastPay)
	}
	// Double clic : le même paiement est réutilisé, aucun second appel au prestataire.
	p2, url2, err := pe.start(t, domain.PayMobileMoney, 45000)
	if err != nil || p2.ID != p.ID || *url2 != *url || pe.prov.inits != 1 {
		t.Fatalf("réutilisation : %v %+v (inits %d)", err, p2, pe.prov.inits)
	}
	// Notification au mauvais jeton : ignorée.
	pe.prov.set(*p.MerchantTxID, "succeeded")
	if err := pe.svc.HandlePaymentNotification(ctx, "cinetpay", []byte(*p.MerchantTxID+"|faux")); err != nil {
		t.Fatal(err)
	}
	if got, _ := pe.st.QuotePaymentByID(ctx, p.ID, false); got.Status != domain.PayPending {
		t.Fatalf("jeton invalide pris en compte : %s", got.Status)
	}
	// Bon jeton : statut relu chez le prestataire → encaissé, écriture créée, e-mail en file.
	if err := pe.svc.HandlePaymentNotification(ctx, "cinetpay", []byte(*p.MerchantTxID+"|jeton-"+*p.MerchantTxID)); err != nil {
		t.Fatal(err)
	}
	got, _ := pe.st.QuotePaymentByID(ctx, p.ID, false)
	if got.Status != domain.PaySucceeded || got.SettledAt == nil || got.OperationID == nil || got.PayerPhone == nil {
		t.Fatalf("encaissement : %+v", got)
	}
	op, err := pe.s.GetOperation(ctx, *got.OperationID)
	if err != nil || op.Kind != "income" || op.AmountNet != 45000 || op.CategoryID != pe.advances.ID || op.CounterpartyAccountID != pe.mmAcc.ID ||
		op.Status != domain.OpEntryDraft || op.SettlementMode != domain.SettleImmediate || op.CreatedBy != domain.SystemActorID {
		t.Fatalf("opération : %+v %v", op, err)
	}
	if n := confirmedEvents(t, pe); n != 1 {
		t.Fatalf("événements de confirmation : %d", n)
	}
	// Notification répétée : rien de plus.
	_ = pe.svc.HandlePaymentNotification(ctx, "cinetpay", []byte(*p.MerchantTxID+"|jeton-"+*p.MerchantTxID))
	if n := confirmedEvents(t, pe); n != 1 {
		t.Fatalf("notification répétée : %d événements", n)
	}
	// Tout est payé : un nouveau paiement est refusé.
	if _, _, err := pe.start(t, domain.PayMobileMoney, 45000); code(err) != "CONFLICT" {
		t.Fatalf("paiement en double accepté : %v", err)
	}
	// Le devis passe au TOTAL : il reste la différence.
	p3, _, err := pe.svc.StartQuotePayment(ctx, application.StartPaymentInput{RequestID: reqID, QuoteNumber: "DEV-2026-0001", DueKind: domain.DueTotal,
		Method: domain.PayMobileMoney, AmountDue: 100000, CustomerEmail: "client@example.test", CustomerName: "Awa Koné", ReturnURL: "https://site.example.test/r"})
	if err != nil || p3.Amount != 55000 {
		t.Fatalf("solde : %+v %v", p3, err)
	}
}

func TestMobileMoneyLimitsAndOutage(t *testing.T) {
	pe := payRig(t, true)
	if _, _, err := pe.start(t, domain.PayMobileMoney, 2_500_001); code(err) != "CONFLICT" {
		t.Fatalf("plafond : %v", err)
	}
	// Au-delà du plafond, le virement reste possible.
	if p, _, err := pe.start(t, domain.PayBankTransfer, 2_500_001); err != nil || p.Status != domain.PayAwaitingConfirmation {
		t.Fatalf("virement au-delà du plafond : %+v %v", p, err)
	}
	pe2 := payRig(t, true)
	pe2.prov.fail = true
	if _, _, err := pe2.start(t, domain.PayMobileMoney, 1000); code(err) != "PAYMENT_PROVIDER_UNAVAILABLE" {
		t.Fatalf("panne : %v", err)
	}
	// La ligne échouée ne bloque pas un nouvel essai.
	pe2.prov.fail = false
	if p, _, err := pe2.start(t, domain.PayMobileMoney, 1000); err != nil || p.Amount != 1000 {
		t.Fatalf("nouvel essai : %+v %v", p, err)
	}
}

func TestAbandonedThenPaidLater(t *testing.T) {
	pe := payRig(t, true)
	p, _, err := pe.start(t, domain.PayMobileMoney, 30000)
	if err != nil {
		t.Fatal(err)
	}
	pe.now = pe.now.Add(20 * time.Minute)
	// Nouveau départ après 15 min : l'ancien est relu (toujours en attente) puis abandonné ; un nouveau est ouvert.
	p2, _, err := pe.start(t, domain.PayMobileMoney, 30000)
	if err != nil || p2.ID == p.ID {
		t.Fatalf("nouveau paiement : %+v %v", p2, err)
	}
	if old, _ := pe.st.QuotePaymentByID(ctx, p.ID, false); old.Status != domain.PayCancelled {
		t.Fatalf("ancien : %s", old.Status)
	}
	// Le prestataire confirme finalement l'ANCIEN : l'argent reçu fait foi.
	pe.prov.set(*p.MerchantTxID, "succeeded")
	if _, err := pe.svc.CheckQuotePayment(ctx, p.ID); err != nil {
		t.Fatal(err)
	}
	if old, _ := pe.st.QuotePaymentByID(ctx, p.ID, false); old.Status != domain.PaySucceeded {
		t.Fatalf("encaissement tardif : %s", old.Status)
	}
}

func TestBankTransferFlow(t *testing.T) {
	pe := payRig(t, false) // comptabilité NON paramétrée
	p, url, err := pe.start(t, domain.PayBankTransfer, 80000)
	if err != nil || url != nil || p.Status != domain.PayAwaitingConfirmation || p.Amount != 80000 {
		t.Fatalf("déclaration : %+v %v", p, err)
	}
	if _, _, err := pe.start(t, domain.PayBankTransfer, 80000); code(err) != "CONFLICT" {
		t.Fatalf("seconde déclaration : %v", err)
	}
	// Refus puis nouvelle déclaration.
	if _, err := pe.svc.RejectQuotePayment(ctx, bob, p.ID, "non reçu"); err != nil {
		t.Fatal(err)
	}
	p, _, err = pe.start(t, domain.PayBankTransfer, 80000)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pe.svc.ConfirmQuotePayment(ctx, bob, p.ID, "2026-12-31", ""); code(err) != "VALIDATION_FAILED" {
		t.Fatalf("date future : %v", err)
	}
	got, err := pe.svc.ConfirmQuotePayment(ctx, bob, p.ID, "2026-03-14", "relevé du 14")
	if err != nil {
		t.Fatal(err)
	}
	// Encaissé SANS écriture (réglages incomplets) : le paiement n'est pas remis en cause.
	if got.Status != domain.PaySucceeded || got.OperationID != nil || got.DecidedBy == nil || *got.DecidedBy != bob.ID {
		t.Fatalf("confirmation : %+v", got)
	}
	if _, err := pe.svc.RecordQuotePaymentAccounting(ctx, bob, p.ID); code(err) != "VALIDATION_FAILED" {
		t.Fatalf("comptabilité sans réglages : %v", err)
	}
	// Réglages complétés : l'écriture se rattrape, une seule fois.
	v, _ := pe.svc.GetPaymentSettings(ctx)
	set := v.PaymentSettings
	set.DepositCategoryID, set.TotalCategoryID, set.MobileMoneyAccountID, set.BankTransferAccountID, set.JournalID = &pe.advances.ID, &pe.incCat.ID, &pe.mmAcc.ID, &pe.bank.ID, &pe.vt.ID
	if _, err := pe.svc.PutPaymentSettings(ctx, alice, set); err != nil {
		t.Fatal(err)
	}
	a, err := pe.svc.RecordQuotePaymentAccounting(ctx, bob, p.ID)
	if err != nil || a.OperationID == nil {
		t.Fatalf("rattrapage : %+v %v", a, err)
	}
	b, err := pe.svc.RecordQuotePaymentAccounting(ctx, bob, p.ID)
	if err != nil || *b.OperationID != *a.OperationID {
		t.Fatalf("idempotence : %+v %v", b, err)
	}
	op, _ := pe.s.GetOperation(ctx, *a.OperationID)
	if op.OperationDate.Format(domain.DateLayout) != "2026-03-14" || op.CounterpartyAccountID != pe.bank.ID {
		t.Fatalf("opération du virement : %+v", op)
	}
	// Un virement confirmé ne se refuse plus.
	if _, err := pe.svc.RejectQuotePayment(ctx, bob, p.ID, "erreur"); code(err) != "CONFLICT" {
		t.Fatalf("refus après confirmation : %v", err)
	}
}

func TestConcurrentStartsCreateOnePayment(t *testing.T) {
	pe := payRig(t, true)
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, _, _ = pe.start(t, domain.PayBankTransfer, 50000) }()
	}
	wg.Wait()
	list, err := pe.st.QuotePayments(ctx, application.PaymentFilter{RequestID: ptrStr(reqID)}, 100, 0)
	if err != nil || len(list) != 1 {
		t.Fatalf("paiements créés : %d %v", len(list), err)
	}
}

func TestMobileMoneyDisabled(t *testing.T) {
	pe := payRig(t, true)
	v, _ := pe.svc.GetPaymentSettings(ctx)
	set := v.PaymentSettings
	set.MobileMoneyEnabled = false
	if _, err := pe.svc.PutPaymentSettings(ctx, alice, set); err != nil {
		t.Fatal(err)
	}
	if _, _, err := pe.start(t, domain.PayMobileMoney, 1000); code(err) != "CONFLICT" {
		t.Fatalf("Mobile Money désactivé : %v", err)
	}
}
