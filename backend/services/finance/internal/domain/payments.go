package domain

import (
	"strings"
	"time"
)

// Paiement des devis (décision du 7 déc. 2026). Mobile Money en ligne via CinetPay, ou virement que l'équipe confirme.

const (
	PayMobileMoney  = "mobile_money"
	PayBankTransfer = "bank_transfer"

	DueDeposit = "deposit"
	DueTotal   = "total"

	PayPending              = "pending"               // ouvert chez le prestataire
	PayAwaitingConfirmation = "awaiting_confirmation" // virement déclaré par le client
	PaySucceeded            = "succeeded"
	PayFailed               = "failed"
	PayCancelled            = "cancelled"

	// Limites d'un paiement CinetPay (API v1 ; SDK officiel github.com/cinetpay/cinetpay-go, validation.go).
	ProviderMinAmount = 100
	ProviderMaxAmount = 2_500_000

	// Un paiement Mobile Money encore ouvert depuis moins longtemps est RÉUTILISÉ (double clic, retour arrière) ;
	// au-delà, il est considéré abandonné et un nouveau peut être ouvert.
	PendingReuseWindow = 15 * time.Minute

	ProviderCinetPay = "cinetpay"
)

// SystemActorID : auteur des écritures produites sans intervention humaine (paiement confirmé par le prestataire).
// Les colonnes `created_by` exigent un identifiant ; l'audit le signale comme « système ».
const SystemActorID = "00000000-0000-0000-0000-000000000000"

type PaymentSettings struct {
	MobileMoneyEnabled                                          bool
	BankName, AccountHolder, IBAN, BIC, AccountNumber, BankInfo string
	DepositCategoryID, TotalCategoryID                          *string
	MobileMoneyAccountID, BankTransferAccountID, JournalID      *string
	UpdatedAt                                                   *time.Time
}

// AccountingReady : tout ce qu'il faut pour enregistrer un encaissement, quel que soit le moyen et le montant demandé.
func (p *PaymentSettings) AccountingReady() bool {
	return p.DepositCategoryID != nil && p.TotalCategoryID != nil && p.MobileMoneyAccountID != nil && p.BankTransferAccountID != nil && p.JournalID != nil
}

// BankReady : de quoi faire un virement (titulaire et au moins un numéro).
func (p *PaymentSettings) BankReady() bool {
	return strings.TrimSpace(p.AccountHolder) != "" && (strings.TrimSpace(p.IBAN) != "" || strings.TrimSpace(p.AccountNumber) != "")
}

func (p *PaymentSettings) Normalize() {
	for _, f := range []*string{&p.BankName, &p.AccountHolder, &p.BankInfo} {
		*f = strings.TrimSpace(*f)
	}
	// IBAN, BIC et RIB : sans espaces, en majuscules (ainsi saisis, ainsi recopiés par le client).
	clean := func(v string) string { return strings.ToUpper(strings.Join(strings.Fields(v), "")) }
	p.IBAN, p.BIC, p.AccountNumber = clean(p.IBAN), clean(p.BIC), clean(p.AccountNumber)
}

func (p *PaymentSettings) Validate() error {
	var f fieldErrs
	if len([]rune(p.BankName)) > 120 {
		f.add("/bankName", "120 caractères au plus")
	}
	if len([]rune(p.AccountHolder)) > 120 {
		f.add("/accountHolder", "120 caractères au plus")
	}
	if len(p.IBAN) > 40 || (p.IBAN != "" && !alnum(p.IBAN)) {
		f.add("/iban", "lettres et chiffres uniquement, 40 au plus")
	}
	if p.BIC != "" && (len(p.BIC) != 8 && len(p.BIC) != 11 || !alnum(p.BIC)) {
		f.add("/bic", "8 ou 11 lettres et chiffres")
	}
	if len(p.AccountNumber) > 40 || (p.AccountNumber != "" && !alnum(p.AccountNumber)) {
		f.add("/accountNumber", "lettres et chiffres uniquement, 40 au plus")
	}
	if len([]rune(p.BankInfo)) > 1000 {
		f.add("/bankInstructions", "1000 caractères au plus")
	}
	return f.err("réglages de paiement invalides")
}

func alnum(s string) bool {
	for _, r := range s {
		if !(r >= '0' && r <= '9' || r >= 'A' && r <= 'Z') {
			return false
		}
	}
	return true
}

type QuotePayment struct {
	ID, RequestID, QuoteNumber, DueKind, Method, Status string
	AmountDue, Amount                                   int64
	Currency, CustomerEmail, CustomerName               string
	Provider, MerchantTxID, ProviderTxID, PaymentURL    *string
	NotifyTokenHash                                     []byte
	PayerPhone, FailureReason, Note                     *string
	OperationID, DecidedBy                              *string
	CreatedAt                                           time.Time
	SettledAt                                           *time.Time
}

// Open : le paiement peut encore aboutir.
func (q *QuotePayment) Open() bool {
	return q.Status == PayPending || q.Status == PayAwaitingConfirmation
}

// Remaining : ce qui reste à payer sur le montant demandé. Les paiements en cours COMPTENT (on ne laisse pas payer
// deux fois la même somme pendant qu'un virement attend sa confirmation) ; `exclude` écarte un paiement donné.
func Remaining(due int64, payments []*QuotePayment, exclude string) int64 {
	r := due
	for _, p := range payments {
		if p.ID != exclude && (p.Status == PaySucceeded || p.Open()) {
			r -= p.Amount
		}
	}
	if r < 0 {
		return 0
	}
	return r
}

// Paid : somme encaissée.
func Paid(payments []*QuotePayment) int64 {
	var t int64
	for _, p := range payments {
		if p.Status == PaySucceeded {
			t += p.Amount
		}
	}
	return t
}

// ProviderAmountOK : le prestataire accepte-t-il ce montant ? Au-delà de la limite, seul le virement est proposé.
func ProviderAmountOK(amount int64) (ok bool, reason string) {
	switch {
	case amount < ProviderMinAmount:
		return false, "under_limit"
	case amount > ProviderMaxAmount:
		return false, "over_limit"
	}
	return true, ""
}

// SplitName : prénom et nom pour le prestataire (2 caractères au moins chacun). Un nom en un seul mot sert aux deux :
// rien n'est inventé.
func SplitName(full string) (first, last string) {
	parts := strings.Fields(full)
	switch len(parts) {
	case 0:
		return "", ""
	case 1:
		return parts[0], parts[0]
	}
	return parts[0], strings.Join(parts[1:], " ")
}
