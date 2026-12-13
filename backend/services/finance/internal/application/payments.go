package application

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/pkg/events"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Paiement des devis (décision du 7 déc. 2026).
//
// Règles :
//   - le MONTANT vient du devis envoyé (lu par le gateway) ; ce service retranche ce qui est payé ou en cours, sous
//     verrou par demande, et refuse tout dépassement ;
//   - un paiement Mobile Money n'est JAMAIS cru sur parole : notification ou retour du client déclenchent une
//     relecture du statut chez le prestataire ;
//   - l'argent reçu fait foi : un paiement abandonné que le prestataire confirme plus tard est encaissé quand même ;
//   - l'encaissement produit une opération de recette dont l'écriture reste en BROUILLON ; un échec comptable
//     (réglages absents, période close) ne remet jamais en cause le paiement : il se rattrape depuis le backoffice.

const EvQuotePaymentConfirmed = "payment.quote_payment_confirmed.v1"

// PaymentProvider : prestataire Mobile Money. nil = Mobile Money indisponible.
type PaymentProvider interface {
	Name() string
	Sandbox() bool
	Initialize(ctx context.Context, p ProviderPayment) (*ProviderInit, error)
	Status(ctx context.Context, merchantTxID string) (*ProviderStatus, error)
	ParseNotification(body []byte) (*ProviderNotification, error)
}

type ProviderPayment struct {
	MerchantTxID, Currency, Lang, Designation string
	Amount                                    int64
	Email, FirstName, LastName, Phone         string
	SuccessURL, FailedURL, NotifyURL          string
}

type ProviderInit struct{ ProviderTxID, PaymentURL, NotifyToken string }

// ProviderStatus : Status vaut succeeded, failed, expired ou pending.
type ProviderStatus struct{ Status, Label, ProviderTxID, PayerPhone string }

type ProviderNotification struct{ NotifyToken, MerchantTxID, ProviderTxID string }

type StartPaymentInput struct {
	RequestID, QuoteNumber, DueKind, Method          string
	AmountDue                                        int64
	CustomerEmail, CustomerName, CustomerPhone, Lang string
	ReturnURL                                        string
}

type PaymentFilter struct {
	RequestID  *string
	RequestIDs []string
	Status     *string
}

// PaymentSettingsView : réglages + état du prestataire (lecture seule).
type PaymentSettingsView struct {
	domain.PaymentSettings
	ProviderConfigured, ProviderSandbox bool
}

var systemActor = Actor{ID: domain.SystemActorID}

// ── réglages ────────────────────────────────────────────────────────────────

func (s *Service) providerReady() bool { return s.Provider != nil && s.NotifyURL != "" }

func (s *Service) GetPaymentSettings(ctx context.Context) (*PaymentSettingsView, error) {
	p, err := s.Store.GetPaymentSettings(ctx)
	if err != nil {
		return nil, fail(err)
	}
	v := &PaymentSettingsView{PaymentSettings: *p, ProviderConfigured: s.providerReady()}
	if s.Provider != nil {
		v.ProviderSandbox = s.Provider.Sandbox()
	}
	return v, nil
}

func (s *Service) PutPaymentSettings(ctx context.Context, a Actor, in domain.PaymentSettings) (*PaymentSettingsView, error) {
	in.Normalize()
	if err := in.Validate(); err != nil {
		return nil, err
	}
	err := s.tx(ctx, func(ctx context.Context) error {
		for ptr, id := range map[string]*string{"/depositCategoryId": in.DepositCategoryID, "/totalCategoryId": in.TotalCategoryID} {
			if id == nil {
				continue
			}
			c, err := s.Store.OpCategoryByID(ctx, *id)
			if err != nil || !c.Active || c.Kind != domain.KindIncome {
				return invalid(ptr, "catégorie de recette introuvable ou inactive")
			}
		}
		for ptr, id := range map[string]*string{"/mobileMoneyAccountId": in.MobileMoneyAccountID, "/bankTransferAccountId": in.BankTransferAccountID} {
			if id == nil {
				continue
			}
			acc, err := s.Store.AccountByID(ctx, *id)
			if err != nil || !acc.Active || acc.Kind != "asset" {
				return invalid(ptr, "compte de trésorerie introuvable, inactif ou qui n'est pas un compte d'actif")
			}
		}
		if in.JournalID != nil {
			j, err := s.Store.JournalByID(ctx, *in.JournalID)
			if err != nil || !j.Active {
				return invalid("/journalId", "journal introuvable ou inactif")
			}
		}
		before, err := s.Store.GetPaymentSettings(ctx)
		if err != nil {
			return err
		}
		if err := s.Store.PutPaymentSettings(ctx, &in, a.ID); err != nil {
			return err
		}
		return s.audit(ctx, a, "finance.payment_settings.update", "finance_payment_settings", "payment", paySettingsSnap(before), paySettingsSnap(&in))
	})
	if err != nil {
		return nil, err
	}
	return s.GetPaymentSettings(ctx)
}

