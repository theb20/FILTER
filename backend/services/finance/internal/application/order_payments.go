package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/pkg/events"
	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	eventsv1 "github.com/theb20/FILTER/backend/pkg/gen/events/v1"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
	"google.golang.org/grpc/codes"
)

// Paiement des COMMANDES (commande directe, phase 1 — décisions du 10 déc. 2026).
//
// Règles (mêmes principes que le paiement des devis) :
//   - le montant vient de la commande, lue par le gateway dans le service orders ; un paiement déjà encaissé n'est
//     jamais redemandé ;
//   - Mobile Money n'est jamais cru sur parole : notification et retour du client déclenchent une relecture chez
//     CinetPay ;
//   - virement et paiement à la livraison sont confirmés par l'équipe (« Marquer payé ») ;
//   - un paiement encaissé publie `payment.succeeded.v1` (même transaction, outbox) : le service orders passe la
//     commande « payée ».

const (
	EvPaymentSucceeded = "payment.succeeded.v1"
	EvPaymentFailed    = "payment.failed.v1"
)

type OrderPaymentMethod struct {
	Code, Kind, DisplayName string
	Countries               []string
	RequiresPayerPhone      bool
	MinAmount, MaxAmount    *int64
}

type CreateOrderPaymentInput struct {
	OrderID, OrderNumber, UserID      string
	Amount                            int64
	MethodCode, ReturnURL             string
	PayerPhone                        string
	IdempotencyKey                    string
	CustomerEmail, CustomerName, Lang string
	ExpiresAt                         *time.Time
}

type OrderPaymentFilter struct {
	Query    string
	Status   *string
	OrderID  *string
	From, To *time.Time
}

// ── réglages ────────────────────────────────────────────────────────────────

func (s *Service) OrderPaymentSettings(ctx context.Context) (*domain.OrderPaymentSettings, error) {
	p, err := s.Store.GetOrderPaymentSettings(ctx)
	return p, fail(err)
}

func (s *Service) PutOrderPaymentSettings(ctx context.Context, a Actor, in domain.OrderPaymentSettings) (*domain.OrderPaymentSettings, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	if in.EnabledKinds == nil {
		in.EnabledKinds = []string{}
	}
	if in.CODZoneCodes == nil {
		in.CODZoneCodes = []string{}
	}
	if err := in.Validate(); err != nil {
		return nil, err
	}
	err := s.tx(ctx, func(ctx context.Context) error {
		before, err := s.Store.GetOrderPaymentSettings(ctx)
		if err != nil {
			return err
		}
		if err := s.Store.PutOrderPaymentSettings(ctx, &in, a.ID); err != nil {
			return err
		}
		return s.audit(ctx, a, "finance.order_payment_settings.update", "finance_payment_settings", "order", opSettingsSnap(before), opSettingsSnap(&in))
	})
	if err != nil {
		return nil, err
	}
	return s.OrderPaymentSettings(ctx)
}

func opSettingsSnap(p *domain.OrderPaymentSettings) map[string]any {
	kinds := make([]any, 0, len(p.EnabledKinds))
	for _, k := range p.EnabledKinds {
		kinds = append(kinds, k)
	}
	zones := make([]any, 0, len(p.CODZoneCodes))
	for _, z := range p.CODZoneCodes {
		zones = append(zones, z)
	}
	var max any
	if p.CODMaxAmount != nil {
		max = float64(*p.CODMaxAmount)
	}
	return map[string]any{"kinds": kinds, "mmMinutes": float64(p.MobileMoneyMinutes), "bankDays": float64(p.BankTransferBusinessDays), "codMax": max, "codZones": zones}
}

// ── moyens proposés ─────────────────────────────────────────────────────────

