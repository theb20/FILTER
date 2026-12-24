package domain

import "time"

// Paiement des commandes (commande directe, phase 1 — décisions du 10 déc. 2026).

const (
	KindMobileMoney    = "mobile_money"
	KindBankTransfer   = "bank_transfer"
	KindCashOnDelivery = "cash_on_delivery"

	// Statuts d'une intention de paiement (contrat payment.v1).
	IntentRequiresAction = "requires_action" // le client doit agir (page CinetPay, virement à faire)
	IntentProcessing     = "processing"      // attendu à la livraison
	IntentSucceeded      = "succeeded"
	IntentFailed         = "failed"
	IntentCancelled      = "cancelled"
	IntentExpired        = "expired"

	// Codes stables des moyens proposés au client.
	CodeMobileMoney    = "mobile_money:cinetpay"
	CodeBankTransfer   = "bank_transfer"
	CodeCashOnDelivery = "cash_on_delivery"
)

type OrderPaymentSettings struct {
	EnabledKinds             []string
	MobileMoneyMinutes       int
	BankTransferBusinessDays int
	CODMaxAmount             *int64
	CODZoneCodes             []string
	UpdatedAt                *time.Time
}

func (s *OrderPaymentSettings) Enabled(kind string) bool {
	for _, k := range s.EnabledKinds {
		if k == kind {
			return true
		}
	}
	return false
}

// CODAllowed : paiement à la livraison possible pour ce montant et cette zone (garde-fous de l'équipe).
func (s *OrderPaymentSettings) CODAllowed(amount int64, zone string) bool {
	if !s.Enabled(KindCashOnDelivery) || (s.CODMaxAmount != nil && amount > *s.CODMaxAmount) {
		return false
	}
	if len(s.CODZoneCodes) == 0 {
		return true
	}
	for _, z := range s.CODZoneCodes {
		if z == zone {
			return true
		}
	}
	return false
}

func (s *OrderPaymentSettings) Validate() error {
	var f fieldErrs
	seen := map[string]bool{}
	for _, k := range s.EnabledKinds {
		if k != KindMobileMoney && k != KindBankTransfer && k != KindCashOnDelivery {
			f.add("/enabledMethodKinds", "moyen inconnu : "+k+" (mobile_money, bank_transfer ou cash_on_delivery)")
		}
		if seen[k] {
			f.add("/enabledMethodKinds", "moyen en double : "+k)
		}
		seen[k] = true
	}
	if s.MobileMoneyMinutes < 5 || s.MobileMoneyMinutes > 1440 {
		f.add("/windows/mobileMoneyMinutes", "de 5 à 1440 minutes")
	}
	if s.BankTransferBusinessDays < 1 || s.BankTransferBusinessDays > 30 {
		f.add("/windows/bankTransferBusinessDays", "de 1 à 30 jours ouvrés")
	}
	if s.CODMaxAmount != nil && *s.CODMaxAmount <= 0 {
		f.add("/cashOnDelivery/maxAmount", "montant positif")
	}
	if len(s.CODZoneCodes) > 100 {
		f.add("/cashOnDelivery/eligibleZoneCodes", "100 zones au plus")
	}
	return f.err("réglages de paiement des commandes invalides")
}

// AddBusinessDays : jours ouvrés (lundi–vendredi), comme le site.
func AddBusinessDays(t time.Time, n int) time.Time {
	for n > 0 {
		t = t.AddDate(0, 0, 1)
		if wd := t.Weekday(); wd != time.Saturday && wd != time.Sunday {
			n--
		}
	}
	return t
}

type OrderPayment struct {
	ID, OrderID, OrderNumber, UserID     string
	Kind, MethodCode, Status             string
	Amount                               int64
	Currency, CustomerEmail              string
	CustomerName                         *string
	IdempotencyKey                       string
	Provider, MerchantTxID, ProviderTxID *string
	PaymentURL                           *string
	NotifyTokenHash                      []byte
	PayerPhone, FailureReason            *string
	BankReference, Note                  *string
	ExpiresAt                            *time.Time
	OperationID, DecidedBy               *string
	CreatedAt                            time.Time
	PaidAt                               *time.Time
	Locale                               string // fr | en | es : langue des e-mails au client
}

// Open : le paiement peut encore aboutir.
func (p *OrderPayment) Open() bool {
	return p.Status == IntentRequiresAction || p.Status == IntentProcessing
}