// L'audit ne garde que l'essentiel : les coordonnées bancaires y figurent (elles sont publiques pour les clients).
func paySettingsSnap(p *domain.PaymentSettings) map[string]any {
	return map[string]any{"mobileMoney": p.MobileMoneyEnabled, "bank": p.BankName, "holder": p.AccountHolder, "iban": p.IBAN, "bic": p.BIC, "rib": p.AccountNumber,
		"depositCategory": strOrNil(p.DepositCategoryID), "totalCategory": strOrNil(p.TotalCategoryID), "mmAccount": strOrNil(p.MobileMoneyAccountID),
		"bankAccount": strOrNil(p.BankTransferAccountID), "journal": strOrNil(p.JournalID)}
}

// ── paiement par le client ──────────────────────────────────────────────────

var designationUnsafe = regexp.MustCompile(`[^\p{L}\p{N} .\-]+`)

func newMerchantTxID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return "FFQ" + strings.ToUpper(hex.EncodeToString(b)) // 27 caractères (≤ 30 exigés par CinetPay)
}

func tokenHash(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

func unavailable(msg string) error {
	return apperr.New(codes.Unavailable, "PAYMENT_PROVIDER_UNAVAILABLE", msg)
}

// StartQuotePayment ouvre un paiement : page CinetPay (Mobile Money) ou déclaration de virement.
func (s *Service) StartQuotePayment(ctx context.Context, in StartPaymentInput) (*domain.QuotePayment, *string, error) {
	switch {
	case in.RequestID == "" || in.QuoteNumber == "":
		return nil, nil, invalid("/requestId", "demande ou numéro de devis manquant")
	case in.Method != domain.PayMobileMoney && in.Method != domain.PayBankTransfer:
		return nil, nil, invalid("/method", "mobile_money ou bank_transfer")
	case in.DueKind != domain.DueDeposit && in.DueKind != domain.DueTotal:
		return nil, nil, invalid("/dueKind", "deposit ou total")
	case in.AmountDue <= 0:
		return nil, nil, precondition("ce devis n'a pas de montant à payer")
	case !strings.Contains(in.CustomerEmail, "@"):
		return nil, nil, invalid("/customerEmail", "adresse du client manquante")
	}
	set, err := s.Store.GetPaymentSettings(ctx)
	if err != nil {
		return nil, nil, fail(err)
	}
	if in.Method == domain.PayMobileMoney && (!set.MobileMoneyEnabled || !s.providerReady()) {
		return nil, nil, precondition("le paiement Mobile Money n'est pas disponible pour le moment")
	}
	if in.Method == domain.PayBankTransfer && !set.BankReady() {
		return nil, nil, precondition("les coordonnées bancaires ne sont pas encore renseignées")
	}
	// Les paiements Mobile Money encore ouverts sont relus chez le prestataire AVANT de calculer le reste : un
	// paiement abouti entre-temps ne doit pas être redemandé.
	if err := s.refreshOpen(ctx, in.RequestID); err != nil {
		return nil, nil, err
	}

	var out *domain.QuotePayment
	var reuse bool
	err = s.tx(ctx, func(ctx context.Context) error {
		if err := s.Store.LockQuotePayments(ctx, in.RequestID); err != nil {
			return err
		}
		list, err := s.Store.QuotePayments(ctx, PaymentFilter{RequestID: &in.RequestID}, 1000, 0)
		if err != nil {
			return err
		}
		now := s.Now()
		for _, p := range list {
			if p.Method != domain.PayMobileMoney || p.Status != domain.PayPending {
				continue
			}
			if now.Sub(p.CreatedAt) > domain.PendingReuseWindow {
				// Abandonné : il libère le montant. S'il est payé plus tard, la notification l'encaissera quand même.
				p.Status, p.FailureReason = domain.PayCancelled, ptr("abandonné (aucun paiement après 15 minutes)")
				if err := s.Store.UpdateQuotePayment(ctx, p); err != nil {
					return err
				}
			} else if in.Method == domain.PayMobileMoney && p.AmountDue == in.AmountDue && p.DueKind == in.DueKind {
				if p.PaymentURL == nil {
					return conflict("un paiement est en cours d'ouverture : réessayez dans quelques secondes")
				}
				out, reuse = p, true
				return nil
			}
		}
		for _, p := range list {
			if p.Method == domain.PayBankTransfer && p.Status == domain.PayAwaitingConfirmation {
				return conflict("un virement est déjà déclaré pour ce devis : il attend la confirmation de notre équipe")
			}
		}
		remaining := domain.Remaining(in.AmountDue, list, "")
		if remaining <= 0 {
			return conflict("ce montant est déjà payé (ou un paiement est en cours)")
		}
		if in.Method == domain.PayMobileMoney {
			if ok, reason := domain.ProviderAmountOK(remaining); !ok {
				msg := "montant supérieur au plafond Mobile Money (2 500 000 F CFA) : payez par virement bancaire"
				if reason == "under_limit" {
					msg = "montant inférieur au minimum Mobile Money (100 F CFA)"
				}
				return apperr.New(codes.FailedPrecondition, apperr.CodeConflict, msg).
					WithFields(apperr.Field{Pointer: "/method", Code: strings.ToUpper(reason), Message: msg})
			}
		}
		st, err := s.Store.GetSettings(ctx)
		if err != nil {
			return err
		}
		p := &domain.QuotePayment{ID: s.NewID(), RequestID: in.RequestID, QuoteNumber: in.QuoteNumber, DueKind: in.DueKind, Method: in.Method,
			AmountDue: in.AmountDue, Amount: remaining, Currency: st.BaseCurrency, CustomerEmail: strings.TrimSpace(in.CustomerEmail),
			CustomerName: strings.TrimSpace(in.CustomerName), CreatedAt: now}
		if in.Method == domain.PayMobileMoney {
			p.Status, p.Provider, p.MerchantTxID = domain.PayPending, ptr(s.Provider.Name()), ptr(newMerchantTxID())
		} else {
			p.Status = domain.PayAwaitingConfirmation
		}
		if err := s.Store.CreateQuotePayment(ctx, p); err != nil {
			return err
		}
		out = p
		return s.audit(ctx, systemActor, "finance.quote_payment.start", "finance_quote_payment", p.ID, nil,
			map[string]any{"request": p.RequestID, "quote": p.QuoteNumber, "method": p.Method, "amount": p.Amount, "due": p.DueKind})
	})
	if err != nil {
		return nil, nil, err
	}
	if in.Method == domain.PayBankTransfer || reuse {
		return out, out.PaymentURL, nil
	}

	// Ouverture chez le prestataire HORS transaction (appel réseau) ; la ligne existe déjà, ce qui empêche un doublon.
	first, last := domain.SplitName(out.CustomerName)
	if len([]rune(first)) < 2 || len([]rune(last)) < 2 {
		first, last = domain.SplitName(out.CustomerEmail[:strings.Index(out.CustomerEmail, "@")])
	}
	lang := "fr"
	if in.Lang == "en" {
		lang = "en"
	}
	what := map[string]string{domain.DueDeposit: "acompte", domain.DueTotal: "reglement"}[out.DueKind]
	back := in.ReturnURL + "?p=" + out.ID
	init, perr := s.Provider.Initialize(ctx, ProviderPayment{MerchantTxID: *out.MerchantTxID, Currency: out.Currency, Lang: lang,
		Designation: strings.TrimSpace(designationUnsafe.ReplaceAllString("Devis "+out.QuoteNumber+" "+what, " ")), Amount: out.Amount,
		Email: out.CustomerEmail, FirstName: first, LastName: last, Phone: strings.ReplaceAll(in.CustomerPhone, " ", ""),
		SuccessURL: back, FailedURL: back, NotifyURL: s.NotifyURL})
	if perr != nil {
		slog.Warn("paiement : ouverture refusée par le prestataire", "payment", out.ID, "err", perr.Error())
		_ = s.tx(ctx, func(ctx context.Context) error {
			p, err := s.Store.QuotePaymentByID(ctx, out.ID, true)
			if err != nil {
				return err
			}
			p.Status, p.FailureReason = domain.PayFailed, ptr("ouverture impossible chez le prestataire")
			return s.Store.UpdateQuotePayment(ctx, p)
		})
		return nil, nil, unavailable("le service de paiement Mobile Money ne répond pas : réessayez plus tard ou payez par virement")
	}
	err = s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.QuotePaymentByID(ctx, out.ID, true)
		if err != nil {
			return err
		}
		p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash = nonEmpty(init.ProviderTxID), ptr(init.PaymentURL), tokenHash(init.NotifyToken)
		if err := s.Store.UpdateQuotePayment(ctx, p); err != nil {
			return err
		}
		out = p
		return nil
	})
	if err != nil {
		return nil, nil, err
	}
	return out, out.PaymentURL, nil
}

