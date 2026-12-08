package resendhook

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/theb20/FILTER/backend/services/notification/internal/application"
)

// Secret de test : chaîne factice, de la forme attendue. Aucun secret réel ne figure dans les tests.
const testSecret = "whsec_c2VjcmV0LWRlLXRlc3Qtc2V1bGVtZW50"

func quietLog() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

// Vecteur publié par Svix (documentation « Verifying Webhooks Manually »). Il valide la mécanique complète :
// quel contenu est signé, dans quel ordre, et comment la clé est décodée. Une erreur sur l'un des trois
// rendrait l'endpoint ouvert à tous.
func TestSignatureMatchesThePublishedVector(t *testing.T) {
	v, err := NewVerifier("whsec_plJ3nmyCDGBKInavdOK15jsl")
	if err != nil {
		t.Fatalf("secret refusé : %v", err)
	}
	const (
		id   = "msg_loFOjxBNrRLzqYUf"
		ts   = "1731705121"
		sig  = "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0="
		body = `{"event_type":"ping","data":{"success":true}}`
	)
	// L'horloge est figée au moment du vecteur : la tolérance est éprouvée par un autre test.
	v.now = func() time.Time { return time.Unix(1731705121, 0) }
	if err := v.Verify(id, ts, sig, []byte(body)); err != nil {
		t.Fatalf("le vecteur publié devrait être accepté : %v", err)
	}
	// Un seul octet de différence dans le corps doit suffire à refuser.
	if err := v.Verify(id, ts, sig, []byte(body+" ")); !errors.Is(err, ErrBadSignature) {
		t.Fatalf("corps modifié : attendu ErrBadSignature, obtenu %v", err)
	}
}

// sign fabrique les en-têtes d'une notification authentique.
func sign(t *testing.T, secret, id string, at time.Time, body string) (string, string, string) {
	t.Helper()
	_, b64, _ := strings.Cut(secret, "_")
	key, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		t.Fatal(err)
	}
	ts := strconv.FormatInt(at.Unix(), 10)
	mac := hmac.New(sha256.New, key)
	fmt.Fprintf(mac, "%s.%s.%s", id, ts, body)
	return id, ts, "v1," + base64.StdEncoding.EncodeToString(mac.Sum(nil))
}

func TestVerifierRejectsReplaysAndForgeries(t *testing.T) {
	v, err := NewVerifier(testSecret)
	if err != nil {
		t.Fatal(err)
	}
	const body = `{"type":"email.bounced"}`
	now := time.Now()

	id, ts, sig := sign(t, testSecret, "msg_1", now, body)
	if err := v.Verify(id, ts, sig, []byte(body)); err != nil {
		t.Fatalf("notification authentique refusée : %v", err)
	}
	// Rejeu : la signature est valable, mais l'horodatage est vieux. Sans ce contrôle, une notification
	// interceptée resterait rejouable indéfiniment.
	oid, ots, osig := sign(t, testSecret, "msg_2", now.Add(-Tolerance-time.Minute), body)
	if err := v.Verify(oid, ots, osig, []byte(body)); !errors.Is(err, ErrStaleMessage) {
		t.Errorf("rejeu ancien : attendu ErrStaleMessage, obtenu %v", err)
	}
	// Horodatage dans le futur : tout aussi suspect.
	fid, fts, fsig := sign(t, testSecret, "msg_3", now.Add(Tolerance+time.Minute), body)
	if err := v.Verify(fid, fts, fsig, []byte(body)); !errors.Is(err, ErrStaleMessage) {
		t.Errorf("horodatage futur : attendu ErrStaleMessage, obtenu %v", err)
	}
	// Signature d'un AUTRE secret.
	const other = "whsec_YXV0cmUtc2VjcmV0LWRlLXRlc3Q="
	xid, xts, xsig := sign(t, other, "msg_4", now, body)
	if err := v.Verify(xid, xts, xsig, []byte(body)); !errors.Is(err, ErrBadSignature) {
		t.Errorf("autre secret : attendu ErrBadSignature, obtenu %v", err)
	}
	// L'identifiant entre dans le contenu signé : le changer invalide.
	if err := v.Verify("msg_autre", ts, sig, []byte(body)); !errors.Is(err, ErrBadSignature) {
		t.Errorf("identifiant modifié : attendu ErrBadSignature, obtenu %v", err)
	}
	// En-têtes absents.
	if err := v.Verify("", ts, sig, []byte(body)); !errors.Is(err, ErrNoSignature) {
		t.Errorf("en-tête absent : attendu ErrNoSignature, obtenu %v", err)
	}
	// Une version inconnue seule ne suffit pas.
	if err := v.Verify(id, ts, "v2,"+strings.TrimPrefix(sig, "v1,"), []byte(body)); !errors.Is(err, ErrBadSignature) {
		t.Errorf("version inconnue seule : attendu ErrBadSignature, obtenu %v", err)
	}
	// Rotation de secret : plusieurs signatures, une seule bonne.
	if err := v.Verify(id, ts, "v1,AAAA "+sig, []byte(body)); err != nil {
		t.Errorf("rotation de secret : la bonne signature devrait suffire, obtenu %v", err)
	}
}

func TestNewVerifierRefusesAnUnusableSecret(t *testing.T) {
	for _, s := range []string{"", "   ", "whsec_", "whsec_pas du base64 !"} {
		if _, err := NewVerifier(s); !errors.Is(err, ErrSecretInvalid) {
			t.Errorf("secret %q : attendu ErrSecretInvalid, obtenu %v", s, err)
		}
	}
}

type blockerSpy struct {
	calls []string
	err   error
}

func (b *blockerSpy) Block(_ context.Context, email, reason, detail string) error {
	if b.err != nil {
		return b.err
	}
	b.calls = append(b.calls, email+"/"+reason+"/"+detail)
	return nil
}

