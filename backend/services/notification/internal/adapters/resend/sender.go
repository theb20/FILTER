// Package resend remet les messages à l'API Resend. Il ne décide RIEN : ni destinataire, ni contenu, ni langue.
package resend

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/theb20/FILTER/backend/services/notification/internal/application"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

// Sender : la clé d'API est lue dans l'ENVIRONNEMENT et n'est jamais journalisée, ni écrite dans un fichier,
// ni passée en argument de commande.
type Sender struct {
	APIKey  string // obligatoire
	From    string // expéditeur ; son DOMAINE doit être vérifié chez Resend
	ReplyTo string
	BaseURL string
	Client  *http.Client
}

var _ application.Sender = (*Sender)(nil)

func New(s Sender) (*Sender, error) {
	if s.APIKey == "" {
		return nil, fmt.Errorf("resend : RESEND_API_KEY est obligatoire")
	}
	if s.From == "" {
		return nil, fmt.Errorf("resend : MAIL_FROM est obligatoire (expéditeur vérifié chez Resend)")
	}
	if s.BaseURL == "" {
		s.BaseURL = "https://api.resend.com"
	}
	if s.Client == nil {
		s.Client = &http.Client{Timeout: 15 * time.Second}
	}
	return &s, nil
}

type request struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	HTML    string   `json:"html"`
	Text    string   `json:"text"`
	ReplyTo string   `json:"reply_to,omitempty"`
}

// ErrPermanent : le message ne sera JAMAIS accepté (adresse invalide, expéditeur non vérifié…). L'appelant
// acquitte au lieu de rejouer : bloquer la file sur un message impossible à délivrer retarde tous les suivants.
type ErrPermanent struct {
	Status int
	Detail string
}

func (e *ErrPermanent) Error() string {
	return fmt.Sprintf("resend a refusé le message (%d) : %s", e.Status, e.Detail)
}

// Permanent : voir application.Permanent. Le moteur acquitte au lieu de rejouer.
func (e *ErrPermanent) Permanent() bool { return true }

// Send poste le message. 2xx = envoyé. 429 et 5xx = incident passager, l'erreur remonte pour un REJEU.
// Les autres 4xx rendent *ErrPermanent.
func (s *Sender) Send(ctx context.Context, m domain.Message, html, text string) error {
	body, err := json.Marshal(request{
		From: s.From, To: []string{m.To}, Subject: m.Subject, HTML: html, Text: text, ReplyTo: s.ReplyTo,
	})
	if err != nil {
		return &ErrPermanent{Status: 0, Detail: "message non sérialisable"}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimSuffix(s.BaseURL, "/")+"/emails", bytes.NewReader(body))
	if err != nil {
		return &ErrPermanent{Status: 0, Detail: err.Error()}
	}
	req.Header.Set("Authorization", "Bearer "+s.APIKey)
	req.Header.Set("Content-Type", "application/json")
	// Clé d'idempotence : un rejeu du même message n'envoie pas un second e-mail.
	if k := application.MessageID(ctx); k != "" {
		req.Header.Set("Idempotency-Key", k)
	}
	res, err := s.Client.Do(req)
	if err != nil {
		return fmt.Errorf("appel à Resend : %w", err) // réseau : rejeu
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode >= 200 && res.StatusCode < 300:
		return nil
	case res.StatusCode == http.StatusConflict:
		// La clé d'idempotence a déjà servi : ce message est DÉJÀ PARTI. Ne pas le renvoyer, et ne pas
		// signaler un échec — c'est exactement ce que la clé d'idempotence est censée produire.
		return application.ErrAlreadySent
	case res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		return fmt.Errorf("resend a répondu %d (rejeu)", res.StatusCode)
	default:
		return &ErrPermanent{Status: res.StatusCode, Detail: detail(res.Body)}
	}
}

// detail lit le champ `message` de l'erreur Resend, sans jamais dépasser quelques kilo-octets. Ce corps décrit
// le problème sans reprendre le contenu du message : il peut être journalisé.
func detail(r io.Reader) string {
	raw, err := io.ReadAll(io.LimitReader(r, 4096))
	if err != nil {
		return ""
	}
	var e struct {
		Message string `json:"message"`
		Name    string `json:"name"`
	}
	if json.Unmarshal(raw, &e) == nil && e.Message != "" {
		return e.Message
	}
	return strings.TrimSpace(string(raw))
}