func ptr(v string) *string { return &v }

func nonEmpty(v string) *string {
	if v == "" {
		return nil
	}
	return &v
}

// refreshOpen relit chez le prestataire les paiements Mobile Money ouverts d'une demande.
func (s *Service) refreshOpen(ctx context.Context, requestID string) error {
	if s.Provider == nil {
		return nil
	}
	list, err := s.Store.QuotePayments(ctx, PaymentFilter{RequestID: &requestID}, 1000, 0)
	if err != nil {
		return fail(err)
	}
	for _, p := range list {
		if p.Method == domain.PayMobileMoney && p.Status == domain.PayPending && p.MerchantTxID != nil {
			if _, err := s.refresh(ctx, p.ID); err != nil {
				return err
			}
		}
	}
	return nil
}

// CheckQuotePayment : retour du client ou bouton du backoffice. Relit le prestataire si le paiement est ouvert.
func (s *Service) CheckQuotePayment(ctx context.Context, id string) (*domain.QuotePayment, error) {
	return s.refresh(ctx, id)
}

func (s *Service) refresh(ctx context.Context, id string) (*domain.QuotePayment, error) {
	p, err := s.Store.QuotePaymentByID(ctx, id, false)
	if err != nil {
		return nil, fail(err)
	}
	if p.Method != domain.PayMobileMoney || p.MerchantTxID == nil || s.Provider == nil || p.Status == domain.PaySucceeded {
		return p, nil
	}
	st, err := s.Provider.Status(ctx, *p.MerchantTxID)
	if err != nil {
		slog.Warn("paiement : statut illisible chez le prestataire", "payment", p.ID, "err", err.Error())
		return nil, unavailable("le service de paiement Mobile Money ne répond pas : réessayez dans un instant")
	}
	return s.applyProviderStatus(ctx, id, st)
}

