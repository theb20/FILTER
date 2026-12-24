package eventmap

import (
	"testing"

	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Une règle ACTIVE dont l'événement n'a pas de message associé ne pourrait jamais être lue : l'e-mail
// disparaîtrait en silence. Ce test est le garde-fou.
func TestEveryLiveRuleHasADecodableEvent(t *testing.T) {
	for _, e := range domain.LiveEvents() {
		if !Known(e) {
			t.Errorf("%s est une règle active mais aucun message n'est associé à ce sujet", e)
		}
	}
}

// Le champ désigné par une règle doit exister dans le message de l'événement, sinon le destinataire est vide.
func TestRuleFieldExistsInEventMessage(t *testing.T) {
	for _, r := range domain.Rules {
		if r.To != domain.ToEventField || !Known(r.Event) {
			continue
		}
		m := prototypes[r.Event]()
		if m.ProtoReflect().Descriptor().Fields().ByName(protoreflect.Name(r.Field)) == nil {
			t.Errorf("règle %s : le champ %q n'existe pas dans %s", r.TemplateKey, r.Field, r.Event)
		}
	}
}

func envelope(t *testing.T, subject string, m proto.Message) []byte {
	t.Helper()
	payload, err := proto.Marshal(m)
	if err != nil {
		t.Fatalf("marshal : %v", err)
	}
	raw, err := proto.Marshal(&eventsv1.Envelope{
		EventId: "evt-1", Type: subject, Locale: "en", Payload: payload,
		OccurredAt: timestamppb.Now(),
	})
	if err != nil {
		t.Fatalf("enveloppe : %v", err)
	}
	return raw
}

// Les champs sont rendus sous leur nom du contrat, ce qui permet à une règle de les désigner.
func TestFieldsUseContractNames(t *testing.T) {
	raw := envelope(t, domain.EvNewDeviceLogin, &eventsv1.NewDeviceLoginAlertRequested{
		UserId: "u-1", Email: "jean@example.test", Locale: "fr", Ip: "203.0.113.4",
		Browser: "Firefox", Os: "macOS", City: "Abidjan", Token: "tok",
	})
	f, err := Decoder{}.Fields(domain.EvNewDeviceLogin, raw)
	if err != nil {
		t.Fatalf("Fields : %v", err)
	}
	for k, want := range map[string]string{
		"email": "jean@example.test", "browser": "Firefox", "os": "macOS",
		"city": "Abidjan", "ip": "203.0.113.4", "locale": "fr", "__event_id": "evt-1",
	} {
		if f[k] != want {
			t.Errorf("champ %s = %q, attendu %q", k, f[k], want)
		}
	}
}

// La langue de l'enveloppe sert de repli quand le message ne porte pas la sienne.
func TestEnvelopeLocaleIsFallback(t *testing.T) {
	raw := envelope(t, domain.EvOrderPaid, &eventsv1.OrderPaid{OrderId: "o-1", CustomerEmail: "jean@example.test"})
	f, err := Decoder{}.Fields(domain.EvOrderPaid, raw)
	if err != nil {
		t.Fatalf("Fields : %v", err)
	}
	if f["locale"] != "en" {
		t.Errorf("langue de repli = %q, attendu \"en\"", f["locale"])
	}
}

// Un montant est recopié tel quel : aucune conversion en flottant sur de l'argent.
func TestMoneyKeepsExactAmount(t *testing.T) {
	raw := envelope(t, domain.EvOrderPaid, &eventsv1.OrderPaid{
		OrderId: "o-1", CustomerEmail: "jean@example.test",
		Amount: &commonv1.Money{Amount: "1234.56", Currency: "XOF"},
	})
	f, err := Decoder{}.Fields(domain.EvOrderPaid, raw)
	if err != nil {
		t.Fatalf("Fields : %v", err)
	}
	if f["amount"] != "1234.56 XOF" {
		t.Errorf("montant = %q", f["amount"])
	}
}

// Un montant entier en francs CFA est rendu lisible : « 45 000 F CFA » (espaces insécables).
func TestWholeMoneyIsReadable(t *testing.T) {
	raw := envelope(t, domain.EvOrderPlaced, &eventsv1.OrderPlaced{
		OrderId: "o-1", Number: "CMD-2026-000001", CustomerEmail: "jean@example.test",
		Total: &commonv1.Money{Amount: "45000", Currency: "XOF"},
	})
	f, err := Decoder{}.Fields(domain.EvOrderPlaced, raw)
	if err != nil {
		t.Fatalf("Fields : %v", err)
	}
	if want := "45\u00a0000\u00a0F\u00a0CFA"; f["total"] != want {
		t.Errorf("total = %q, attendu %q", f["total"], want)
	}
}

// Une charge utile illisible remonte une erreur : le moteur l'acquitte plutôt que de boucler.
func TestUnreadablePayloadIsAnError(t *testing.T) {
	if _, err := (Decoder{}).Fields(domain.EvOrderPaid, []byte{0xff, 0xfe}); err == nil {
		t.Error("une enveloppe illisible devrait remonter une erreur")
	}
}

// Paiement d'un devis : montants entiers mis en forme, reste à payer omis quand il est nul.
func TestQuotePaymentAmountsAreReadable(t *testing.T) {
	for _, c := range []struct {
		remaining int64
		want      string
	}{{55000, "55 000 F CFA"}, {0, ""}} {
		raw := envelope(t, domain.EvQuotePaymentConfirmed, &eventsv1.QuotePaymentConfirmed{
			PaymentId: "p-1", QuoteNumber: "DEV-2026-0001", Email: "client@example.test",
			Amount: 1234567, Currency: "XOF", Method: "mobile_money", Remaining: c.remaining,
		})
		f, err := Decoder{}.Fields(domain.EvQuotePaymentConfirmed, raw)
		if err != nil {
			t.Fatalf("Fields : %v", err)
		}
		if got := f["amount_text"]; got != "1 234 567 F CFA" {
			t.Errorf("amount_text = %q", got)
		}
		if got := f["remaining_text"]; got != c.want {
			t.Errorf("reste %d : remaining_text = %q, attendu %q", c.remaining, got, c.want)
		}
		if f["method"] != "mobile_money" {
			t.Errorf("method = %q", f["method"])
		}
	}
}