// PaymentMethods : moyens RÉELLEMENT utilisables pour ce pays, ce montant et cette zone.
func (s *Service) PaymentMethods(ctx context.Context, country string, amount int64, zone string) ([]OrderPaymentMethod, error) {
	set, err := s.Store.GetOrderPaymentSettings(ctx)
	if err != nil {
		return nil, fail(err)
	}
	bank, err := s.Store.GetPaymentSettings(ctx)
	if err != nil {
		return nil, fail(err)
	}
	country = strings.ToUpper(strings.TrimSpace(country))
	countries := []string{}
	if country != "" {
		countries = append(countries, country)
	}
	out := []OrderPaymentMethod{}
	if set.Enabled(domain.KindMobileMoney) && bank.MobileMoneyEnabled && s.providerReady() {
		lo, hi := int64(domain.ProviderMinAmount), int64(domain.ProviderMaxAmount)
		out = append(out, OrderPaymentMethod{Code: domain.CodeMobileMoney, Kind: domain.KindMobileMoney, DisplayName: "Mobile Money (Orange, MTN, Moov, Wave)",
			Countries: countries, MinAmount: &lo, MaxAmount: &hi})
	}
	if set.Enabled(domain.KindBankTransfer) && bank.BankReady() {
		out = append(out, OrderPaymentMethod{Code: domain.CodeBankTransfer, Kind: domain.KindBankTransfer, DisplayName: "Virement bancaire", Countries: countries})
	}
	if amount <= 0 || set.CODAllowed(amount, zone) {
		if set.Enabled(domain.KindCashOnDelivery) {
			out = append(out, OrderPaymentMethod{Code: domain.CodeCashOnDelivery, Kind: domain.KindCashOnDelivery, DisplayName: "Paiement à la livraison",
				Countries: countries, MaxAmount: set.CODMaxAmount})
		}
	}
	return out, nil
}

// PaymentWindow : fin du délai de paiement d'une nouvelle commande (nil : pas d'échéance).
func (s *Service) PaymentWindow(ctx context.Context, kind string) (*time.Time, error) {
	set, err := s.Store.GetOrderPaymentSettings(ctx)
	if err != nil {
		return nil, fail(err)
	}
	now := s.Now()
	switch kind {
	case domain.KindMobileMoney:
		t := now.Add(time.Duration(set.MobileMoneyMinutes) * time.Minute)
		return &t, nil
	case domain.KindBankTransfer:
		t := domain.AddBusinessDays(now, set.BankTransferBusinessDays)
		return &t, nil
	}
	return nil, nil
}

func kindOfCode(code string) string {
	switch code {
	case domain.CodeMobileMoney:
		return domain.KindMobileMoney
	case domain.CodeBankTransfer:
		return domain.KindBankTransfer
	case domain.CodeCashOnDelivery:
		return domain.KindCashOnDelivery
	}
	return ""
}

func formatXOF(v int64) string {
	s := strconv.FormatInt(v, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteRune(' ')
		}
		b.WriteRune(r)
	}
	return b.String() + " F CFA"
}

// BankInstructions : texte des instructions de virement (référence = numéro de commande).
func BankInstructions(set *domain.PaymentSettings, number string, amount int64) string {
	lines := []string{fmt.Sprintf("Virez %s en indiquant la référence %s.", formatXOF(amount), number), "Titulaire : " + set.AccountHolder}
	if set.BankName != "" {
		lines = append(lines, "Banque : "+set.BankName)
	}
	if set.IBAN != "" {
		lines = append(lines, "IBAN : "+set.IBAN)
	}
	if set.BIC != "" {
		lines = append(lines, "BIC : "+set.BIC)
	}
	if set.AccountNumber != "" {
		lines = append(lines, "RIB : "+set.AccountNumber)
	}
	if set.BankInfo != "" {
		lines = append(lines, set.BankInfo)
	}
	return strings.Join(lines, "\n")
}

// ── création ────────────────────────────────────────────────────────────────

