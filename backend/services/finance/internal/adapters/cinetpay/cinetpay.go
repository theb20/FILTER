// Package cinetpay : adaptateur du prestataire de paiement CinetPay, API v1 (2026).
//
// Référence : SDK Go OFFICIEL github.com/cinetpay/cinetpay-go (config.go, auth.go, payment.go, webhook.go,
// constants.go, validation.go, http.go ; lu le 7 déc. 2026). L'ancienne API « checkout v2 »
// (api-checkout.cinetpay.com) ne répond plus et n'est pas utilisée.
//
//   - Authentification : POST /v1/oauth/login {api_key, api_password} → access_token (≈ 24 h ; mis en cache 23 h).
//   - Paiement : POST /v1/payment (Bearer) → payment_url, payment_token, notify_token, transaction_id.
//   - Statut : GET /v1/payment/{merchant_transaction_id} (Bearer) → code, status (SUCCESS, FAILED, …).
//   - Notification : POST JSON {notify_token, merchant_transaction_id, transaction_id, user} vers notify_url. Elle
//     ne porte PAS le statut : on compare le jeton à celui reçu à l'initialisation, puis on relit le statut.
//   - Environnement : clés sk_test_ → https://api.cinetpay.net (bac à sable) ; sk_live_ → https://api.cinetpay.co.
//
// Ce paquet n'importe pas le SDK (aucune dépendance de plus, comportement entièrement testé ici) ; il en reprend les
// chemins, les champs et les codes à l'identique.
package cinetpay

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

var phoneRe = regexp.MustCompile(`^\+\d{8,15}$`)

const (
	SandboxBaseURL    = "https://api.cinetpay.net"
	ProductionBaseURL = "https://api.cinetpay.co"
	tokenTTL          = 23 * time.Hour
)

// Codes de l'API (constants.go du SDK).
const (
	codeOK           = 200
	codeSuccess      = 100
	codeInitiated    = 2001
	codePending      = 2002
	codeExpiredToken = 1003
)

type Config struct {
	APIKey, APIPassword string
	Country             string // ISO 3166-1 alpha-2 ; CI par défaut
	BaseURL             string // vide = déduite du préfixe de la clé
	HTTP                *http.Client
	Now                 func() time.Time
}

type Client struct {
	cfg  Config
	base string
	mu   sync.Mutex
	tok  string
	exp  time.Time
}

// New : nil si les clés sont absentes (le Mobile Money reste alors indisponible).
func New(c Config) (*Client, error) {
	if c.APIKey == "" || c.APIPassword == "" {
		return nil, nil
	}
	base := strings.TrimRight(c.BaseURL, "/")
	if base == "" {
		switch {
		case strings.HasPrefix(c.APIKey, "sk_test_"):
			base = SandboxBaseURL
		case strings.HasPrefix(c.APIKey, "sk_live_"):
			base = ProductionBaseURL
		default:
			return nil, errors.New("cinetpay : clé d'API sans préfixe sk_test_ ni sk_live_ (indiquez CINETPAY_BASE_URL)")
		}
	}
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "https" && u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1") {
		return nil, errors.New("cinetpay : l'adresse de l'API doit être en HTTPS")
	}
	if c.Country == "" {
		c.Country = "CI"
	}
	if c.HTTP == nil {
		c.HTTP = &http.Client{Timeout: 30 * time.Second}
	}
	if c.Now == nil {
		c.Now = time.Now
	}
	return &Client{cfg: c, base: base}, nil
}

func (c *Client) Name() string  { return "cinetpay" }
func (c *Client) Sandbox() bool { return strings.HasPrefix(c.cfg.APIKey, "sk_test_") }

// APIError : erreur renvoyée par CinetPay. Le message ne contient jamais les clés.
type APIError struct {
	HTTP        int
	Code        int
	Status      string
	Description string
}

func (e *APIError) Error() string {
	return fmt.Sprintf("cinetpay : HTTP %d, code %d %s : %s", e.HTTP, e.Code, e.Status, e.Description)
}