func (s *Service) applyProviderStatus(ctx context.Context, id string, st *ProviderStatus) (*domain.QuotePayment, error) {
	var out *domain.QuotePayment
	succeeded := false
	err := s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.QuotePaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		out = p
		if p.Status == domain.PaySucceeded {
			return nil // déjà encaissé : une notification répétée ne fait rien de plus
		}
		if st.ProviderTxID != "" {
			p.ProviderTxID = &st.ProviderTxID
		}
		if st.PayerPhone != "" {
			p.PayerPhone = &st.PayerPhone
		}
		switch st.Status {
		case "succeeded":
			succeeded = true
			return s.settle(ctx, systemActor, p, s.Now(), nil)
		case "failed":
			if p.Status == domain.PayPending {
				p.Status, p.FailureReason = domain.PayFailed, ptr("refusé par le prestataire ("+st.Label+")")
			}
		case "expired":
			if p.Status == domain.PayPending {
				p.Status, p.FailureReason = domain.PayCancelled, ptr("expiré chez le prestataire")
			}
		}
		return s.Store.UpdateQuotePayment(ctx, p)
	})
	if err != nil {
		return nil, err
	}
	if succeeded {
		s.recordAccountingQuietly(ctx, systemActor, out.ID)
		return s.Store.QuotePaymentByID(ctx, out.ID, false)
	}
	return out, nil
}