// CreateOrderPayment ouvre le paiement d'une commande. Idempotent par (client, clé). Renvoie aussi les instructions de
// virement quand il y a lieu.
func (s *Service) CreateOrderPayment(ctx context.Context, in CreateOrderPaymentInput) (*domain.OrderPayment, string, error) {
	kind := kindOfCode(in.MethodCode)
	switch {
	case in.OrderID == "" || in.OrderNumber == "" || in.UserID == "":
		return nil, "", invalid("/orderId", "commande inconnue")
	case kind == "":
		return nil, "", invalid("/methodCode", "moyen de paiement inconnu")
	case in.Amount <= 0:
		return nil, "", precondition("rien à payer pour cette commande")
	case !strings.Contains(in.CustomerEmail, "@"):
		return nil, "", invalid("/customerEmail", "adresse du client manquante")
	case strings.TrimSpace(in.IdempotencyKey) == "":
		return nil, "", invalid("/idempotencyKey", "clé d'idempotence manquante")
	}
	if p, err := s.Store.OrderPaymentByKey(ctx, in.UserID, in.IdempotencyKey); err == nil {
		return s.withInstructions(ctx, p)
	} else if !errors.Is(err, ErrNotFound) {
		return nil, "", fail(err)
	}
	set, err := s.Store.GetOrderPaymentSettings(ctx)
	if err != nil {
		return nil, "", fail(err)
	}
	bank, err := s.Store.GetPaymentSettings(ctx)
	if err != nil {
		return nil, "", fail(err)
	}
	switch kind {
	case domain.KindMobileMoney:
		if !set.Enabled(kind) || !bank.MobileMoneyEnabled || !s.providerReady() {
			return nil, "", precondition("le paiement Mobile Money n'est pas disponible pour le moment")
		}
		if ok, reason := domain.ProviderAmountOK(in.Amount); !ok {
			msg := "montant supérieur au plafond Mobile Money (2 500 000 F CFA) : payez par virement bancaire"
			if reason == "under_limit" {
				msg = "montant inférieur au minimum Mobile Money (100 F CFA)"
			}
			return nil, "", apperr.New(codes.FailedPrecondition, apperr.CodeConflict, msg).
				WithFields(apperr.Field{Pointer: "/methodCode", Code: strings.ToUpper(reason), Message: msg})
		}
	case domain.KindBankTransfer:
		if !set.Enabled(kind) || !bank.BankReady() {
			return nil, "", precondition("le virement bancaire n'est pas disponible pour le moment")
		}
	case domain.KindCashOnDelivery:
		if !set.Enabled(kind) {
			return nil, "", precondition("le paiement à la livraison n'est pas proposé")
		}
	}
	// Mobile Money encore ouvert : relu chez le prestataire avant d'en ouvrir un autre (un paiement abouti entre-temps ne
	// doit pas être redemandé).
	if err := s.refreshOrderOpen(ctx, in.OrderID); err != nil {
		return nil, "", err
	}

	var out *domain.OrderPayment
	reuse := false
	err = s.tx(ctx, func(ctx context.Context) error {
		if err := s.Store.LockOrderPayments(ctx, in.OrderID); err != nil {
			return err
		}
		list, err := s.Store.OrderPayments(ctx, OrderPaymentFilter{OrderID: &in.OrderID}, 1000, 0)
		if err != nil {
			return err
		}
		now := s.Now()
		for _, p := range list {
			switch {
			case p.Status == domain.IntentSucceeded:
				return apperr.New(codes.Aborted, "ALREADY_PAID", "cette commande est déjà payée")
			case p.Kind == domain.KindMobileMoney && p.Status == domain.IntentRequiresAction:
				if now.Sub(p.CreatedAt) > domain.PendingReuseWindow {
					p.Status, p.FailureReason = domain.IntentCancelled, ptr("abandonné (aucun paiement après 15 minutes)")
					if err := s.Store.UpdateOrderPayment(ctx, p); err != nil {
						return err
					}
				} else if kind == domain.KindMobileMoney && p.Amount == in.Amount {
					if p.PaymentURL == nil {
						return apperr.New(codes.Aborted, apperr.CodeConflict, "un paiement est en cours d'ouverture : réessayez dans quelques secondes")
					}
					out, reuse = p, true
					return nil
				}
			case p.Open() && p.Kind == kind && kind != domain.KindMobileMoney:
				out, reuse = p, true // virement déjà annoncé ou paiement à la livraison déjà choisi : le même
				return nil
			case p.Open() && p.Kind != domain.KindMobileMoney:
				// Changement de moyen : l'ancien virement / paiement à la livraison est abandonné.
				p.Status, p.FailureReason = domain.IntentCancelled, ptr("remplacé par un autre moyen de paiement")
				if err := s.Store.UpdateOrderPayment(ctx, p); err != nil {
					return err
				}
			}
		}
		st, err := s.Store.GetSettings(ctx)
		if err != nil {
			return err
		}
		p := &domain.OrderPayment{ID: s.NewID(), OrderID: in.OrderID, OrderNumber: in.OrderNumber, UserID: in.UserID, Kind: kind, MethodCode: in.MethodCode,
			Amount: in.Amount, Currency: st.BaseCurrency, CustomerEmail: strings.TrimSpace(in.CustomerEmail), CustomerName: nonEmpty(strings.TrimSpace(in.CustomerName)),
			IdempotencyKey: in.IdempotencyKey, ExpiresAt: in.ExpiresAt, CreatedAt: now, PayerPhone: nonEmpty(strings.ReplaceAll(in.PayerPhone, " ", "")),
			Locale: customerLocale(in.Lang)}
		switch kind {
		case domain.KindMobileMoney:
			p.Status, p.Provider, p.MerchantTxID = domain.IntentRequiresAction, ptr(s.Provider.Name()), ptr("FFO"+newMerchantTxID()[3:])
		case domain.KindBankTransfer:
			p.Status = domain.IntentRequiresAction
		default:
			p.Status = domain.IntentProcessing
		}
		if err := s.Store.CreateOrderPayment(ctx, p); err != nil {
			return err
		}
		out = p
		return s.audit(ctx, systemActor, "finance.order_payment.start", "finance_order_payment", p.ID, nil,
			map[string]any{"order": p.OrderNumber, "kind": p.Kind, "amount": float64(p.Amount)})
	})
	if err != nil {
		return nil, "", err
	}
	if kind != domain.KindMobileMoney || reuse {
		return s.withInstructions(ctx, out)
	}

	// Ouverture chez CinetPay HORS transaction ; la ligne existe déjà, ce qui empêche un doublon.
	name := ""
	if out.CustomerName != nil {
		name = *out.CustomerName
	}
	first, last := domain.SplitName(name)
	if len([]rune(first)) < 2 || len([]rune(last)) < 2 {
		first, last = domain.SplitName(out.CustomerEmail[:strings.Index(out.CustomerEmail, "@")])
	}
	lang := "fr"
	if in.Lang == "en" {
		lang = "en"
	}
	back := in.ReturnURL
	if strings.Contains(back, "?") {
		back += "&p=" + out.ID
	} else {
		back += "?p=" + out.ID
	}
	phone := ""
	if out.PayerPhone != nil {
		phone = *out.PayerPhone
	}
	init, perr := s.Provider.Initialize(ctx, ProviderPayment{MerchantTxID: *out.MerchantTxID, Currency: out.Currency, Lang: lang,
		Designation: strings.TrimSpace(designationUnsafe.ReplaceAllString("Commande "+out.OrderNumber, " ")), Amount: out.Amount,
		Email: out.CustomerEmail, FirstName: first, LastName: last, Phone: phone, SuccessURL: back, FailedURL: back, NotifyURL: s.NotifyURL})
	if perr != nil {
		slog.Warn("paiement commande : ouverture refusée par le prestataire", "payment", out.ID, "err", perr.Error())
		_ = s.tx(ctx, func(ctx context.Context) error {
			p, err := s.Store.OrderPaymentByID(ctx, out.ID, true)
			if err != nil {
				return err
			}
			p.Status, p.FailureReason = domain.IntentFailed, ptr("ouverture impossible chez le prestataire")
			return s.Store.UpdateOrderPayment(ctx, p)
		})
		return nil, "", unavailable("le service de paiement Mobile Money ne répond pas : réessayez plus tard ou choisissez un autre moyen")
	}
	err = s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.OrderPaymentByID(ctx, out.ID, true)
		if err != nil {
			return err
		}
		p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash = nonEmpty(init.ProviderTxID), ptr(init.PaymentURL), tokenHash(init.NotifyToken)
		out = p
		return s.Store.UpdateOrderPayment(ctx, p)
	})
	if err != nil {
		return nil, "", err
	}
	return out, "", nil
}