func (c *Client) token(ctx context.Context, force bool) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !force && c.tok != "" && c.cfg.Now().Before(c.exp) {
		return c.tok, nil
	}
	data, err := c.do(ctx, http.MethodPost, "/v1/oauth/login", map[string]any{"api_key": c.cfg.APIKey, "api_password": c.cfg.APIPassword}, "")
	if err != nil {
		var ae *APIError
		if errors.As(err, &ae) {
			return "", fmt.Errorf("cinetpay : authentification refusée (code %d %s)", ae.Code, ae.Status)
		}
		return "", errors.New("cinetpay : authentification impossible")
	}
	t, _ := data["access_token"].(string)
	if t == "" {
		return "", errors.New("cinetpay : authentification sans access_token")
	}
	c.tok, c.exp = t, c.cfg.Now().Add(tokenTTL)
	return t, nil
}

// call : requête authentifiée ; un jeton expiré (code 1003) est renouvelé une fois.
func (c *Client) call(ctx context.Context, method, path string, body any) (map[string]any, error) {
	t, err := c.token(ctx, false)
	if err != nil {
		return nil, err
	}
	data, err := c.do(ctx, method, path, body, t)
	var ae *APIError
	if errors.As(err, &ae) && ae.Code == codeExpiredToken {
		if t, err = c.token(ctx, true); err != nil {
			return nil, err
		}
		return c.do(ctx, method, path, body, t)
	}
	return data, err
}

func (c *Client) do(ctx context.Context, method, path string, body any, bearer string) (map[string]any, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, rd)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	res, err := c.cfg.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("cinetpay : %s %s injoignable", method, path)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("cinetpay : réponse illisible (%s %s)", method, path)
	}
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, fmt.Errorf("cinetpay : réponse non JSON (%s %s, HTTP %d)", method, path, res.StatusCode)
	}
	// Même règle que http.go du SDK : erreur si HTTP ≥ 400, ou si le code n'est ni 200, 100, 2001 ni 2002 et que
	// la réponse porte une description.
	code, hasCode := toInt(data["code"])
	if res.StatusCode >= 400 || (hasCode && code != codeOK && code != codeSuccess && code != codeInitiated && code != codePending) {
		if _, hasDesc := data["description"]; hasDesc || res.StatusCode >= 400 {
			return nil, &APIError{HTTP: res.StatusCode, Code: code, Status: str(data, "status"), Description: str(data, "description")}
		}
	}
	return data, nil
}

// Payment : paramètres d'un paiement par la page hébergée de CinetPay.
type Payment struct {
	MerchantTxID, Currency, Lang, Designation string
	Amount                                    int64
	Email, FirstName, LastName, Phone         string
	SuccessURL, FailedURL, NotifyURL          string
}

type Init struct{ ProviderTxID, PaymentURL, NotifyToken string }

// Initialize ouvre le paiement. Canal PUSH, sans opérateur imposé : la page CinetPay propose tous les moyens du pays
// (Orange Money, MTN, Moov, Wave en Côte d'Ivoire).
func (c *Client) Initialize(ctx context.Context, p Payment) (*Init, error) {
	if err := validate(p); err != nil {
		return nil, err
	}
	body := map[string]any{
		"currency": p.Currency, "merchant_transaction_id": p.MerchantTxID, "amount": p.Amount, "lang": p.Lang,
		"designation": p.Designation, "client_email": p.Email, "client_first_name": p.FirstName, "client_last_name": p.LastName,
		"success_url": p.SuccessURL, "failed_url": p.FailedURL, "notify_url": p.NotifyURL, "channel": "PUSH",
	}
	// Numéro au format international seulement (validation.go du SDK) ; sinon le client le saisit sur la page.
	if phoneRe.MatchString(p.Phone) {
		body["client_phone_number"] = p.Phone
	}
	data, err := c.call(ctx, http.MethodPost, "/v1/payment", body)
	if err != nil {
		return nil, err
	}
	in := &Init{ProviderTxID: str(data, "transaction_id"), PaymentURL: str(data, "payment_url"), NotifyToken: str(data, "notify_token")}
	if in.PaymentURL == "" || in.NotifyToken == "" {
		return nil, errors.New("cinetpay : réponse d'initialisation incomplète (payment_url ou notify_token absent)")
	}
	return in, nil
}

// Statuts normalisés renvoyés par Status.
const (
	StatusSucceeded = "succeeded"
	StatusFailed    = "failed"
	StatusExpired   = "expired"
	StatusPending   = "pending"
)

type Status struct {
	Status        string // succeeded | failed | expired | pending
	ProviderCode  int
	ProviderLabel string
	ProviderTxID  string
	PayerPhone    string
}

