// Package resendhook reçoit les notifications du fournisseur d'envoi (Resend) : rebonds et plaintes pour
// pourriel. C'est la SEULE entrée HTTP du service notification.
//
// Tout ce qui arrive ici vient d'Internet. Sans signature vérifiée, n'importe qui pourrait faire bloquer
// l'adresse de n'importe qui — et couper cette personne de la récupération de son compte. La signature est
// donc vérifiée AVANT toute lecture du contenu, et l'endpoint n'existe pas quand le secret manque.
package resendhook

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Tolérance sur l'horodatage : au-delà, la notification est un rejeu. Resend signe avec le schéma Svix, qui
// ne fixe pas de durée ; cinq minutes est la valeur usuelle et laisse de la marge à une horloge mal réglée.
const Tolerance = 5 * time.Minute

var (
	ErrNoSignature   = errors.New("signature absente")
	ErrBadSignature  = errors.New("signature invalide")
	ErrStaleMessage  = errors.New("horodatage hors tolérance")
	ErrSecretInvalid = errors.New("secret de webhook illisible")
)

// Verifier vérifie la signature d'une notification. Le schéma est celui de Svix, que Resend utilise :
//
//	contenu signé  = « <id>.<horodatage>.<corps brut> »
//	signature      = base64( HMAC-SHA256( clé, contenu signé ) )
//	en-tête        = « v1,<signature> », plusieurs séparées par des espaces (rotation de secret)
//	clé            = la partie APRÈS « whsec_ », décodée depuis base64
//
// Le corps doit être le corps BRUT : relire le JSON puis le réécrire change les octets et invalide la
// signature.
type Verifier struct {
	key []byte
	now func() time.Time
}

// NewVerifier prépare la vérification à partir du secret du tableau de bord (« whsec_… »).
func NewVerifier(secret string) (*Verifier, error) {
	secret = strings.TrimSpace(secret)
	if secret == "" {
		return nil, ErrSecretInvalid
	}
	// Le préfixe est une étiquette, pas une donnée : seul ce qui suit « _ » est la clé.
	if _, after, ok := strings.Cut(secret, "_"); ok {
		secret = after
	}
	key, err := base64.StdEncoding.DecodeString(secret)
	if err != nil || len(key) == 0 {
		return nil, ErrSecretInvalid
	}
	return &Verifier{key: key, now: time.Now}, nil
}

// Verify contrôle l'horodatage puis la signature. `id`, `timestamp` et `signatures` sont les en-têtes
// svix-id, svix-timestamp et svix-signature (Resend accepte aussi le préfixe webhook-).
func (v *Verifier) Verify(id, timestamp, signatures string, body []byte) error {
	if id == "" || timestamp == "" || signatures == "" {
		return ErrNoSignature
	}
	secs, err := strconv.ParseInt(strings.TrimSpace(timestamp), 10, 64)
	if err != nil {
		return fmt.Errorf("%w : horodatage illisible", ErrStaleMessage)
	}
	// Écart dans les DEUX sens : un horodatage dans le futur est tout aussi suspect qu'un vieux rejeu.
	if d := v.now().Sub(time.Unix(secs, 0)); d > Tolerance || d < -Tolerance {
		return ErrStaleMessage
	}
	mac := hmac.New(sha256.New, v.key)
	mac.Write([]byte(id))
	mac.Write([]byte("."))
	mac.Write([]byte(timestamp))
	mac.Write([]byte("."))
	mac.Write(body)
	want := mac.Sum(nil)
	// L'en-tête peut porter plusieurs signatures pendant une rotation de secret : il suffit qu'UNE corresponde.
	// Les versions inconnues (v2…) sont ignorées, pas refusées.
	for _, entry := range strings.Fields(signatures) {
		version, sig, ok := strings.Cut(entry, ",")
		if !ok || version != "v1" {
			continue
		}
		got, err := base64.StdEncoding.DecodeString(sig)
		if err != nil {
			continue
		}
		// Comparaison à temps constant : une comparaison ordinaire fuirait la signature attendue, octet par
		// octet, à qui mesure le temps de réponse.
		if hmac.Equal(got, want) {
			return nil
		}
	}
	return ErrBadSignature
}