// settle : le paiement est ENCAISSÉ (dans la transaction de l'appelant) ; l'e-mail au client part par l'outbox.
func (s *Service) settle(ctx context.Context, a Actor, p *domain.QuotePayment, at time.Time, note *string) error {
	wasCancelled := p.Status == domain.PayCancelled || p.Status == domain.PayFailed
	p.Status, p.SettledAt, p.FailureReason = domain.PaySucceeded, &at, nil
	if note != nil {
		p.Note = note
	}
	if a.ID != domain.SystemActorID {
		p.DecidedBy = &a.ID
	}
	if err := s.Store.UpdateQuotePayment(ctx, p); err != nil {
		return err
	}
	list, err := s.Store.QuotePayments(ctx, PaymentFilter{RequestID: &p.RequestID}, 1000, 0)
	if err != nil {
		return err
	}
	remaining := p.AmountDue - domain.Paid(list)
	if remaining < 0 {
		remaining = 0
	}
	if wasCancelled {
		slog.Warn("paiement : encaissé après abandon ; vérifier un éventuel trop-perçu", "payment", p.ID, "request", p.RequestID)
	}
	msg := &eventsv1.QuotePaymentConfirmed{PaymentId: p.ID, RequestId: p.RequestID, QuoteNumber: p.QuoteNumber, Email: p.CustomerEmail, Name: p.CustomerName,
		Locale: "fr", Amount: p.Amount, Currency: p.Currency, Method: p.Method, DueKind: p.DueKind, Remaining: remaining, At: timestamppb.New(at)}
	if err := s.Events.Publish(ctx, events.Event{Type: EvQuotePaymentConfirmed, AggregateID: p.ID, ActorType: "system", Locale: "fr", Payload: msg}); err != nil {
		return apperr.Internal(err)
	}
	return s.audit(ctx, a, "finance.quote_payment.settle", "finance_quote_payment", p.ID, nil,
		map[string]any{"amount": p.Amount, "method": p.Method, "quote": p.QuoteNumber, "at": at.Format(time.RFC3339)})
}

// HandlePaymentNotification : notification du prestataire. Une notification inconnue ou dont le jeton ne correspond
// pas est ignorée sans erreur (rien n'est révélé) ; seule une panne de relecture renvoie une erreur (le prestataire
// réessaiera).
func (s *Service) HandlePaymentNotification(ctx context.Context, provider string, body []byte) error {
	if s.Provider == nil || provider != s.Provider.Name() {
		return nil
	}
	n, err := s.Provider.ParseNotification(body)
	if err != nil {
		slog.Info("paiement : notification illisible ignorée", "err", err.Error())
		return nil
	}
	p, err := s.Store.QuotePaymentByMerchantTx(ctx, n.MerchantTxID)
	if errors.Is(err, ErrNotFound) {
		return s.handleOrderNotification(ctx, n) // paiement d'une commande (identifiant « FFO… »)
	}
	if err != nil {
		return fail(err)
	}
	if len(p.NotifyTokenHash) == 0 || subtle.ConstantTimeCompare(p.NotifyTokenHash, tokenHash(n.NotifyToken)) != 1 {
		slog.Warn("paiement : notification au jeton invalide ignorée", "payment", p.ID)
		return nil
	}
	_, err = s.refresh(ctx, p.ID)
	return err
}

// ── équipe ──────────────────────────────────────────────────────────────────

func (s *Service) ListQuotePayments(ctx context.Context, f PaymentFilter, page, size int) (*Page[*domain.QuotePayment], error) {
	page, size = paging(page, size)
	if f.Status != nil && !oneOfStr(*f.Status, domain.PayPending, domain.PayAwaitingConfirmation, domain.PaySucceeded, domain.PayFailed, domain.PayCancelled) {
		return nil, invalid("/status", "statut inconnu")
	}
	if f.RequestID == nil && len(f.RequestIDs) > 0 {
		size = 1000 // suivi client : toutes les lignes de ses demandes
	}
	items, err := s.Store.QuotePayments(ctx, f, size, (page-1)*size)
	if err != nil {
		return nil, fail(err)
	}
	total, err := s.Store.CountQuotePayments(ctx, f)
	if err != nil {
		return nil, fail(err)
	}
	return pageOf(items, total, page, size), nil
}

func oneOfStr(v string, set ...string) bool {
	for _, x := range set {
		if v == x {
			return true
		}
	}
	return false
}

// ConfirmQuotePayment : l'équipe a vu le virement sur le relevé.
func (s *Service) ConfirmQuotePayment(ctx context.Context, a Actor, id, receivedOn, note string) (*domain.QuotePayment, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	day, err := time.Parse(domain.DateLayout, strings.TrimSpace(receivedOn))
	if err != nil {
		return nil, invalid("/receivedOn", "date AAAA-MM-JJ")
	}
	if day.After(s.Now()) {
		return nil, invalid("/receivedOn", "la date de réception ne peut pas être dans le futur")
	}
	err = s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.QuotePaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		if p.Method != domain.PayBankTransfer || p.Status != domain.PayAwaitingConfirmation {
			return precondition("seul un virement déclaré et non encore confirmé peut être confirmé")
		}
		var n *string
		if t := strings.TrimSpace(note); t != "" {
			if len([]rune(t)) > 500 {
				return invalid("/note", "500 caractères au plus")
			}
			n = &t
		}
		return s.settle(ctx, a, p, day, n)
	})
	if err != nil {
		return nil, err
	}
	s.recordAccountingQuietly(ctx, a, id)
	return s.Store.QuotePaymentByID(ctx, id, false)
}