func (s *Service) withInstructions(ctx context.Context, p *domain.OrderPayment) (*domain.OrderPayment, string, error) {
	if p.Kind != domain.KindBankTransfer || !p.Open() {
		return p, "", nil
	}
	bank, err := s.Store.GetPaymentSettings(ctx)
	if err != nil {
		return nil, "", fail(err)
	}
	return p, BankInstructions(bank, p.OrderNumber, p.Amount), nil
}

// ── suivi ───────────────────────────────────────────────────────────────────

// GetOrderPayment : vue client (userID non vide) ou équipe. Un Mobile Money ouvert est relu chez le prestataire.
func (s *Service) GetOrderPayment(ctx context.Context, id, userID string) (*domain.OrderPayment, string, error) {
	p, err := s.Store.OrderPaymentByID(ctx, id, false)
	if errors.Is(err, ErrNotFound) || (err == nil && userID != "" && p.UserID != userID) {
		return nil, "", apperr.NotFound("paiement introuvable")
	}
	if err != nil {
		return nil, "", fail(err)
	}
	if p.Kind == domain.KindMobileMoney && p.Status == domain.IntentRequiresAction {
		if p, err = s.refreshOrderPayment(ctx, id); err != nil {
			return nil, "", err
		}
	}
	return s.withInstructions(ctx, p)
}

