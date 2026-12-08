package application

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"
)

// Ce fichier porte UNE décision : quelle nouvelle venant du fournisseur d'envoi fait bloquer une adresse pour
// toujours. C'est le pendant de la table des règles : la règle dit à qui on écrit, ceci dit à qui on n'écrira
// plus jamais.
//
// Pourquoi cela compte : chaque message envoyé à une adresse morte, et plus encore chaque plainte pour
// pourriel, abîme la réputation du domaine d'envoi. Quand elle est abîmée, ce ne sont pas les messages de
// confort qui disparaissent, ce sont les codes de vérification et les alertes de sécurité de TOUT LE MONDE.
//
// Et le revers : bloquer une adresse à tort coupe une personne de la récupération de son compte. Le doute
// profite donc TOUJOURS à l'adresse — seul un signal explicite et définitif bloque.

// Motifs de blocage, tels que la table `suppressions` les accepte.
const (
	ReasonBounce    = "bounce"    // l'adresse n'existe pas, ou le serveur refuse définitivement
	ReasonComplaint = "complaint" // la personne a signalé le message comme pourriel
	ReasonManual    = "manual"    // décision humaine, depuis le backoffice
)

// Blocker inscrit une adresse sur la liste de blocage. Idempotent : un même avis reçu deux fois ne doit pas
// échouer (le fournisseur rejoue ses notifications jusqu'à obtenir une réponse).
type Blocker interface {
	Block(ctx context.Context, email, reason, detail string) error
}

// Block est une ligne de la liste de blocage, telle que l'exploitation la lit.
type Block struct {
	Email     string
	Reason    string
	Detail    string
	CreatedAt time.Time
}

// Notice est l'avis du fournisseur d'envoi, déjà débarrassé de sa forme : l'adaptateur HTTP vérifie la
// signature et traduit la charge utile, la décision est prise ici.
type Notice struct {
	Type  string // type d'événement du fournisseur, tel quel ("email.bounced", "email.complained"…)
	Email string
	// Severity : gravité telle que le fournisseur la déclare pour un rebond ("Permanent", "Temporary"…).
	// Vide quand la notion ne s'applique pas.
	Severity string
	Detail   string // diagnostic court, destiné au journal et au backoffice ; jamais le contenu du message
}

// Deliverability applique la politique de blocage aux avis du fournisseur d'envoi.
type Deliverability struct {
	Blocker Blocker
	Log     *slog.Logger
}

// Apply traite un avis. `blocked` dit si l'adresse vient d'être bloquée ; une erreur demande un REJEU du
// fournisseur (la base n'a pas répondu), tout le reste est absorbé.
func (d Deliverability) Apply(ctx context.Context, n Notice) (blocked bool, err error) {
	log := d.Log
	if log == nil {
		log = slog.Default()
	}
	email := strings.ToLower(strings.TrimSpace(n.Email))
	reason, ok := decide(n)
	switch {
	case email == "":
		log.Warn("avis de délivrabilité sans adresse : ignoré", "type", n.Type)
		return false, nil
	case !ok:
		// Un rebond passager, une ouverture, un clic : rien à décider. Un rebond dont la gravité est inconnue
		// tombe ici VOLONTAIREMENT — on préfère un rebond de plus à une personne coupée de son compte.
		log.Info("avis de délivrabilité sans effet", "type", n.Type, "severity", n.Severity, "email", MaskEmail(email))
		return false, nil
	}
	if d.Blocker == nil {
		return false, fmt.Errorf("avis %s : aucune liste de blocage configurée", n.Type)
	}
	if err := d.Blocker.Block(ctx, email, reason, n.Detail); err != nil {
		return false, fmt.Errorf("blocage de %s : %w", MaskEmail(email), err)
	}
	// Journalisé en avertissement : une adresse bloquée ne recevra plus RIEN, pas même une alerte de sécurité.
	// C'est une décision définitive, elle doit se voir.
	log.Warn("adresse bloquée définitivement", "email", MaskEmail(email), "reason", reason, "type", n.Type, "detail", n.Detail)
	return true, nil
}

// decide rend le motif de blocage, ou false quand l'avis ne bloque rien.
func decide(n Notice) (string, bool) {
	switch n.Type {
	case "email.bounced":
		// SEUL un rebond que le fournisseur qualifie de permanent bloque. « Temporary », vide, ou une valeur
		// que nous ne connaissons pas : on n'y touche pas. Une boîte pleine se vide, un serveur en panne
		// revient ; un compte supprimé, non.
		if strings.EqualFold(strings.TrimSpace(n.Severity), "permanent") {
			return ReasonBounce, true
		}
		return "", false
	case "email.complained":
		// Une plainte pour pourriel est le signal le plus coûteux qui existe, et il est sans ambiguïté :
		// la personne elle-même a dit ne plus vouloir de nos messages.
		return ReasonComplaint, true
	}
	return "", false
}

// MaskEmail masque une adresse pour les journaux : « a***@exemple.be ». Aucune adresse complète n'entre dans
// un journal.
func MaskEmail(e string) string { return maskEmail(e) }
