package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/theb20/FILTER/backend/services/finance/internal/application"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
)

// ── paiement des devis ──────────────────────────────────────────────────────

func (s *Store) GetPaymentSettings(ctx context.Context) (*domain.PaymentSettings, error) {
	var p domain.PaymentSettings
	err := s.q(ctx).QueryRow(ctx, `SELECT mobile_money_enabled, bank_name, account_holder, iban, bic, account_number, bank_instructions,
		deposit_category_id::text, total_category_id::text, mobile_money_account_id::text, bank_transfer_account_id::text, journal_id::text, updated_at
		FROM payment_settings`).Scan(&p.MobileMoneyEnabled, &p.BankName, &p.AccountHolder, &p.IBAN, &p.BIC, &p.AccountNumber, &p.BankInfo,
		&p.DepositCategoryID, &p.TotalCategoryID, &p.MobileMoneyAccountID, &p.BankTransferAccountID, &p.JournalID, &p.UpdatedAt)
	return &p, notFound(err)
}

func (s *Store) PutPaymentSettings(ctx context.Context, p *domain.PaymentSettings, by string) error {
	var u any
	if by != "" {
		u = by
	}
	_, err := s.q(ctx).Exec(ctx, `UPDATE payment_settings SET mobile_money_enabled=$1, bank_name=$2, account_holder=$3, iban=$4, bic=$5,
		account_number=$6, bank_instructions=$7, deposit_category_id=$8, total_category_id=$9, mobile_money_account_id=$10,
		bank_transfer_account_id=$11, journal_id=$12, updated_by=$13, updated_at=now()`,
		p.MobileMoneyEnabled, p.BankName, p.AccountHolder, p.IBAN, p.BIC, p.AccountNumber, p.BankInfo, p.DepositCategoryID, p.TotalCategoryID,
		p.MobileMoneyAccountID, p.BankTransferAccountID, p.JournalID, u)
	return mapErr(err)
}

// LockQuotePayments : verrou consultatif de TRANSACTION par demande (libéré au commit) ; sérialise le calcul du reste.
func (s *Store) LockQuotePayments(ctx context.Context, requestID string) error {
	_, err := s.q(ctx).Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('quote_payment:' || $1, 0))`, requestID)
	return err
}

const qpCols = `id::text, request_id::text, quote_number, due_kind, method, status, amount_due, amount, currency, customer_email, customer_name,
	provider, merchant_tx_id, provider_tx_id, payment_url, notify_token_hash, payer_phone, failure_reason, note, operation_id::text, decided_by::text,
	created_at, settled_at`

func scanQP(r pgx.Row) (*domain.QuotePayment, error) {
	var p domain.QuotePayment
	err := r.Scan(&p.ID, &p.RequestID, &p.QuoteNumber, &p.DueKind, &p.Method, &p.Status, &p.AmountDue, &p.Amount, &p.Currency, &p.CustomerEmail,
		&p.CustomerName, &p.Provider, &p.MerchantTxID, &p.ProviderTxID, &p.PaymentURL, &p.NotifyTokenHash, &p.PayerPhone, &p.FailureReason, &p.Note,
		&p.OperationID, &p.DecidedBy, &p.CreatedAt, &p.SettledAt)
	if err != nil {
		return nil, notFound(err)
	}
	return &p, nil
}

func (s *Store) CreateQuotePayment(ctx context.Context, p *domain.QuotePayment) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO quote_payments (id, request_id, quote_number, due_kind, method, status, amount_due, amount, currency,
		customer_email, customer_name, provider, merchant_tx_id, provider_tx_id, payment_url, notify_token_hash, payer_phone, failure_reason, note,
		operation_id, decided_by, created_at, settled_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
		p.ID, p.RequestID, p.QuoteNumber, p.DueKind, p.Method, p.Status, p.AmountDue, p.Amount, p.Currency, p.CustomerEmail, p.CustomerName,
		p.Provider, p.MerchantTxID, p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash, p.PayerPhone, p.FailureReason, p.Note, p.OperationID,
		p.DecidedBy, p.CreatedAt, p.SettledAt)
	return mapErr(err)
}

// UpdateQuotePayment : seuls les champs qui évoluent après la création (le montant, la demande et le moyen sont figés).
func (s *Store) UpdateQuotePayment(ctx context.Context, p *domain.QuotePayment) error {
	tag, err := s.q(ctx).Exec(ctx, `UPDATE quote_payments SET status=$2, provider_tx_id=$3, payment_url=$4, notify_token_hash=$5, payer_phone=$6,
		failure_reason=$7, note=$8, operation_id=$9, decided_by=$10, settled_at=$11 WHERE id=$1`,
		p.ID, p.Status, p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash, p.PayerPhone, p.FailureReason, p.Note, p.OperationID, p.DecidedBy, p.SettledAt)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return application.ErrNotFound
	}
	return nil
}

func (s *Store) QuotePaymentByID(ctx context.Context, id string, forUpdate bool) (*domain.QuotePayment, error) {
	q := `SELECT ` + qpCols + ` FROM quote_payments WHERE id=$1`
	if forUpdate {
		q += ` FOR UPDATE`
	}
	return scanQP(s.q(ctx).QueryRow(ctx, q, id))
}

func (s *Store) QuotePaymentByMerchantTx(ctx context.Context, merchantTxID string) (*domain.QuotePayment, error) {
	return scanQP(s.q(ctx).QueryRow(ctx, `SELECT `+qpCols+` FROM quote_payments WHERE merchant_tx_id=$1`, merchantTxID))
}

func qpWhere(f application.PaymentFilter) (string, []any) {
	var conds []string
	var args []any
	add := func(c string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(c, len(args)))
	}
	switch {
	case f.RequestID != nil:
		add("request_id = $%d", *f.RequestID)
	case len(f.RequestIDs) > 0:
		add("request_id = ANY($%d::uuid[])", f.RequestIDs)
	}
	if f.Status != nil {
		add("status = $%d", *f.Status)
	}
	if len(conds) == 0 {
		return "", nil
	}
	return " WHERE " + strings.Join(conds, " AND "), args
}

func (s *Store) QuotePayments(ctx context.Context, f application.PaymentFilter, limit, offset int) ([]*domain.QuotePayment, error) {
	where, args := qpWhere(f)
	args = append(args, limit, offset)
	rows, err := s.q(ctx).Query(ctx, `SELECT `+qpCols+` FROM quote_payments`+where+
		fmt.Sprintf(` ORDER BY created_at DESC, id DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*domain.QuotePayment
	for rows.Next() {
		p, err := scanQP(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) CountQuotePayments(ctx context.Context, f application.PaymentFilter) (int, error) {
	where, args := qpWhere(f)
	var n int
	err := s.q(ctx).QueryRow(ctx, `SELECT count(*) FROM quote_payments`+where, args...).Scan(&n)
	return n, err
}
