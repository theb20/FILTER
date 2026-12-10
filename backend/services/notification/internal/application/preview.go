package application

import (
	"sort"
	"strings"

	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

// Prévisualisation d'un gabarit : rendre ce qu'une personne recevrait, sans rien enregistrer et sans envoyer.
//
// Pourquoi c'est nécessaire : les textes portent des marqueurs {champ} remplacés par les champs de l'événement,
// et un marqueur sans valeur est EFFACÉ au rendu — silencieusement. Une faute de frappe (« {tokken} ») ne
// casse rien, elle fait juste disparaître le lien. Sans relecture avant livraison, le défaut n'apparaît que
// dans la boîte de quelqu'un.

// FieldNamer liste les champs qu'un événement peut fournir. Implémenté par l'adaptateur qui connaît le
// contrat des événements ; le moteur, lui, n'en connaît aucun.
type FieldNamer interface {
	FieldNames(subject string) []string
}

// samples donne une valeur d'exemple LISIBLE aux champs les plus courants. Un aperçu rempli de blancs ne
// permet pas de juger un texte.
var samples = map[string]string{
	"email":            "client@exemple.be",
	"old_email":        "ancienne@exemple.be",
	"new_email":        "nouvelle@exemple.be",
	"code":             "482 913",
	"token":            "jeton-d-exemple",
	"at":               "7 décembre 2026 à 14:05 UTC",
	"ip":               "203.0.113.42",
	"last_ip":          "203.0.113.42",
	"browser":          "Safari",
	"os":               "macOS",
	"city":             "Bruxelles",
	"country":          "Belgique",
	"device":           "Safari · macOS",
	"place":            "Bruxelles · Belgique",
	"method":           "password",
	"failures":         "4",
	"count":            "3",
	"validity_minutes": "15",
	"number":           "CMD-2026-0142",
	"reason":           "changed",
	"scope":            "others",
	"enabled":          "true",
	"locale":           "fr",
}

// Preview rend le gabarit avec des valeurs d'exemple, liste les marqueurs que l'événement PEUT fournir et
// signale ceux que le gabarit cite sans qu'ils existent. Aucune écriture, aucun envoi.
//
// `unknown` est le vrai résultat utile : ces marqueurs seront effacés en production. `known` sert à la
// personne qui rédige : sans cette liste, elle devrait deviner les noms de champs.
func (e *Engine) Preview(t domain.Template) (m domain.Message, known, unknown []string, err error) {
	available := map[string]bool{"brand": true}
	if e.FieldNames != nil {
		// La règle qui porte cette clé désigne l'événement, donc les champs disponibles. Une clé à variante
		// (« …#false ») partage l'événement de sa clé de base.
		base := strings.SplitN(t.Key, "#", 2)[0]
		for _, r := range domain.Rules {
			if r.TemplateKey != base {
				continue
			}
			for _, n := range e.FieldNames.FieldNames(r.Event) {
				available[n] = true
			}
		}
	}
	fields := map[string]string{}
	for name := range available {
		// « brand » n'est pas un champ d'événement (il vient de la configuration) et « __event_id » est la clé
		// d'idempotence, interne : ni l'un ni l'autre n'a sa place dans un texte.
		if name == "brand" || strings.HasPrefix(name, "__") {
			continue
		}
		known = append(known, name)
		if v, ok := samples[name]; ok {
			fields[name] = v
		} else {
			// Pas d'exemple pour ce champ : son NOM sert de valeur, pour qu'on voie où il atterrit.
			fields[name] = "〈" + name + "〉"
		}
	}
	sort.Strings(known)
	seen := map[string]bool{}
	for _, name := range cited(t) {
		if available[name] || seen[name] {
			continue
		}
		seen[name] = true
		unknown = append(unknown, name)
	}
	sort.Strings(unknown)
	return domain.Render(t, e.Brand, fields, samples["email"]), known, unknown, nil
}

// cited relève les marqueurs {champ} de tous les textes du gabarit, et les champs cités par le tableau de
// détails sous la forme « champ:Libellé ».
func cited(t domain.Template) []string {
	var out []string
	texts := append([]string{t.Subject, t.Preheader, t.Title, t.CTALabel, t.CTAPath, t.Note}, t.Paragraphs...)
	for _, s := range texts {
		for {
			i := strings.IndexByte(s, '{')
			if i < 0 {
				break
			}
			s = s[i+1:]
			j := strings.IndexByte(s, '}')
			if j < 0 {
				break
			}
			if name := strings.TrimSpace(s[:j]); name != "" {
				out = append(out, name)
			}
			s = s[j+1:]
		}
	}
	for _, rf := range t.RowFields {
		if name, _, ok := strings.Cut(rf, ":"); ok {
			if name = strings.TrimSpace(name); name != "" {
				out = append(out, name)
			}
		}
	}
	return out
}