func (s *Service) refreshOrderOpen(ctx context.Context, orderID string) error {
	if s.Provider == nil {
		return nil
	}
	list, err := s.Store.OrderPayments(ctx, OrderPaymentFilter{OrderID: &orderID}, 1000, 0)
	if err != nil {
		return fail(err)
	}
	for _, p := range list {
		if p.Kind == domain.KindMobileMoney && p.Status == domain.IntentRequiresAction && p.MerchantTxID != nil {
			if _, err := s.refreshOrderPayment(ctx, p.ID); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Service) refreshOrderPayment(ctx context.Context, id string) (*domain.OrderPayment, error) {
	p, err := s.Store.OrderPaymentByID(ctx, id, false)
	if err != nil {
		return nil, fail(err)
	}
	if p.Kind != domain.KindMobileMoney || p.MerchantTxID == nil || s.Provider == nil || p.Status == domain.IntentSucceeded || p.PaymentURL == nil {
		return p, nil
	}
	st, err := s.Provider.Status(ctx, *p.MerchantTxID)
	if err != nil {
		slog.Warn("paiement commande : statut illisible chez le prestataire", "payment", p.ID, "err", err.Error())
		return nil, unavailable("le service de paiement Mobile Money ne répond pas : réessayez dans un instant")
	}
	var out *domain.OrderPayment
	succeeded := false
	err = s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.OrderPaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		out = p
		if p.Status == domain.IntentSucceeded {
			return nil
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
			return s.settleOrder(ctx, systemActor, p, s.Now(), "provider")
		case "failed", "expired":
			if p.Status != domain.IntentRequiresAction {
				return s.Store.UpdateOrderPayment(ctx, p)
			}
			label := "refusé par le prestataire (" + st.Label + ")"
			p.Status = domain.IntentFailed
			if st.Status == "expired" {
				p.Status, label = domain.IntentExpired, "expiré chez le prestataire"
			}
			p.FailureReason = &label
			if err := s.Store.UpdateOrderPayment(ctx, p); err != nil {
				return err
			}
			return s.Events.Publish(ctx, events.Event{Type: EvPaymentFailed, AggregateID: p.ID, ActorType: "system", Locale: p.Locale,
				Payload: &eventsv1.PaymentFailed{PaymentId: p.ID, OrderId: p.OrderID, Reason: label, CustomerEmail: p.CustomerEmail, Locale: p.Locale, Number: p.OrderNumber}})
		}
		return s.Store.UpdateOrderPayment(ctx, p)
	})
	if err != nil {
		return nil, err
	}
	if succeeded {
		s.recordOrderAccountingQuietly(ctx, systemActor, out.ID)
		return s.Store.OrderPaymentByID(ctx, out.ID, false)
	}
	return out, nil
}

