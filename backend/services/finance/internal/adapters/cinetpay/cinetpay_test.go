package cinetpay

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

// fake : faux CinetPay reproduisant les chemins et les champs du SDK officiel (valeurs factices).
type fake struct {
	logins, payments atomic.Int32
	expireOnce       atomic.Bool
	status           string
	lastBody         map[string]any
}

func (f *fake) handler(t *testing.T) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/oauth/login":
			f.logins.Add(1)
			if body["api_key"] != "sk_test_factice" || body["api_password"] != "mot-de-passe-factice" {
				w.WriteHeader(401)
				_, _ = w.Write([]byte(`{"code":1005,"status":"INVALID_CREDENTIALS","description":"identifiants invalides"}`))
				return
			}
			_, _ = w.Write([]byte(`{"code":200,"status":"OK","access_token":"jeton-factice"}`))
		case r.Header.Get("Authorization") != "Bearer jeton-factice":
			w.WriteHeader(401)
			_, _ = w.Write([]byte(`{"code":1002,"status":"INVALID_TOKEN","description":"jeton invalide"}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/payment":
			if f.expireOnce.CompareAndSwap(true, false) {
				_, _ = w.Write([]byte(`{"code":1003,"status":"EXPIRED_TOKEN","description":"jeton expiré"}`))
				return
			}
			f.payments.Add(1)
			f.lastBody = body
			_, _ = w.Write([]byte(`{"code":200,"status":"OK","payment_token":"pt-1","notify_token":"nt-secret","transaction_id":"CP-123","merchant_transaction_id":"` + body["merchant_transaction_id"].(string) + `","payment_url":"https://checkout.example.test/pay/pt-1"}`))
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/v1/payment/"):
			code := map[string]int{"SUCCESS": 100, "FAILED": 2010, "PENDING": 2002, "EXPIRED": 2003}[f.status]
			_ = json.NewEncoder(w).Encode(map[string]any{"code": code, "status": f.status, "transaction_id": "CP-123",
				"merchant_transaction_id": strings.TrimPrefix(r.URL.Path, "/v1/payment/"), "user": map[string]any{"phone_number": "+2250700000000"}})
		default:
			t.Errorf("appel inattendu : %s %s", r.Method, r.URL.Path)
			w.WriteHeader(404)
		}
	})
}

func newClient(t *testing.T, f *fake) *Client {
	t.Helper()
	srv := httptest.NewServer(f.handler(t))
	t.Cleanup(srv.Close)
	c, err := New(Config{APIKey: "sk_test_factice", APIPassword: "mot-de-passe-factice", BaseURL: srv.URL})
	if err != nil || c == nil {
		t.Fatalf("New : %v", err)
	}
	return c
}

func payment() Payment {
	return Payment{MerchantTxID: "FFQ0123456789ABCDEF", Currency: "XOF", Lang: "fr", Designation: "Devis DEV-1 - acompte", Amount: 45000,
		Email: "client@example.test", FirstName: "Awa", LastName: "Koné", Phone: "07 00 00 00 00",
		SuccessURL: "https://site.example.test/paiement/retour?p=1", FailedURL: "https://site.example.test/paiement/retour?p=1",
		NotifyURL: "https://api.example.test/v1/webhooks/payments/cinetpay"}
}

func TestInitializeAndStatus(t *testing.T) {
	f := &fake{status: "SUCCESS"}
	c := newClient(t, f)
	in, err := c.Initialize(context.Background(), payment())
	if err != nil {
		t.Fatal(err)
	}
	if in.PaymentURL != "https://checkout.example.test/pay/pt-1" || in.NotifyToken != "nt-secret" || in.ProviderTxID != "CP-123" {
		t.Fatalf("initialisation : %+v", in)
	}
	if f.lastBody["channel"] != "PUSH" || f.lastBody["amount"].(float64) != 45000 || f.lastBody["currency"] != "XOF" {
		t.Fatalf("corps envoyé : %v", f.lastBody)
	}
	if _, sent := f.lastBody["client_phone_number"]; sent {
		t.Fatal("un numéro mal formé ne doit pas être transmis")
	}
	st, err := c.Status(context.Background(), "FFQ0123456789ABCDEF")
	if err != nil || st.Status != StatusSucceeded || st.PayerPhone != "+2250700000000" {
		t.Fatalf("statut : %+v %v", st, err)
	}
	// Le jeton est réutilisé (une seule authentification).
	if f.logins.Load() != 1 {
		t.Fatalf("authentifications : %d", f.logins.Load())
	}
}

func TestStatusMapping(t *testing.T) {
	for label, want := range map[string]string{"SUCCESS": StatusSucceeded, "FAILED": StatusFailed, "EXPIRED": StatusExpired, "PENDING": StatusPending} {
		f := &fake{status: label}
		st, err := newClient(t, f).Status(context.Background(), "X")
		if err != nil || st.Status != want {
			t.Fatalf("%s → %+v %v", label, st, err)
		}
	}
}

func TestExpiredTokenIsRefreshedOnce(t *testing.T) {
	f := &fake{}
	f.expireOnce.Store(true)
	c := newClient(t, f)
	if _, err := c.Initialize(context.Background(), payment()); err != nil {
		t.Fatal(err)
	}
	if f.logins.Load() != 2 || f.payments.Load() != 1 {
		t.Fatalf("connexions %d, paiements %d", f.logins.Load(), f.payments.Load())
	}
}

func TestBadCredentialsDoNotLeak(t *testing.T) {
	srv := httptest.NewServer((&fake{}).handler(t))
	defer srv.Close()
	c, _ := New(Config{APIKey: "sk_test_autre", APIPassword: "secret-a-ne-pas-afficher", BaseURL: srv.URL})
	_, err := c.Initialize(context.Background(), payment())
	if err == nil || strings.Contains(err.Error(), "secret-a-ne-pas-afficher") || strings.Contains(err.Error(), "sk_test_autre") {
		t.Fatalf("erreur : %v", err)
	}
}

func TestValidation(t *testing.T) {
	c := newClient(t, &fake{})
	for name, mut := range map[string]func(*Payment){
		"montant trop élevé": func(p *Payment) { p.Amount = 2_500_001 },
		"montant trop bas":   func(p *Payment) { p.Amount = 99 },
		"identifiant long":   func(p *Payment) { p.MerchantTxID = strings.Repeat("A", 31) },
		"adresse trop longue": func(p *Payment) {
			p.NotifyURL = "https://api.example.test/" + strings.Repeat("a", 100)
		},
	} {
		p := payment()
		mut(&p)
		if _, err := c.Initialize(context.Background(), p); err == nil {
			t.Errorf("%s : accepté", name)
		}
	}
}

func TestParseNotification(t *testing.T) {
	n, err := ParseNotification([]byte(`{"notify_token":"nt","merchant_transaction_id":"M1","transaction_id":"CP-9","user":{"name":"A"}}`))
	if err != nil || n.NotifyToken != "nt" || n.MerchantTxID != "M1" || n.ProviderTxID != "CP-9" {
		t.Fatalf("%+v %v", n, err)
	}
	for _, b := range []string{``, `{}`, `pas du json`, `{"notify_token":"nt","transaction_id":"x"}`} {
		if _, err := ParseNotification([]byte(b)); err == nil {
			t.Errorf("accepté : %q", b)
		}
	}
}

func TestNewWithoutKeysIsDisabled(t *testing.T) {
	c, err := New(Config{})
	if c != nil || err != nil {
		t.Fatal("sans clés : ni client ni erreur")
	}
	if _, err := New(Config{APIKey: "inconnue", APIPassword: "x"}); err == nil {
		t.Fatal("clé sans préfixe : erreur attendue")
	}
	c, _ = New(Config{APIKey: "sk_live_x", APIPassword: "y"})
	if c.base != ProductionBaseURL || c.Sandbox() {
		t.Fatal("sk_live_ → production")
	}
}
