package postgres

import (
	"strings"
	"testing"

	"github.com/theb20/FILTER/backend/services/notification/internal/adapters/eventmap"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

// contentMigrations rend, mises bout à bout, toutes les migrations qui posent du contenu de gabarit : la
// migration initiale (00002) et celles qui ajoutent un e-mail par la suite.
func contentMigrations(t *testing.T) []byte {
	t.Helper()
	entries, err := migrationsFS.ReadDir("migrations")
	if err != nil {
		t.Fatalf("migrations illisibles : %v", err)
	}
	var out []byte
	for _, e := range entries {
		b, err := migrationsFS.ReadFile("migrations/" + e.Name())
		if err != nil {
			t.Fatalf("migration %s illisible : %v", e.Name(), err)
		}
		if strings.Contains(string(b), "INSERT INTO templates") {
			out = append(out, b...)
			out = append(out, '\n')
		}
	}
	return out
}

// seeded relit la migration de contenu et rend l'ensemble des couples (clé, langue) qu'elle pose.
func seeded(t *testing.T) map[string]bool {
	t.Helper()
	b := contentMigrations(t)
	out := map[string]bool{}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "('") {
			continue
		}
		parts := strings.SplitN(line[2:], "'", 2)
		key := parts[0]
		rest := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(parts[1]), ","))
		locale := strings.SplitN(strings.TrimPrefix(rest, "'"), "'", 2)[0]
		out[key+"/"+locale] = true
	}
	return out
}

// Un e-mail dont le gabarit manque dans la langue du destinataire ne part pas. Ce test est le garde-fou :
// toute règle vivante ajoutée à la table des règles doit venir avec son contenu, dans les trois langues.
func TestEveryLiveRuleHasItsTemplateSeeded(t *testing.T) {
	have := seeded(t)
	// Valeurs possibles des champs qui choisissent une variante, telles que le contrat les définit.
	variants := map[string][]string{
		"enabled": {"true", "false"},
		"reason":  {"changed", "reset"},
		"scope":   {"others", "all"},
		"method":  {"mobile_money", "bank_transfer"},
		// Commandes : statut atteint (les annulations ont leur propre e-mail) et remboursement à venir.
		"to":             {"preparing", "shipped", "delivered"},
		"refund_pending": {"true", "false"},
	}
	for _, r := range domain.Rules {
		if r.Status != domain.Live {
			continue
		}
		keys := []string{r.TemplateKey}
		if r.VariantField != "" {
			vs, ok := variants[r.VariantField]
			if !ok {
				t.Fatalf("règle %s : champ de variante %q inconnu de ce test", r.Event, r.VariantField)
			}
			for _, v := range vs {
				keys = append(keys, r.TemplateKey+"#"+v)
			}
		}
		for _, k := range keys {
			for _, loc := range domain.Locales {
				if !have[k+"/"+loc] {
					t.Errorf("gabarit absent de la migration de contenu : %s en %s (règle %s)", k, loc, r.Event)
				}
			}
		}
	}
}

// La migration ne doit plus porter un seul marqueur de l'ancien puits d'envoi : « {validity} » y était
// remplacé par du code Go, et n'aurait aucune valeur ici.
func TestSeedCarriesNoLegacyPlaceholder(t *testing.T) {
	b := contentMigrations(t)
	for _, bad := range []string{"{validity}", "amount_micros"} {
		if strings.Contains(string(b), bad) {
			t.Errorf("marqueur hérité resté dans la migration de contenu : %s", bad)
		}
	}
}

// Un libellé de ligne, ou un marqueur de chemin de lien, posé sur un nom de champ qui n'existe pas dans
// l'événement n'affiche RIEN : l'e-mail part amputé, sans erreur. Ce test lit la migration et confronte chaque
// nom cité au contrat de l'événement de la règle.
func TestSeededFieldNamesExistInTheirEvent(t *testing.T) {
	b := contentMigrations(t)
	// Événement porteur de chaque clé de gabarit, variantes comprises.
	event := map[string]string{}
	for _, r := range domain.Rules {
		if r.Status == domain.Live {
			event[r.TemplateKey] = r.Event
		}
	}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "('") {
			continue
		}
		key := strings.SplitN(line[2:], "'", 2)[0]
		subject, ok := event[strings.SplitN(key, "#", 2)[0]]
		if !ok {
			t.Errorf("gabarit %s posé en base sans aucune règle vivante pour le porter", key)
			continue
		}
		known := map[string]bool{"brand": true, "code": true}
		for _, n := range eventmap.FieldNames(subject) {
			known[n] = true
		}
		for _, name := range cited(line) {
			if !known[name] {
				t.Errorf("gabarit %s : le champ %q n'existe pas dans %s", key, name, subject)
			}
		}
	}
}

// cited relève les noms de champs d'une ligne de la migration : les marqueurs {nom} et les libellés
// « nom:Libellé » du tableau de détails.
func cited(line string) []string {
	var out []string
	for rest := line; ; {
		i := strings.IndexByte(rest, '{')
		if i < 0 {
			break
		}
		rest = rest[i+1:]
		j := strings.IndexByte(rest, '}')
		if j < 0 {
			break
		}
		if rest[:j] != "" {
			out = append(out, rest[:j])
		}
		rest = rest[j+1:]
	}
	// row_fields : le dernier ARRAY[...] de la ligne.
	if i := strings.LastIndex(line, "ARRAY["); i >= 0 {
		if j := strings.Index(line[i:], "]"); j > 0 {
			for _, item := range strings.Split(line[i+len("ARRAY["):i+j], ",") {
				item = strings.Trim(strings.TrimSpace(item), "'")
				if name, _, ok := strings.Cut(item, ":"); ok {
					out = append(out, name)
				}
			}
		}
	}
	return out
}

// Un gabarit sans paragraphe ni ligne de tableau est légitime (un e-mail qui ne porte qu'un code). Les
// colonnes étant NOT NULL, une tranche Go nil doit devenir un tableau vide et non NULL — sinon l'écriture est
// refusée par la base, et le backoffice reçoit une erreur interne sans explication.
func TestEmptyListsBecomeArraysNotNull(t *testing.T) {
	if got := list(nil); got == nil || len(got) != 0 {
		t.Fatalf("list(nil) = %#v, attendu un tableau vide", got)
	}
	in := []string{"a"}
	if got := list(in); len(got) != 1 || got[0] != "a" {
		t.Fatalf("list ne doit pas altérer une tranche non vide : %#v", got)
	}
}