// settleOrder : ENCAISSÉ (dans la transaction de l'appelant) ; le service orders l'apprend par l'outbox.
func (s *Service) settleOrder(ctx context.Context, a Actor, p *domain.OrderPayment, at time.Time, source string) error {
	if p.Status == domain.IntentCancelled || p.Status == domain.IntentFailed || p.Status == domain.IntentExpired {
		slog.Warn("paiement commande : encaissé après abandon ; vérifier un éventuel trop-perçu", "payment", p.ID, "order", p.OrderNumber)
	}
	p.Status, p.PaidAt, p.FailureReason = domain.IntentSucceeded, &at, nil
	if a.ID != domain.SystemActorID {
		p.DecidedBy = &a.ID
	}
	if err := s.Store.UpdateOrderPayment(ctx, p); err != nil {
		return err
	}
	ref := ""
	if p.ProviderTxID != nil {
		ref = *p.ProviderTxID
	} else if p.BankReference != nil {
		ref = *p.BankReference
	}
	prov := p.Kind
	if p.Provider != nil {
		prov = *p.Provider
	}
	msg := &eventsv1.PaymentSucceeded{PaymentId: p.ID, OrderId: p.OrderID, Amount: &commonv1.Money{Amount: strconv.FormatInt(p.Amount, 10), Currency: p.Currency},
		Provider: prov, ProviderReference: ref, Source: source}
	if err := s.Events.Publish(ctx, events.Event{Type: EvPaymentSucceeded, AggregateID: p.ID, ActorType: "system", Locale: "fr", Payload: msg}); err != nil {
		return apperr.Internal(err)
	}
	return s.audit(ctx, a, "finance.order_payment.settle", "finance_order_payment", p.ID, nil,
		map[string]any{"amount": float64(p.Amount), "kind": p.Kind, "order": p.OrderNumber, "at": at.Format(time.RFC3339)})
}

// handleOrderNotification : notification CinetPay d'un paiement de commande (jeton vérifié, puis statut relu).
func (s *Service) handleOrderNotification(ctx context.Context, n *ProviderNotification) error {
	p, err := s.Store.OrderPaymentByMerchantTx(ctx, n.MerchantTxID)
	if errors.Is(err, ErrNotFound) {
		slog.Info("paiement : notification d'une transaction inconnue ignorée")
		return nil
	}
	if err != nil {
		return fail(err)
	}
	if len(p.NotifyTokenHash) == 0 || !sameHash(p.NotifyTokenHash, tokenHash(n.NotifyToken)) {
		slog.Warn("paiement commande : notification au jeton invalide ignorée", "payment", p.ID)
		return nil
	}
	_, err = s.refreshOrderPayment(ctx, p.ID)
	return err
}

// ── équipe ──────────────────────────────────────────────────────────────────

func (s *Service) ListOrderPayments(ctx context.Context, f OrderPaymentFilter, page, size int) (*Page[*domain.OrderPayment], error) {
	page, size = paging(page, size)
	if f.Status != nil && !oneOfStr(*f.Status, domain.IntentRequiresAction, domain.IntentProcessing, domain.IntentSucceeded, domain.IntentFailed,
		domain.IntentCancelled, domain.IntentExpired) {
		return nil, invalid("/status", "statut inconnu")
	}
	items, err := s.Store.OrderPayments(ctx, f, size, (page-1)*size)
	if err != nil {
		return nil, fail(err)
	}
	total, err := s.Store.CountOrderPayments(ctx, f)
	if err != nil {
		return nil, fail(err)
	}
	return pageOf(items, total, page, size), nil
}

