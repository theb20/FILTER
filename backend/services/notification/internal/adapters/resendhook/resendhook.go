package resendhook

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/theb20/FILTER/backend/services/notification/internal/application"
)

// MaxBody : taille maximale acceptée. Une notification fait quelques kilo-octets ; la borne évite qu'un corps
// démesuré occupe la mémoire du service.
const MaxBody = 1 << 20 // 1 Mio

// payload est la forme de la notification. Seuls les champs dont la DÉCISION dépend sont lus : tout le reste
// de la charge utile est ignoré, pour que l'ajout d'un champ par le fournisseur ne casse rien.
type payload struct {
	Type string `json:"type"`
	Data struct {
		To     []string `json:"to"`
		Bounce struct {
			Type    string `json:"type"`    // « Permanent », « Temporary »…
			SubType string `json:"subType"` // précision du fournisseur, journalisée
			Message string `json:"message"`
		} `json:"bounce"`
	} `json:"data"`
}

// Handler rend le gestionnaire HTTP des notifications. Il répond :
//
//	204  notification authentique, traitée (y compris quand elle ne change rien)
//	400  corps illisible
//	401  signature absente, invalide, ou horodatage hors tolérance
//	503  la base n'a pas répondu : le fournisseur REJOUERA
//
// Toute réponse 2xx vaut acquittement : il ne faut la donner qu'une fois la décision ENREGISTRÉE, sinon un
// rebond permanent serait perdu.
func Handler(v *Verifier, d application.Deliverability, log *slog.Logger) http.Handler {
	if log == nil {
		log = slog.Default()
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			http.Error(w, "méthode non autorisée", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBody))
		if err != nil {
			http.Error(w, "corps illisible", http.StatusBadRequest)
			return
		}
		id, ts, sig := headers(r)
		// La signature est vérifiée AVANT de lire le contenu : rien de ce qui n'est pas authentique ne doit
		// influencer une décision, ni même un journal.
		if err := v.Verify(id, ts, sig, body); err != nil {
			// Le motif reste dans le journal du service, jamais dans la réponse : la détailler à l'appelant
			// l'aiderait à régler son attaque.
			log.Warn("notification refusée", "err", err.Error(), "remote", r.Header.Get("X-Forwarded-For"))
			http.Error(w, "signature invalide", http.StatusUnauthorized)
			return
		}
		var p payload
		if err := json.Unmarshal(body, &p); err != nil {
			log.Warn("notification authentique mais illisible", "err", err.Error())
			http.Error(w, "corps illisible", http.StatusBadRequest)
			return
		}
		notice := application.Notice{
			Type:     p.Type,
			Email:    first(p.Data.To),
			Severity: p.Data.Bounce.Type,
			Detail:   detail(p),
		}
		if _, err := d.Apply(r.Context(), notice); err != nil {
			// 503 et non 500 : le fournisseur doit rejouer. Perdre un rebond permanent, c'est continuer
			// d'écrire à une adresse morte.
			log.Error("avis de délivrabilité non enregistré", "type", p.Type, "err", err.Error())
			http.Error(w, "indisponible", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

// headers rend les trois en-têtes de signature. Resend signe avec le préfixe « svix- » ; le préfixe
// « webhook- » est la variante en marque blanche du même schéma.
func headers(r *http.Request) (id, timestamp, signature string) {
	get := func(a, b string) string {
		if v := r.Header.Get(a); v != "" {
			return v
		}
		return r.Header.Get(b)
	}
	return get("Svix-Id", "Webhook-Id"), get("Svix-Timestamp", "Webhook-Timestamp"), get("Svix-Signature", "Webhook-Signature")
}

func first(s []string) string {
	if len(s) == 0 {
		return ""
	}
	return s[0]
}

// detail compose un diagnostic court. Le message du fournisseur décrit le REFUS, pas le contenu de l'e-mail :
// il peut être conservé et montré dans le backoffice.
func detail(p payload) string {
	parts := make([]string, 0, 3)
	for _, s := range []string{p.Data.Bounce.Type, p.Data.Bounce.SubType, p.Data.Bounce.Message} {
		if s = strings.TrimSpace(s); s != "" {
			parts = append(parts, s)
		}
	}
	d := strings.Join(parts, " · ")
	if len(d) > 500 {
		d = d[:500]
	}
	if d == "" {
		return p.Type
	}
	return d
}

// ErrDisabled : le secret manque, l'endpoint ne doit pas être publié.
var ErrDisabled = errors.New("RESEND_WEBHOOK_SECRET absent : notifications du fournisseur non acceptées")
