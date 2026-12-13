package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/theb20/FILTER/backend/services/finance/internal/application"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
)

// ── paiement des commandes ──────────────────────────────────────────────────

func (s *Store) GetOrderPaymentSettings(ctx context.Context) (*domain.OrderPaymentSettings, error) {
	var p domain.OrderPaymentSettings
	err := s.q(ctx).QueryRow(ctx, `SELECT enabled_kinds, mobile_money_minutes, bank_transfer_business_days, cod_max_amount, cod_zone_codes, updated_at
		FROM order_payment_settings`).Scan(&p.EnabledKinds, &p.MobileMoneyMinutes, &p.BankTransferBusinessDays, &p.CODMaxAmount, &p.CODZoneCodes, &p.UpdatedAt)
	return &p, notFound(err)
}

func (s *Store) PutOrderPaymentSettings(ctx context.Context, p *domain.OrderPaymentSettings, by string) error {
	var u any
	if by != "" {
		u = by
	}
	_, err := s.q(ctx).Exec(ctx, `UPDATE order_payment_settings SET enabled_kinds=$1, mobile_money_minutes=$2, bank_transfer_business_days=$3,
		cod_max_amount=$4, cod_zone_codes=$5, updated_by=$6, updated_at=now()`,
		p.EnabledKinds, p.MobileMoneyMinutes, p.BankTransferBusinessDays, p.CODMaxAmount, p.CODZoneCodes, u)
	return mapErr(err)
}

func (s *Store) LockOrderPayments(ctx context.Context, orderID string) error {
	_, err := s.q(ctx).Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('order_payment:' || $1, 0))`, orderID)
	return err
}

const opayCols = `id::text, order_id::text, order_number, user_id::text, kind, method_code, status, amount, currency, customer_email, customer_name,
	idempotency_key, provider, merchant_tx_id, provider_tx_id, payment_url, notify_token_hash, payer_phone, failure_reason, bank_reference, note,
	expires_at, operation_id::text, decided_by::text, created_at, paid_at, locale`

func scanOPay(r pgx.Row) (*domain.OrderPayment, error) {
	var p domain.OrderPayment
	err := r.Scan(&p.ID, &p.OrderID, &p.OrderNumber, &p.UserID, &p.Kind, &p.MethodCode, &p.Status, &p.Amount, &p.Currency, &p.CustomerEmail,
		&p.CustomerName, &p.IdempotencyKey, &p.Provider, &p.MerchantTxID, &p.ProviderTxID, &p.PaymentURL, &p.NotifyTokenHash, &p.PayerPhone,
		&p.FailureReason, &p.BankReference, &p.Note, &p.ExpiresAt, &p.OperationID, &p.DecidedBy, &p.CreatedAt, &p.PaidAt, &p.Locale)
	if err != nil {
		return nil, notFound(err)
	}
	return &p, nil
}

func (s *Store) CreateOrderPayment(ctx context.Context, p *domain.OrderPayment) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO order_payments (id, order_id, order_number, user_id, kind, method_code, status, amount, currency,
		customer_email, customer_name, idempotency_key, provider, merchant_tx_id, provider_tx_id, payment_url, notify_token_hash, payer_phone,
		failure_reason, bank_reference, note, expires_at, operation_id, decided_by, created_at, paid_at, locale)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)`,
		p.ID, p.OrderID, p.OrderNumber, p.UserID, p.Kind, p.MethodCode, p.Status, p.Amount, p.Currency, p.CustomerEmail, p.CustomerName,
		p.IdempotencyKey, p.Provider, p.MerchantTxID, p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash, p.PayerPhone, p.FailureReason,
		p.BankReference, p.Note, p.ExpiresAt, p.OperationID, p.DecidedBy, p.CreatedAt, p.PaidAt, p.Locale)
	return mapErr(err)
}

func (s *Store) UpdateOrderPayment(ctx context.Context, p *domain.OrderPayment) error {
	tag, err := s.q(ctx).Exec(ctx, `UPDATE order_payments SET status=$2, provider_tx_id=$3, payment_url=$4, notify_token_hash=$5, payer_phone=$6,
		failure_reason=$7, bank_reference=$8, note=$9, operation_id=$10, decided_by=$11, paid_at=$12 WHERE id=$1`,
		p.ID, p.Status, p.ProviderTxID, p.PaymentURL, p.NotifyTokenHash, p.PayerPhone, p.FailureReason, p.BankReference, p.Note, p.OperationID,
		p.DecidedBy, p.PaidAt)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return application.ErrNotFound
	}
	return nil
}

func (s *Store) OrderPaymentByID(ctx context.Context, id string, forUpdate bool) (*domain.OrderPayment, error) {
	q := `SELECT ` + opayCols + ` FROM order_payments WHERE id=$1`
	if forUpdate {
		q += ` FOR UPDATE`
	}
	return scanOPay(s.q(ctx).QueryRow(ctx, q, id))
}

func (s *Store) OrderPaymentByKey(ctx context.Context, userID, key string) (*domain.OrderPayment, error) {
	return scanOPay(s.q(ctx).QueryRow(ctx, `SELECT `+opayCols+` FROM order_payments WHERE user_id=$1 AND idempotency_key=$2`, userID, key))
}

func (s *Store) OrderPaymentByMerchantTx(ctx context.Context, merchantTxID string) (*domain.OrderPayment, error) {
	return scanOPay(s.q(ctx).QueryRow(ctx, `SELECT `+opayCols+` FROM order_payments WHERE merchant_tx_id=$1`, merchantTxID))
}

func opayWhere(f application.OrderPaymentFilter) (string, []any) {
	var conds []string
	var args []any
	add := func(c string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(c, len(args)))
	}
	if f.OrderID != nil {
		add("order_id = $%d", *f.OrderID)
	}
	if f.Status != nil {
		add("status = $%d", *f.Status)
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		add("(order_number ILIKE '%%' || $%[1]d || '%%' OR customer_email ILIKE '%%' || $%[1]d || '%%')", q)
	}
	if f.From != nil {
		add("created_at >= $%d", *f.From)
	}
	if f.To != nil {
		add("created_at < $%d", *f.To)
	}
	if len(conds) == 0 {
		return "", nil
	}
	return " WHERE " + strings.Join(conds, " AND "), args
}

func (s *Store) OrderPayments(ctx context.Context, f application.OrderPaymentFilter, limit, offset int) ([]*domain.OrderPayment, error) {
	where, args := opayWhere(f)
	args = append(args, limit, offset)
	rows, err := s.q(ctx).Query(ctx, `SELECT `+opayCols+` FROM order_payments`+where+
		fmt.Sprintf(` ORDER BY created_at DESC, id DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*domain.OrderPayment
	for rows.Next() {
		p, err := scanOPay(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) CountOrderPayments(ctx context.Context, f application.OrderPaymentFilter) (int, error) {
	where, args := opayWhere(f)
	var n int
	err := s.q(ctx).QueryRow(ctx, `SELECT count(*) FROM order_payments`+where, args...).Scan(&n)
	return n, err
}