// Status relit le statut FAISANT FOI auprès de CinetPay. Finaux selon le SDK : SUCCESS, FAILED, TRANSACTION_EXIST,
// INSUFFICIENT_BALANCE ; EXPIRED est traité comme un abandon. Tout le reste (INITIATED, PENDING, erreurs d'OTP…)
// laisse le paiement ouvert : le client peut encore le terminer sur la page CinetPay.
func (c *Client) Status(ctx context.Context, merchantTxID string) (*Status, error) {
	data, err := c.call(ctx, http.MethodGet, "/v1/payment/"+url.PathEscape(merchantTxID), nil)
	if err != nil {
		return nil, err
	}
	st := &Status{ProviderLabel: str(data, "status"), ProviderTxID: str(data, "transaction_id")}
	st.ProviderCode, _ = toInt(data["code"])
	if u, ok := data["user"].(map[string]any); ok {
		st.PayerPhone = str(u, "phone_number")
	}
	switch st.ProviderLabel {
	case "SUCCESS":
		st.Status = StatusSucceeded
	case "FAILED", "INSUFFICIENT_BALANCE", "TRANSACTION_EXIST":
		st.Status = StatusFailed
	case "EXPIRED":
		st.Status = StatusExpired
	default:
		st.Status = StatusPending
	}
	return st, nil
}

// Notification : champs utiles du corps posté par CinetPay (webhook.go du SDK).
type Notification struct{ NotifyToken, MerchantTxID, ProviderTxID string }

func ParseNotification(body []byte) (*Notification, error) {
	var data map[string]any
	if len(body) == 0 || json.Unmarshal(body, &data) != nil {
		return nil, errors.New("cinetpay : notification illisible")
	}
	n := &Notification{NotifyToken: str(data, "notify_token"), MerchantTxID: str(data, "merchant_transaction_id"), ProviderTxID: str(data, "transaction_id")}
	if n.NotifyToken == "" || n.ProviderTxID == "" || n.MerchantTxID == "" {
		return nil, errors.New("cinetpay : notification incomplète")
	}
	return n, nil
}

// validate : mêmes bornes que validation.go du SDK, vérifiées AVANT l'appel (message clair, aucun aller-retour).
func validate(p Payment) error {
	switch {
	case p.Currency != "XOF" && p.Currency != "XAF" && p.Currency != "GNF" && p.Currency != "CDF" && p.Currency != "USD":
		return fmt.Errorf("cinetpay : devise %q non prise en charge", p.Currency)
	case len(p.MerchantTxID) < 1 || len(p.MerchantTxID) > 30:
		return errors.New("cinetpay : identifiant de transaction de 1 à 30 caractères")
	case p.Amount < 100 || p.Amount > 2_500_000:
		return fmt.Errorf("cinetpay : montant hors limites (100 à 2 500 000) : %d", p.Amount)
	case p.Lang != "fr" && p.Lang != "en":
		return errors.New("cinetpay : langue fr ou en")
	case len(p.Designation) < 1 || len(p.Designation) > 255:
		return errors.New("cinetpay : libellé de 1 à 255 caractères")
	case !strings.Contains(p.Email, "@"):
		return errors.New("cinetpay : adresse e-mail du client invalide")
	case len(p.FirstName) < 2 || len(p.FirstName) > 255 || len(p.LastName) < 2 || len(p.LastName) > 255:
		return errors.New("cinetpay : prénom et nom de 2 à 255 caractères")
	}
	for _, u := range []string{p.SuccessURL, p.FailedURL, p.NotifyURL} {
		if len(u) > 120 || !(strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://")) {
			return fmt.Errorf("cinetpay : adresse de retour ou de notification invalide (120 caractères au plus) : %q", u)
		}
	}
	return nil
}

func str(m map[string]any, k string) string {
	switch v := m[k].(type) {
	case string:
		return v
	case float64:
		return fmt.Sprintf("%.0f", v)
	}
	return ""
}

func toInt(v any) (int, bool) {
	switch n := v.(type) {
	case float64:
		return int(n), true
	case int:
		return n, true
	case string:
		var i int
		if _, err := fmt.Sscanf(n, "%d", &i); err == nil {
			return i, true
		}
	}
	return 0, false
}
