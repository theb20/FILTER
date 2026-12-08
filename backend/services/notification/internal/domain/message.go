package domain

import (
	"bytes"
	"embed"
	"fmt"
	"html/template"
	"sort"
	"strings"
	"time"
)

//go:embed templates/layout.html
var templatesFS embed.FS

var layout = template.Must(template.ParseFS(templatesFS, "templates/layout.html"))

// Locales servies. Le français est le repli : un e-mail en français vaut mieux qu'aucun e-mail.
const DefaultLocale = "fr"

var Locales = []string{"fr", "en", "es"}

// NormalizeLocale ramène une étiquette de langue à une locale servie ("fr-CA" → "fr"), sinon au repli.
func NormalizeLocale(l string) string {
	l = strings.ToLower(strings.TrimSpace(l))
	if len(l) >= 2 {
		for _, c := range Locales {
			if l[:2] == c {
				return c
			}
		}
	}
	return DefaultLocale
}

// Row est une paire libellé / valeur du tableau de détails.
type Row struct{ Label, Value string }

// Template est le contenu RÉDACTIONNEL d'un message, pour UNE clé de gabarit et UNE langue. Il vit en base
// (table `templates`) : ajouter ou corriger un e-mail ne demande aucun déploiement de code.
//
// Les textes peuvent porter des marqueurs {nom} remplacés par les champs de l'événement (voir Render). Un
// marqueur sans valeur est remplacé par une chaîne vide, jamais laissé visible dans le message.
type Template struct {
	Key        string
	Locale     string
	Subject    string
	Preheader  string
	Title      string
	Paragraphs []string
	CTALabel   string
	// CTAPath : chemin ajouté à l'URL de base, marqueurs compris ("/verify-email?token={token}").
	// Vide = aucun bouton. La BASE vient de la configuration, jamais de l'événement : une URL fournie par
	// un événement serait un vecteur d'hameçonnage.
	CTAPath string
	// CTABase : "site" (défaut) ou "backoffice". Un lien d'invitation du personnel ne doit pas pointer vers
	// le site public, et inversement.
	CTABase string
	Note    string
	// RowFields : champs de l'événement affichés dans le tableau, dans cet ordre, sous la forme "champ:Libellé".
	// Un champ absent ou vide n'affiche aucune ligne.
	RowFields []string
	// UpdatedAt : dernière écriture. Renseigné en lecture, ignoré en écriture (la base l'horodate elle-même).
	UpdatedAt time.Time
}

// Message est un e-mail prêt à partir : plus aucun marqueur, plus aucune décision à prendre.
type Message struct {
	To         string
	Locale     string
	Subject    string
	Preheader  string
	Title      string
	Paragraphs []string
	Code       string
	CTALabel   string
	CTAURL     string
	Rows       []Row
	Note       string

	BrandName     string
	FooterLine    string
	FallbackLabel string
	Lang          string
	Year          int
}

// Brand réunit les constantes d'habillage, communes à tous les messages.
type Brand struct {
	Name          string
	BaseURL       string // site public : base des liens d'action
	BackofficeURL string // backoffice : base des liens destinés au personnel
}

// base rend l'URL de base demandée par le gabarit.
func (b Brand) base(kind string) string {
	if kind == "backoffice" && b.BackofficeURL != "" {
		return b.BackofficeURL
	}
	return b.BaseURL
}

// Render remplit le gabarit avec les champs de l'événement et produit le message.
// `fields` porte les valeurs de l'événement, déjà converties en texte.
func Render(t Template, b Brand, fields map[string]string, to string) Message {
	sub := substituter(b, fields)
	m := Message{
		To:        to,
		Locale:    NormalizeLocale(t.Locale),
		Subject:   sub(t.Subject),
		Preheader: sub(t.Preheader),
		Title:     sub(t.Title),
		CTALabel:  sub(t.CTALabel),
		Note:      sub(t.Note),
		Code:      fields["code"],
	}
	for _, p := range t.Paragraphs {
		m.Paragraphs = append(m.Paragraphs, sub(p))
	}
	if t.CTAPath != "" {
		m.CTAURL = strings.TrimRight(b.base(t.CTABase), "/") + sub(t.CTAPath)
	}
	for _, rf := range t.RowFields {
		name, label, ok := strings.Cut(rf, ":")
		if !ok {
			continue
		}
		if v := strings.TrimSpace(fields[name]); v != "" {
			m.Rows = append(m.Rows, Row{Label: label, Value: v})
		}
	}
	return m
}

