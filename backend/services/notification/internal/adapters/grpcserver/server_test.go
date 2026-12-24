package grpcserver

import (
	"context"
	"strings"
	"testing"

	notificationv1 "github.com/theb20/FILTER/backend/pkg/gen/notification/v1"
	"github.com/theb20/FILTER/backend/services/notification/internal/application"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

type fakeStore struct {
	put       []domain.Template
	unblocked []string
}

func (f *fakeStore) Templates(context.Context, string, string, int, int) ([]domain.Template, int64, error) {
	return []domain.Template{{Key: "account.password_reset", Locale: "fr", Subject: "x"}}, 1, nil
}
func (f *fakeStore) PutTemplate(_ context.Context, t domain.Template) error {
	f.put = append(f.put, t)
	return nil
}
func (f *fakeStore) Blocks(context.Context, int) ([]application.Block, error) { return nil, nil }
func (f *fakeStore) Unblock(_ context.Context, e string) (bool, error) {
	f.unblocked = append(f.unblocked, e)
	return true, nil
}

// Un gabarit vient du backoffice, donc d'un navigateur. Deux valeurs décident de l'URL du bouton d'un e-mail
// signé de notre domaine : si l'une d'elles est libre, chaque e-mail devient un hameçon potentiel.
func TestLinkCannotEscapeTheConfiguredBase(t *testing.T) {
	s := &Server{Store: &fakeStore{}}
	bad := []struct{ name, path, base string }{
		{"URL absolue", "https://ailleurs.example/piege", "site"},
		{"protocole", "javascript:alert(1)", "site"},
		{"chemin relatif", "piege", "site"},
		{"base inventée", "/reset", "ailleurs"},
	}
	for _, c := range bad {
		t.Run(c.name, func(t *testing.T) {
			_, err := s.PutTemplate(context.Background(), &notificationv1.PutTemplateRequest{
				Template: &notificationv1.Template{Key: "account.password_reset", Locale: "fr", CtaPath: c.path, CtaBase: c.base},
			})
			if err == nil {
				t.Fatalf("accepté alors qu'il faut refuser (chemin %q, base %q)", c.path, c.base)
			}
		})
	}
	// Et le cas légitime passe.
	if _, err := s.PutTemplate(context.Background(), &notificationv1.PutTemplateRequest{
		Template: &notificationv1.Template{Key: "account.password_reset", Locale: "fr", CtaPath: "/reset?token={token}", CtaBase: "backoffice"},
	}); err != nil {
		t.Fatalf("gabarit légitime refusé : %v", err)
	}
}

func TestPutTemplateNormalises(t *testing.T) {
	f := &fakeStore{}
	s := &Server{Store: f}
	_, err := s.PutTemplate(context.Background(), &notificationv1.PutTemplateRequest{
		Template: &notificationv1.Template{
			Key: " account.password_reset ", Locale: "fr-BE", Paragraphs: []string{"un", "   ", "deux"},
			RowFields: []string{"at:Date", "  "},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	got := f.put[0]
	if got.Key != "account.password_reset" {
		t.Errorf("clé non nettoyée : %q", got.Key)
	}
	if got.Locale != "fr" {
		t.Errorf("langue non normalisée : %q", got.Locale)
	}
	if len(got.Paragraphs) != 2 {
		t.Errorf("les paragraphes vides devraient disparaître : %q", got.Paragraphs)
	}
	if len(got.RowFields) != 1 {
		t.Errorf("les lignes vides devraient disparaître : %q", got.RowFields)
	}
	if got.CTABase != "site" {
		t.Errorf("base par défaut attendue « site », obtenu %q", got.CTABase)
	}
}

func TestRowFieldNeedsALabel(t *testing.T) {
	s := &Server{Store: &fakeStore{}}
	_, err := s.PutTemplate(context.Background(), &notificationv1.PutTemplateRequest{
		Template: &notificationv1.Template{Key: "k.v", Locale: "fr", RowFields: []string{"at"}},
	})
	if err == nil || !strings.Contains(err.Error(), "champ:Libellé") {
		t.Fatalf("attendu un refus expliquant la forme, obtenu %v", err)
	}
}

func TestUnblockRefusesWhatIsNotAnAddress(t *testing.T) {
	s := &Server{Store: &fakeStore{}}
	for _, e := range []string{"", "   ", "pas-une-adresse"} {
		if _, err := s.Unblock(context.Background(), &notificationv1.UnblockRequest{Email: e}); err == nil {
			t.Errorf("%q accepté", e)
		}
	}
}

// La prévisualisation doit DÉSIGNER les marqueurs qui resteront sans valeur : c'est tout son intérêt.
func TestPreviewNamesTheUnknownPlaceholders(t *testing.T) {
	engine := application.New(application.Config{
		FieldNames: fieldNames{},
		Brand:      domain.Brand{Name: "Expertises Services Holding", BaseURL: "https://exemple.be"},
	})
	s := &Server{Store: &fakeStore{}, Preview: engine, Brand: domain.Brand{Name: "Expertises Services Holding", BaseURL: "https://exemple.be"}}
	res, err := s.PreviewTemplate(context.Background(), &notificationv1.PreviewTemplateRequest{
		Template: &notificationv1.Template{
			Key: "account.password_reset", Locale: "fr", Subject: "Code {code}",
			Title: "Bonjour", Paragraphs: []string{"Votre code {tokken} et {inconnu}."},
			CtaLabel: "Ouvrir", CtaPath: "/reset", CtaBase: "site",
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.GetSubject() == "Code " || !strings.Contains(res.GetSubject(), "482") {
		t.Errorf("l'objet devrait porter une valeur d'exemple : %q", res.GetSubject())
	}
	want := map[string]bool{"tokken": true, "inconnu": true}
	for _, n := range res.GetUnknownFields() {
		delete(want, n)
	}
	if len(want) != 0 {
		t.Errorf("marqueurs inconnus non signalés : %v (signalés : %v)", want, res.GetUnknownFields())
	}
	if !strings.Contains(res.GetHtml(), "https://exemple.be/reset") {
		t.Error("le lien devrait être construit sur la base configurée")
	}
	if res.GetText() == "" {
		t.Error("la version texte est exigée par les filtres anti-pourriel")
	}
}

type fieldNames struct{}

func (fieldNames) FieldNames(string) []string { return []string{"email", "code", "locale"} }
