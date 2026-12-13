package domain

import (
	"strings"
	"testing"
)

func TestHTMLKeepsTransactionalContentAndPlainText(t *testing.T) {
	m := Message{
		Locale:     "fr",
		Subject:    "Votre commande",
		Title:      "Commande confirmée",
		Paragraphs: []string{"Bonjour", "Votre adresse : <livraison>"},
		Code:       "123456",
		CTALabel:   "Voir ma commande",
		CTAURL:     "https://example.test/orders/42",
		Rows:       []Row{{Label: "Référence", Value: "CMD-42"}},
		Note:       "Message automatique",
	}

	html, text, err := m.HTML(Brand{Name: "Expertises Services Holding"}, LabelsFor("fr"))
	if err != nil {
		t.Fatalf("HTML() error = %v", err)
	}

	for _, want := range []string{
		"Expertises Services Holding",
		"Commande confirmée",
		"Bonjour",
		"&lt;livraison&gt;",
		"123456",
		"Voir ma commande",
		"https://example.test/orders/42",
		"CMD-42",
		"@media screen and (max-width: 620px)",
	} {
		if !strings.Contains(html, want) {
			t.Errorf("HTML() does not contain %q", want)
		}
	}

	for _, want := range []string{"Commande confirmée", "Votre adresse : <livraison>", "Code : 123456", "CMD-42"} {
		if !strings.Contains(text, want) {
			t.Errorf("plain-text version does not contain %q", want)
		}
	}
}