// RejectQuotePayment : virement déclaré mais jamais reçu. Le client peut alors déclarer ou payer à nouveau.
func (s *Service) RejectQuotePayment(ctx context.Context, a Actor, id, reason string) (*domain.QuotePayment, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	reason = strings.TrimSpace(reason)
	if n := len([]rune(reason)); n < 3 || n > 500 {
		return nil, invalid("/reason", "motif de 3 à 500 caractères")
	}
	var out *domain.QuotePayment
	err := s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.QuotePaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		if p.Method != domain.PayBankTransfer || p.Status != domain.PayAwaitingConfirmation {
			return precondition("seul un virement déclaré et non encore confirmé peut être refusé")
		}
		p.Status, p.FailureReason, p.DecidedBy = domain.PayFailed, &reason, &a.ID
		if err := s.Store.UpdateQuotePayment(ctx, p); err != nil {
			return err
		}
		out = p
		return s.audit(ctx, a, "finance.quote_payment.reject", "finance_quote_payment", p.ID, nil, map[string]any{"reason": reason})
	})
	return out, err
}

// ── comptabilité ────────────────────────────────────────────────────────────

func (s *Service) recordAccountingQuietly(ctx context.Context, a Actor, id string) {
	if _, err := s.RecordQuotePaymentAccounting(ctx, a, id); err != nil {
		slog.Warn("paiement encaissé sans écriture : à enregistrer depuis le backoffice", "payment", id, "err", err.Error())
	}
}

// RecordQuotePaymentAccounting crée l'opération de recette (réglée immédiatement) et son écriture en BROUILLON.
// Idempotent : rien de plus si l'opération existe déjà.
func (s *Service) RecordQuotePaymentAccounting(ctx context.Context, a Actor, id string) (*domain.QuotePayment, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	err := s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.QuotePaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		if p.Status != domain.PaySucceeded {
			return precondition("seul un paiement encaissé s'enregistre en comptabilité")
		}
		if p.OperationID != nil {
			return nil
		}
		set, err := s.Store.GetPaymentSettings(ctx)
		if err != nil {
			return err
		}
		if !set.AccountingReady() {
			return apperr.Validation("réglages comptables du paiement incomplets (catégories, comptes de trésorerie, journal)",
				apperr.Field{Pointer: "/settings", Code: "PAYMENT_ACCOUNTING_NOT_CONFIGURED", Message: "à compléter dans Finance → Paiement des devis"})
		}
		cat, label := *set.TotalCategoryID, "solde"
		if p.DueKind == domain.DueDeposit {
			cat, label = *set.DepositCategoryID, "acompte"
		} else if p.Amount == p.AmountDue {
			label = "total"
		}
		acc, how := *set.BankTransferAccountID, "virement"
		if p.Method == domain.PayMobileMoney {
			acc, how = *set.MobileMoneyAccountID, "Mobile Money"
		}
		ref := p.QuoteNumber
		op := domain.Operation{ID: s.NewID(), Kind: domain.KindIncome, OperationDate: p.SettledAt.UTC().Truncate(24 * time.Hour), CategoryID: cat,
			Label: fmt.Sprintf("Devis %s : %s (%s) — %s", p.QuoteNumber, label, how, p.CustomerName), Reference: &ref,
			AmountNet: p.Amount, CounterpartyAccountID: acc, SettlementMode: domain.SettleImmediate, CreatedBy: a.ID, CreatedAt: s.Now()}
		if err := s.prepareOperation(ctx, &op); err != nil {
			return err
		}
		if err := s.Store.CreateOperation(ctx, &op); err != nil {
			return err
		}
		if err := s.audit(ctx, a, "finance.operation.create", "finance_operation", op.ID, nil, opSnap(&op)); err != nil {
			return err
		}
		if _, err := s.GenerateOperationEntry(ctx, a, op.ID, *set.JournalID); err != nil {
			return err
		}
		p.OperationID = &op.ID
		return s.Store.UpdateQuotePayment(ctx, p)
	})
	if err != nil {
		return nil, err
	}
	return s.Store.QuotePaymentByID(ctx, id, false)
}

func sameHash(a, b []byte) bool { return subtle.ConstantTimeCompare(a, b) == 1 }