// MarkOrderPaymentPaid : virement vu sur le relevé, ou argent remis au livreur. Le montant reçu doit couvrir le montant
// demandé (paiements partiels hors phase 1).
func (s *Service) MarkOrderPaymentPaid(ctx context.Context, a Actor, id string, received int64, at time.Time, bankRef, note string) (*domain.OrderPayment, error) {
	if a.ID == "" {
		return nil, apperr.Unauthenticated(apperr.CodeUnauthenticated, "auteur inconnu")
	}
	if at.IsZero() {
		at = s.Now()
	}
	if at.After(s.Now().Add(time.Minute)) {
		return nil, invalid("/receivedAt", "la date de réception ne peut pas être dans le futur")
	}
	if len([]rune(bankRef)) > 100 || len([]rune(note)) > 500 {
		return nil, invalid("/note", "texte trop long")
	}
	err := s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.OrderPaymentByID(ctx, id, true)
		if errors.Is(err, ErrNotFound) {
			return apperr.NotFound("paiement introuvable")
		}
		if err != nil {
			return err
		}
		if p.Kind == domain.KindMobileMoney {
			return precondition("un paiement Mobile Money est confirmé par le prestataire, pas à la main")
		}
		if !p.Open() {
			return precondition("seul un paiement en attente peut être marqué payé")
		}
		if received < p.Amount {
			return invalid("/receivedAmount", "montant reçu inférieur au montant dû ("+formatXOF(p.Amount)+") : paiements partiels non pris en charge")
		}
		p.BankReference, p.Note = nonEmpty(strings.TrimSpace(bankRef)), nonEmpty(strings.TrimSpace(note))
		return s.settleOrder(ctx, a, p, at, "manual")
	})
	if err != nil {
		return nil, err
	}
	s.recordOrderAccountingQuietly(ctx, a, id)
	return s.Store.OrderPaymentByID(ctx, id, false)
}

// ── comptabilité ────────────────────────────────────────────────────────────

func (s *Service) recordOrderAccountingQuietly(ctx context.Context, a Actor, id string) {
	if err := s.recordOrderAccounting(ctx, a, id); err != nil {
		slog.Warn("paiement de commande encaissé sans écriture : à enregistrer depuis le backoffice", "payment", id, "err", err.Error())
	}
}

// recordOrderAccounting : opération de recette (écriture en BROUILLON) pour Mobile Money et virement. Le paiement à la
// livraison (espèces) est saisi par l'équipe, qui sait sur quel compte l'argent est arrivé.
func (s *Service) recordOrderAccounting(ctx context.Context, a Actor, id string) error {
	return s.tx(ctx, func(ctx context.Context) error {
		p, err := s.Store.OrderPaymentByID(ctx, id, true)
		if err != nil {
			return err
		}
		if p.Status != domain.IntentSucceeded || p.OperationID != nil || p.Kind == domain.KindCashOnDelivery {
			return nil
		}
		set, err := s.Store.GetPaymentSettings(ctx)
		if err != nil {
			return err
		}
		if !set.AccountingReady() {
			return precondition("réglages comptables du paiement incomplets")
		}
		acc, how := *set.BankTransferAccountID, "virement"
		if p.Kind == domain.KindMobileMoney {
			acc, how = *set.MobileMoneyAccountID, "Mobile Money"
		}
		who := p.CustomerEmail
		if p.CustomerName != nil {
			who = *p.CustomerName
		}
		ref := p.OrderNumber
		actor := a.ID
		if actor == "" {
			actor = domain.SystemActorID
		}
		op := domain.Operation{ID: s.NewID(), Kind: domain.KindIncome, OperationDate: p.PaidAt.UTC().Truncate(24 * time.Hour), CategoryID: *set.TotalCategoryID,
			Label: fmt.Sprintf("Commande %s (%s) — %s", p.OrderNumber, how, who), Reference: &ref, AmountNet: p.Amount, CounterpartyAccountID: acc,
			SettlementMode: domain.SettleImmediate, CreatedBy: actor, CreatedAt: s.Now()}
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
		return s.Store.UpdateOrderPayment(ctx, p)
	})
}

// customerLocale ramène la langue demandée à l'une des trois que servent les e-mails (français par défaut).
func customerLocale(l string) string {
	switch l = strings.ToLower(strings.TrimSpace(l)); {
	case strings.HasPrefix(l, "en"):
		return "en"
	case strings.HasPrefix(l, "es"):
		return "es"
	}
	return "fr"
}