// post envoie une notification signée au gestionnaire et rend la réponse.
func post(t *testing.T, h http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	id, ts, sig := sign(t, testSecret, "msg_"+t.Name(), time.Now(), body)
	r := httptest.NewRequest(http.MethodPost, "/webhooks/resend", strings.NewReader(body))
	r.Header.Set("Svix-Id", id)
	r.Header.Set("Svix-Timestamp", ts)
	r.Header.Set("Svix-Signature", sig)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestOnlyPermanentBouncesAndComplaintsBlock(t *testing.T) {
	cases := []struct {
		name, body string
		blocked    bool
	}{
		{"rebond permanent", `{"type":"email.bounced","data":{"to":["Mort@Exemple.be"],"bounce":{"type":"Permanent","subType":"Suppressed","message":"mailbox unavailable"}}}`, true},
		{"rebond passager", `{"type":"email.bounced","data":{"to":["plein@exemple.be"],"bounce":{"type":"Temporary","subType":"MailboxFull","message":"over quota"}}}`, false},
		{"rebond de gravité inconnue", `{"type":"email.bounced","data":{"to":["doute@exemple.be"],"bounce":{"type":"Chose","message":"?"}}}`, false},
		{"gravité absente", `{"type":"email.bounced","data":{"to":["vide@exemple.be"]}}`, false},
		{"plainte", `{"type":"email.complained","data":{"to":["fache@exemple.be"]}}`, true},
		{"livraison", `{"type":"email.delivered","data":{"to":["ok@exemple.be"]}}`, false},
		{"ouverture", `{"type":"email.opened","data":{"to":["ok@exemple.be"]}}`, false},
		{"retard de livraison", `{"type":"email.delivery_delayed","data":{"to":["ok@exemple.be"]}}`, false},
		{"sans destinataire", `{"type":"email.complained","data":{"to":[]}}`, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			v, err := NewVerifier(testSecret)
			if err != nil {
				t.Fatal(err)
			}
			spy := &blockerSpy{}
			h := Handler(v, application.Deliverability{Blocker: spy, Log: quietLog()}, quietLog())
			if w := post(t, h, c.body); w.Code != http.StatusNoContent {
				t.Fatalf("code %d, attendu 204 (corps : %s)", w.Code, w.Body.String())
			}
			if got := len(spy.calls) == 1; got != c.blocked {
				t.Fatalf("blocage = %v, attendu %v (appels : %v)", got, c.blocked, spy.calls)
			}
		})
	}
}

// L'adresse est normalisée en minuscules avant d'entrer dans la liste : « Mort@Exemple.be » et
// « mort@exemple.be » sont la même boîte, et la lecture compare en minuscules.
func TestBlockedAddressIsNormalised(t *testing.T) {
	v, _ := NewVerifier(testSecret)
	spy := &blockerSpy{}
	h := Handler(v, application.Deliverability{Blocker: spy, Log: quietLog()}, quietLog())
	post(t, h, `{"type":"email.bounced","data":{"to":["Mort@Exemple.BE"],"bounce":{"type":"permanent","subType":"Suppressed","message":"gone"}}}`)
	if len(spy.calls) != 1 || !strings.HasPrefix(spy.calls[0], "mort@exemple.be/bounce/") {
		t.Fatalf("appel inattendu : %v", spy.calls)
	}
	if !strings.Contains(spy.calls[0], "Suppressed") {
		t.Errorf("le diagnostic du fournisseur devrait être conservé : %v", spy.calls)
	}
}

// Une notification non signée ne doit RIEN pouvoir provoquer : sans ce refus, n'importe qui bloquerait
// l'adresse de n'importe qui, et la couperait de la récupération de son compte.
func TestUnsignedNotificationChangesNothing(t *testing.T) {
	v, _ := NewVerifier(testSecret)
	spy := &blockerSpy{}
	h := Handler(v, application.Deliverability{Blocker: spy, Log: quietLog()}, quietLog())
	body := `{"type":"email.complained","data":{"to":["victime@exemple.be"]}}`
	r := httptest.NewRequest(http.MethodPost, "/webhooks/resend", strings.NewReader(body))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("code %d, attendu 401", w.Code)
	}
	if len(spy.calls) != 0 {
		t.Fatalf("une notification non signée a provoqué un blocage : %v", spy.calls)
	}
}

// La base indisponible doit donner 503 : le fournisseur rejoue. Un 2xx perdrait le rebond pour toujours.
func TestDatabaseFailureAsksForARetry(t *testing.T) {
	v, _ := NewVerifier(testSecret)
	spy := &blockerSpy{err: errors.New("base injoignable")}
	h := Handler(v, application.Deliverability{Blocker: spy, Log: quietLog()}, quietLog())
	w := post(t, h, `{"type":"email.complained","data":{"to":["fache@exemple.be"]}}`)
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("code %d, attendu 503", w.Code)
	}
}

func TestMalformedBodyIsRefused(t *testing.T) {
	v, _ := NewVerifier(testSecret)
	h := Handler(v, application.Deliverability{Blocker: &blockerSpy{}, Log: quietLog()}, quietLog())
	if w := post(t, h, `{ceci n'est pas du JSON`); w.Code != http.StatusBadRequest {
		t.Fatalf("code %d, attendu 400", w.Code)
	}
}

func TestOnlyPostIsAccepted(t *testing.T) {
	v, _ := NewVerifier(testSecret)
	h := Handler(v, application.Deliverability{Blocker: &blockerSpy{}, Log: quietLog()}, quietLog())
	r := httptest.NewRequest(http.MethodGet, "/webhooks/resend", nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("code %d, attendu 405", w.Code)
	}
}