// substituter remplace les marqueurs {champ}. {brand} est toujours disponible.
func substituter(b Brand, fields map[string]string) func(string) string {
	pairs := make([]string, 0, 2*len(fields)+2)
	pairs = append(pairs, "{brand}", b.Name)
	keys := make([]string, 0, len(fields))
	for k := range fields {
		keys = append(keys, k)
	}
	sort.Strings(keys) // ordre stable : le rendu d'un même événement est reproductible
	for _, k := range keys {
		pairs = append(pairs, "{"+k+"}", fields[k])
	}
	r := strings.NewReplacer(pairs...)
	return func(s string) string {
		if s == "" {
			return ""
		}
		return stripUnknown(r.Replace(s))
	}
}

// stripUnknown efface les marqueurs restés sans valeur : un « {token} » visible dans un e-mail est un défaut
// que le destinataire n'a pas à voir.
func stripUnknown(s string) string {
	for {
		i := strings.IndexByte(s, '{')
		if i < 0 {
			return s
		}
		j := strings.IndexByte(s[i:], '}')
		if j < 0 {
			return s
		}
		s = s[:i] + s[i+j+1:]
	}
}

// HTML produit le corps HTML et le repli texte brut, exigé par les filtres anti-pourriel et les lecteurs en
// mode texte. Le texte est reconstruit à partir du contenu, jamais converti depuis le HTML.
func (m Message) HTML(b Brand, labels Labels) (html, text string, err error) {
	m.BrandName = b.Name
	m.Lang = m.Locale
	m.Year = time.Now().Year()
	m.FallbackLabel = labels.Fallback
	m.FooterLine = labels.Footer
	var buf bytes.Buffer
	if err := layout.Execute(&buf, m); err != nil {
		return "", "", fmt.Errorf("gabarit : %w", err)
	}
	return buf.String(), m.plainText(labels), nil
}

// Labels réunit les libellés d'habillage dépendant de la langue mais pas du message.
type Labels struct {
	Fallback string // « Si le bouton ne fonctionne pas, copiez ce lien : »
	Footer   string
	Code     string // préfixe du code dans la version texte
}

// LabelsFor rend les libellés d'habillage de la langue demandée.
func LabelsFor(locale string) Labels {
	switch NormalizeLocale(locale) {
	case "en":
		return Labels{Fallback: "If the button does not work, copy this link:", Footer: "This message was sent automatically; please do not reply.", Code: "Code: "}
	case "es":
		return Labels{Fallback: "Si el botón no funciona, copie este enlace:", Footer: "Este mensaje se ha enviado automáticamente; no responda.", Code: "Código: "}
	}
	return Labels{Fallback: "Si le bouton ne fonctionne pas, copiez ce lien :", Footer: "Message envoyé automatiquement, merci de ne pas y répondre.", Code: "Code : "}
}

func (m Message) plainText(l Labels) string {
	var b strings.Builder
	b.WriteString(m.Title + "\n\n")
	for _, p := range m.Paragraphs {
		b.WriteString(p + "\n\n")
	}
	if m.Code != "" {
		b.WriteString(l.Code + m.Code + "\n\n")
	}
	for _, r := range m.Rows {
		b.WriteString(r.Label + " : " + r.Value + "\n")
	}
	if len(m.Rows) > 0 {
		b.WriteString("\n")
	}
	if m.CTAURL != "" {
		b.WriteString(l.Fallback + "\n" + m.CTAURL + "\n\n")
	}
	if m.Note != "" {
		b.WriteString(m.Note + "\n\n")
	}
	b.WriteString(l.Footer + "\n")
	return b.String()
}
