// Package eventmap traduit la charge utile d'un événement en champs texte nommés comme dans le contrat
// (proto/events/v1). C'est ce qui permet à une règle de désigner un destinataire par le NOM de son champ
// (« customer_email », « old_email »…) sans que le moteur connaisse un seul type d'événement.
package eventmap

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// prototypes associe un sujet d'événement au message qui le porte. AJOUTER UN ÉVÉNEMENT ICI est la seule
// opération de code nécessaire pour qu'une nouvelle règle puisse lire ses champs.
var prototypes = map[string]func() proto.Message{
	domain.EvEmailVerification:  func() proto.Message { return &eventsv1.EmailVerificationRequested{} },
	domain.EvPasswordReset:      func() proto.Message { return &eventsv1.PasswordResetRequested{} },
	domain.EvRegistrationExists: func() proto.Message { return &eventsv1.RegistrationAttemptOnExistingAccount{} },
	domain.EvSuspiciousLogin:    func() proto.Message { return &eventsv1.SuspiciousLoginAlertRequested{} },
	domain.EvEmailChangeRequest: func() proto.Message { return &eventsv1.EmailChangeRequested{} },
	domain.EvEmailChangeDone:    func() proto.Message { return &eventsv1.EmailChangeConfirmed{} },
	domain.EvStaffInvitation:    func() proto.Message { return &eventsv1.StaffInvitationRequested{} },
	domain.EvStaffTwoFactorReset: func() proto.Message {
		return &eventsv1.StaffTwoFactorReset{}
	},
	domain.EvNewDeviceLogin:   func() proto.Message { return &eventsv1.NewDeviceLoginAlertRequested{} },
	domain.EvPasswordChanged:  func() proto.Message { return &eventsv1.PasswordChanged{} },
	domain.EvTwoFactorChanged: func() proto.Message { return &eventsv1.TwoFactorChanged{} },
	domain.EvSessionsRevoked:  func() proto.Message { return &eventsv1.SessionsRevoked{} },
	domain.EvLoginSucceeded:   func() proto.Message { return &eventsv1.LoginSucceeded{} },

	// Commandes (service orders) et leurs paiements (service finance).
	domain.EvOrderPlaced:         func() proto.Message { return &eventsv1.OrderPlaced{} },
	domain.EvOrderPaid:           func() proto.Message { return &eventsv1.OrderPaid{} },
	domain.EvOrderStatusChanged:  func() proto.Message { return &eventsv1.OrderStatusChanged{} },
	domain.EvOrderCancelled:      func() proto.Message { return &eventsv1.OrderCancelled{} },
	domain.EvOrderPaymentExpired: func() proto.Message { return &eventsv1.OrderPaymentExpired{} },
	domain.EvPaymentFailed:       func() proto.Message { return &eventsv1.PaymentFailed{} },
	domain.EvRefundSucceeded:     func() proto.Message { return &eventsv1.RefundSucceeded{} },

	// Paiement d'un devis : publié par le service finance.
	domain.EvQuotePaymentConfirmed: func() proto.Message { return &eventsv1.QuotePaymentConfirmed{} },
}

// Known dit si un sujet a un message associé. Sert aux tests de cohérence.
func Known(subject string) bool { _, ok := prototypes[subject]; return ok }

// derived liste les champs que Fields AJOUTE à ceux du message : ils n'existent dans aucun descripteur.
var derived = []string{"device", "place", "validity_minutes", "at", "locale", "amount_text", "remaining_text"}

// FieldNames : méthode du décodeur, pour satisfaire application.FieldNamer.
func (Decoder) FieldNames(subject string) []string { return FieldNames(subject) }

