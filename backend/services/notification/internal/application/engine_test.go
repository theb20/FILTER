package application

import (
	"context"
	"errors"
	"testing"

	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

type fakeTemplates map[string]domain.Template

func (f fakeTemplates) Get(_ context.Context, key, locale string) (domain.Template, error) {
	if t, ok := f[key+"|"+locale]; ok {
		return t, nil
	}
	if t, ok := f[key+"|fr"]; ok { // repli français, comme l'adaptateur réel
		return t, nil
	}
	return domain.Template{}, ErrNoTemplate
}

type sent struct {
	m          domain.Message
	html, text string
}

type fakeSender struct {
	out []sent
	err error
}

func (f *fakeSender) Send(_ context.Context, m domain.Message, html, text string) error {
	if f.err != nil {
		return f.err
	}
	f.out = append(f.out, sent{m, html, text})
	return nil
}

type permErr struct{}

func (permErr) Error() string   { return "refus définitif" }
func (permErr) Permanent() bool { return true }

type fakeDecoder map[string]string

func (f fakeDecoder) Fields(string, []byte) (map[string]string, error) { return f, nil }

func engine(t *testing.T, tpl fakeTemplates, s *fakeSender, fields fakeDecoder) *Engine {
	t.Helper()
	return New(Config{
		Templates: tpl, Sender: s, Decoder: fields,
		Brand: domain.Brand{Name: "Marque", BaseURL: "https://site.test"},
	})
}

func verificationTemplate() fakeTemplates {
	return fakeTemplates{"account.email_verification|fr": {
		Key: "account.email_verification", Locale: "fr",
		Subject: "Confirmez votre adresse", Title: "Bienvenue chez {brand}",
		Paragraphs: []string{"Confirmez votre adresse pour activer votre compte."},
		CTALabel:   "Confirmer", CTAPath: "/verify-email?token={token}",
	}}
}

// Le chemin nominal : un événement connu produit un e-mail, adressé au champ désigné par la règle.
func TestEventProducesMailToRuleField(t *testing.T) {
	s := &fakeSender{}
	e := engine(t, verificationTemplate(), s, fakeDecoder{"email": "jean@example.test", "token": "tok-9", "locale": "fr"})
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if len(s.out) != 1 {
		t.Fatalf("%d e-mail(s) envoyé(s), 1 attendu", len(s.out))
	}
	got := s.out[0].m
	if got.To != "jean@example.test" {
		t.Errorf("destinataire = %q", got.To)
	}
	if got.Title != "Bienvenue chez Marque" {
		t.Errorf("marque non substituée : %q", got.Title)
	}
	if got.CTAURL != "https://site.test/verify-email?token=tok-9" {
		t.Errorf("lien d'action = %q", got.CTAURL)
	}
}

// Un événement sans règle ne produit rien, et ce n'est pas une anomalie.
func TestEventWithoutRuleIsIgnored(t *testing.T) {
	s := &fakeSender{}
	e := engine(t, verificationTemplate(), s, fakeDecoder{})
	if err := e.Handle(context.Background(), "inconnu.evenement.v1", nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if len(s.out) != 0 {
		t.Fatalf("%d e-mail(s) envoyé(s) pour un événement sans règle", len(s.out))
	}
}

// Une règle planifiée est inerte : son service producteur n'existe pas encore.
func TestPlannedRuleSendsNothing(t *testing.T) {
	s := &fakeSender{}
	tpl := fakeTemplates{"order.confirmation|fr": {Key: "order.confirmation", Locale: "fr", Subject: "Commande", Title: "Commande"}}
	e := engine(t, tpl, s, fakeDecoder{"customer_email": "jean@example.test"})
	if err := e.Handle(context.Background(), domain.EvOrderPlaced, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if len(s.out) != 0 {
		t.Fatalf("une règle planifiée a envoyé %d e-mail(s)", len(s.out))
	}
}

// Gabarit absent : le défaut est journalisé et l'événement acquitté. Le rejouer ne créerait pas le gabarit.
func TestMissingTemplateIsAcknowledged(t *testing.T) {
	s := &fakeSender{}
	e := engine(t, fakeTemplates{}, s, fakeDecoder{"email": "jean@example.test"})
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Fatalf("un gabarit absent ne doit pas demander de rejeu : %v", err)
	}
	if len(s.out) != 0 {
		t.Fatal("un e-mail est parti sans gabarit")
	}
}

// Une adresse bloquée ne reçoit rien, même pour un message obligatoire.
func TestBlockedAddressReceivesNothing(t *testing.T) {
	s := &fakeSender{}
	e := engine(t, verificationTemplate(), s, fakeDecoder{"email": "jean@example.test", "token": "t"})
	e.Suppression = blockAll{}
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if len(s.out) != 0 {
		t.Fatal("un e-mail est parti vers une adresse bloquée")
	}
}

type blockAll struct{}

func (blockAll) Blocked(context.Context, string) (bool, error) { return true, nil }

// Un refus DÉFINITIF de l'expéditeur est acquitté ; une panne passagère demande un rejeu.
func TestPermanentRefusalIsAcknowledgedTransientIsRetried(t *testing.T) {
	perm := &fakeSender{err: permErr{}}
	e := engine(t, verificationTemplate(), perm, fakeDecoder{"email": "jean@example.test", "token": "t"})
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Errorf("un refus définitif ne doit pas demander de rejeu : %v", err)
	}
	transient := &fakeSender{err: errors.New("resend a répondu 503")}
	e2 := engine(t, verificationTemplate(), transient, fakeDecoder{"email": "jean@example.test", "token": "t"})
	if err := e2.Handle(context.Background(), domain.EvEmailVerification, nil); err == nil {
		t.Error("une panne passagère doit demander un rejeu")
	}
}

// Une audience qui exige un service absent laisse la règle inerte, sans erreur bruyante.
func TestUnresolvedAudienceIsInert(t *testing.T) {
	s := &fakeSender{}
	tpl := fakeTemplates{"account.company_decided|fr": {Key: "account.company_decided", Locale: "fr", Subject: "x", Title: "x"}}
	e := engine(t, tpl, s, fakeDecoder{"user_id": "u-1"})
	if err := e.Handle(context.Background(), domain.EvCompanyDecided, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if len(s.out) != 0 {
		t.Fatal("un e-mail est parti sans annuaire")
	}
}

// Un marqueur sans valeur ne doit jamais rester visible dans le message.
func TestUnknownPlaceholderIsStripped(t *testing.T) {
	s := &fakeSender{}
	tpl := fakeTemplates{"account.email_verification|fr": {
		Key: "account.email_verification", Locale: "fr",
		Subject: "Bonjour {prenom}", Title: "Titre", Paragraphs: []string{"Code : {absent}"},
	}}
	e := engine(t, tpl, s, fakeDecoder{"email": "jean@example.test"})
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if got := s.out[0].m.Subject; got != "Bonjour " {
		t.Errorf("marqueur inconnu laissé visible : %q", got)
	}
	if got := s.out[0].m.Paragraphs[0]; got != "Code : " {
		t.Errorf("marqueur inconnu laissé visible : %q", got)
	}
}

// La version texte accompagne toujours le HTML : les filtres anti-pourriel l'exigent.
func TestPlainTextAlwaysAccompaniesHTML(t *testing.T) {
	s := &fakeSender{}
	e := engine(t, verificationTemplate(), s, fakeDecoder{"email": "jean@example.test", "token": "t"})
	if err := e.Handle(context.Background(), domain.EvEmailVerification, nil); err != nil {
		t.Fatalf("Handle : %v", err)
	}
	if s.out[0].html == "" || s.out[0].text == "" {
		t.Fatal("HTML ou texte manquant")
	}
}