// FieldNames liste tous les noms de champs qu'un gabarit peut citer pour ce sujet. Sert aux tests de
// cohérence : un libellé de ligne posé sur un nom inexistant n'afficherait jamais rien.
func FieldNames(subject string) []string {
	newMsg, ok := prototypes[subject]
	if !ok {
		return nil
	}
	fds := newMsg().ProtoReflect().Descriptor().Fields()
	out := make([]string, 0, fds.Len()+len(derived))
	for i := 0; i < fds.Len(); i++ {
		out = append(out, string(fds.Get(i).Name()))
	}
	return append(out, derived...)
}

// Decoder implémente application.Decoder.
type Decoder struct{}

// Fields décode l'enveloppe puis sa charge utile, et rend les champs du message sous forme de texte.
// La langue de l'enveloppe sert de repli quand le message ne porte pas la sienne.
func (Decoder) Fields(subject string, payload []byte) (map[string]string, error) {
	var env eventsv1.Envelope
	if err := proto.Unmarshal(payload, &env); err != nil {
		return nil, fmt.Errorf("enveloppe illisible : %w", err)
	}
	newMsg, ok := prototypes[subject]
	if !ok {
		return nil, fmt.Errorf("aucun message connu pour %q", subject)
	}
	m := newMsg()
	if err := proto.Unmarshal(env.GetPayload(), m); err != nil {
		return nil, fmt.Errorf("charge utile illisible : %w", err)
	}
	out := map[string]string{}
	m.ProtoReflect().Range(func(fd protoreflect.FieldDescriptor, v protoreflect.Value) bool {
		if s := scalar(fd, v); s != "" {
			out[string(fd.Name())] = s
		}
		return true
	})
	// Les booléens à faux n'ont PAS de présence en proto3 : Range ne les visite pas. Or une règle peut
	// choisir son gabarit sur un booléen (« double authentification activée ou désactivée ») ; sans cette
	// boucle, le cas « désactivée » tomberait silencieusement sur le gabarit de repli.
	fds := m.ProtoReflect().Descriptor().Fields()
	for i := 0; i < fds.Len(); i++ {
		if fd := fds.Get(i); fd.Kind() == protoreflect.BoolKind && !fd.IsList() {
			out[string(fd.Name())] = strconv.FormatBool(m.ProtoReflect().Get(fd).Bool())
		}
	}
	// Champs DÉRIVÉS : ce que le gabarit ne peut pas composer lui-même, une ligne de tableau ne portant
	// qu'un seul champ.
	if d := join(out["browser"], out["os"]); d != "" {
		out["device"] = d
	}
	if pl := join(out["city"], out["country"]); pl != "" {
		out["place"] = pl
	}
	// Durée de validité restante, en minutes, pour les messages qui portent une échéance. Le repli de quinze
	// minutes évite une phrase tronquée si l'échéance est déjà passée au moment du rendu.
	if fds.ByName("expires_at") != nil {
		out["validity_minutes"] = "15"
		if ts := expiry(m); ts != nil {
			if min := int(time.Until(ts.AsTime()).Round(time.Minute).Minutes()); min > 0 {
				out["validity_minutes"] = strconv.Itoa(min)
			}
		}
	}
	// Montants ENTIERS (unité de la devise, sans centimes : franc CFA) accompagnés d'un champ `currency` :
	// rendus lisibles (« 45 000 F CFA »). Un reste à payer nul n'est pas rendu : la ligne disparaît de l'e-mail.
	if cur := fds.ByName("currency"); cur != nil && cur.Kind() == protoreflect.StringKind {
		c := m.ProtoReflect().Get(cur).String()
		for name, target := range map[string]string{"amount": "amount_text", "remaining": "remaining_text"} {
			fd := fds.ByName(protoreflect.Name(name))
			if fd == nil || fd.IsList() || (fd.Kind() != protoreflect.Int64Kind && fd.Kind() != protoreflect.Int32Kind) {
				continue
			}
			if v := m.ProtoReflect().Get(fd).Int(); v > 0 {
				out[target] = wholeAmount(v, c)
			}
		}
	}
	// Clé d'idempotence : préfixée pour ne jamais entrer en collision avec un champ du contrat.
	out["__event_id"] = env.GetEventId()
	if out["locale"] == "" && env.GetLocale() != "" {
		out["locale"] = env.GetLocale()
	}
	if out["at"] == "" && env.GetOccurredAt() != nil {
		out["at"] = env.GetOccurredAt().AsTime().UTC().Format("2006-01-02 15:04 UTC")
	}
	return out, nil
}

// join assemble deux valeurs avec un séparateur, en sautant celles qui manquent.
func join(a, b string) string {
	a, b = strings.TrimSpace(a), strings.TrimSpace(b)
	switch {
	case a != "" && b != "":
		return a + " · " + b
	case a != "":
		return a
	}
	return b
}

// expiry rend le champ `expires_at` d'un message, s'il en a un.
func expiry(m proto.Message) *timestamppb.Timestamp {
	fd := m.ProtoReflect().Descriptor().Fields().ByName("expires_at")
	if fd == nil || fd.Kind() != protoreflect.MessageKind {
		return nil
	}
	ts, _ := m.ProtoReflect().Get(fd).Message().Interface().(*timestamppb.Timestamp)
	if ts == nil || !ts.IsValid() {
		return nil
	}
	return ts
}

// scalar rend un champ sous forme de texte. Les champs composés sans représentation évidente sont ignorés :
// mieux vaut une ligne absente d'un e-mail qu'une valeur illisible.
func scalar(fd protoreflect.FieldDescriptor, v protoreflect.Value) string {
	if fd.IsList() || fd.IsMap() {
		return ""
	}
	switch fd.Kind() {
	case protoreflect.StringKind:
		return v.String()
	case protoreflect.BoolKind:
		return strconv.FormatBool(v.Bool())
	case protoreflect.Int32Kind, protoreflect.Int64Kind, protoreflect.Sint32Kind, protoreflect.Sint64Kind:
		return strconv.FormatInt(v.Int(), 10)
	case protoreflect.Uint32Kind, protoreflect.Uint64Kind:
		return strconv.FormatUint(v.Uint(), 10)
	case protoreflect.MessageKind:
		if ts, ok := v.Message().Interface().(*timestamppb.Timestamp); ok && ts.IsValid() {
			return ts.AsTime().UTC().Format("2006-01-02 15:04 UTC")
		}
		return money(v.Message())
	}
	return ""
}

// money rend un montant common.v1.Money de façon lisible. Le montant est transporté en TEXTE dans le contrat
// (aucun arrondi binaire sur de l'argent) : il est recopié tel quel, jamais converti en flottant.
func money(m protoreflect.Message) string {
	d := m.Descriptor()
	amount := d.Fields().ByName("amount")
	currency := d.Fields().ByName("currency")
	if amount == nil || currency == nil || amount.Kind() != protoreflect.StringKind {
		return ""
	}
	a, c := strings.TrimSpace(m.Get(amount).String()), m.Get(currency).String()
	// Montant entier (franc CFA, sans centimes) : rendu lisible, « 45 000 F CFA ». Tout autre montant est
	// recopié tel quel.
	if v, err := strconv.ParseInt(a, 10, 64); err == nil && v >= 0 {
		return wholeAmount(v, c)
	}
	return strings.TrimSpace(a + " " + c)
}

// wholeAmount écrit un montant entier avec ses milliers séparés par une espace insécable, suivi de la devise
// (« F CFA » pour XOF et XAF, le code ISO sinon).
func wholeAmount(v int64, currency string) string {
	digits := strconv.FormatInt(v, 10)
	var b strings.Builder
	for i, r := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteString("\u00a0")
		}
		b.WriteRune(r)
	}
	switch strings.ToUpper(currency) {
	case "XOF", "XAF":
		currency = "F\u00a0CFA"
	}
	if currency == "" {
		return b.String()
	}
	return b.String() + "\u00a0" + currency
}
