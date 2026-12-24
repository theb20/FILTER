// Package postgres : adaptateur PostgreSQL du service orders.
package postgres

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/theb20/FILTER/backend/pkg/outbox"
	"github.com/theb20/FILTER/backend/pkg/pgxtx"
	app "github.com/theb20/FILTER/backend/services/orders/internal/application"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

const MigrationsTable = "goose_orders"

func Migrations() fs.FS {
	sub, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		panic(err)
	}
	return sub
}

// Migrate applique les migrations de l'outbox puis celles du service.
func Migrate(ctx context.Context, url string) error {
	db, err := sql.Open("pgx", url)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := outbox.MigrateOutbox(ctx, db); err != nil {
		return err
	}
	return outbox.Migrate(ctx, db, Migrations(), MigrationsTable)
}

type Store struct{ Pool *pgxpool.Pool }

var _ app.Store = (*Store)(nil)

func New(ctx context.Context, url string) (*Store, error) {
	p, err := pgxtx.NewPool(ctx, url)
	if err != nil {
		return nil, err
	}
	return &Store{Pool: p}, nil
}

func (s *Store) Close()                           { s.Pool.Close() }
func (s *Store) q(ctx context.Context) pgxtx.DBTX { return pgxtx.Querier(ctx, s.Pool) }
func (s *Store) Do(ctx context.Context, f func(context.Context) error) error {
	return pgxtx.Run(ctx, s.Pool, f)
}

func mapErr(err error) error {
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "23505" {
		return app.ErrTaken
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrNotFound
	}
	return err
}

func lockClause(lock bool) string {
	if lock {
		return " FOR UPDATE"
	}
	return ""
}

// ── panier ────────────────────────────────────────────────────────────────────

const cartCols = `id, user_id, guest_token, zone_code, promo_code, note, merge_hash, created_at, updated_at`

func scanCart(r pgx.Row) (*app.Cart, error) {
	c := &app.Cart{}
	err := r.Scan(&c.ID, &c.UserID, &c.Guest, &c.ZoneCode, &c.PromoCode, &c.Note, &c.MergeHash, &c.CreatedAt, &c.Updated)
	if err != nil {
		return nil, mapErr(err)
	}
	return c, nil
}

func (s *Store) Cart(ctx context.Context, o app.Owner, lock bool) (*app.Cart, error) {
	if o.UserID != "" {
		return scanCart(s.q(ctx).QueryRow(ctx, `SELECT `+cartCols+` FROM carts WHERE user_id = $1`+lockClause(lock), o.UserID))
	}
	return scanCart(s.q(ctx).QueryRow(ctx, `SELECT `+cartCols+` FROM carts WHERE guest_token = $1`+lockClause(lock), o.GuestToken))
}

func (s *Store) CreateCart(ctx context.Context, c *app.Cart) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO carts (id, user_id, guest_token, zone_code, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		c.ID, c.UserID, c.Guest, c.ZoneCode, c.CreatedAt, c.Updated)
	return mapErr(err)
}

func (s *Store) UpdateCart(ctx context.Context, c *app.Cart) error {
	_, err := s.q(ctx).Exec(ctx, `UPDATE carts SET zone_code = $2, promo_code = $3, note = $4, merge_hash = $5, updated_at = $6 WHERE id = $1`,
		c.ID, c.ZoneCode, c.PromoCode, c.Note, c.MergeHash, c.Updated)
	return mapErr(err)
}

func (s *Store) CartLines(ctx context.Context, cartID string) ([]app.CartLine, error) {
	rows, err := s.q(ctx).Query(ctx, `SELECT product_id, quantity, saved, price_at_add, added_at FROM cart_items WHERE cart_id = $1 ORDER BY added_at, product_id`, cartID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (app.CartLine, error) {
		var l app.CartLine
		err := r.Scan(&l.ProductID, &l.Quantity, &l.Saved, &l.PriceAtAdd, &l.AddedAt)
		return l, err
	})
}

func (s *Store) PutCartLine(ctx context.Context, cartID string, l app.CartLine) error {
	if l.AddedAt.IsZero() {
		l.AddedAt = time.Now().UTC()
	}
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO cart_items (cart_id, product_id, quantity, saved, price_at_add, added_at) VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity, saved = EXCLUDED.saved, price_at_add = EXCLUDED.price_at_add`,
		cartID, l.ProductID, l.Quantity, l.Saved, l.PriceAtAdd, l.AddedAt)
	return mapErr(err)
}

func (s *Store) DeleteCartLine(ctx context.Context, cartID, productID string) error {
	_, err := s.q(ctx).Exec(ctx, `DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2`, cartID, productID)
	return err
}

func (s *Store) ClearCart(ctx context.Context, cartID string) error {
	if _, err := s.q(ctx).Exec(ctx, `DELETE FROM cart_items WHERE cart_id = $1 AND NOT saved`, cartID); err != nil {
		return err
	}
	_, err := s.q(ctx).Exec(ctx, `UPDATE carts SET promo_code = NULL, note = NULL, merge_hash = NULL, converted = converted + 1, updated_at = now() WHERE id = $1`, cartID)
	return err
}

func (s *Store) ConversionStats(ctx context.Context, from, to *time.Time) (int64, int64, error) {
	var a, b int64
	err := s.q(ctx).QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE converted > 0) FROM carts
		WHERE ($1::timestamptz IS NULL OR updated_at >= $1) AND ($2::timestamptz IS NULL OR updated_at < $2)`, from, to).Scan(&a, &b)
	return a, b, err
}

// ── commandes ─────────────────────────────────────────────────────────────────

func (s *Store) NextNumber(ctx context.Context, year int) (int64, error) {
	var n int64
	err := s.q(ctx).QueryRow(ctx, `INSERT INTO order_counters (year, last) VALUES ($1, 1)
		ON CONFLICT (year) DO UPDATE SET last = order_counters.last + 1 RETURNING last`, year).Scan(&n)
	return n, err
}

func (s *Store) InsertOrder(ctx context.Context, o *app.Order) error {
	bill, _ := json.Marshal(o.Billing)
	ship, _ := json.Marshal(o.Shipping)
	t := o.Totals
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO orders (id, number, user_id, customer_email, customer_name, locale, idempotency_key, status, payment_status,
		refund_pending, currency, subtotal, promo_discount, shipping, free_shipping, total_excl_tax, tax_rate_bp, tax, total_incl_tax, total_paid,
		total_refunded, promo_code, zone_code, payment_method_code, payment_kind, payment_expires_at, billing_address, shipping_address, country,
		customer_reference, note, cancellation_reason, placed_at, paid_at, cancelled_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36)`,
		o.ID, o.Number, o.UserID, o.CustomerEmail, o.CustomerName, o.Locale, o.IdempotencyKey, o.Status, o.PaymentStatus,
		o.RefundPending, o.Currency, t.Subtotal, t.PromoDiscount, t.Shipping, t.FreeShipping, t.TotalExclTax, t.TaxRateBP, t.Tax, t.TotalInclTax, o.TotalPaid,
		o.TotalRefunded, o.PromoCode, o.ZoneCode, o.PaymentMethodCode, o.PaymentKind, o.PaymentExpiresAt, bill, ship, o.Country,
		o.CustomerReference, o.Note, o.CancellationReason, o.PlacedAt, o.PaidAt, o.CancelledAt, o.UpdatedAt)
	if err != nil {
		return mapErr(err)
	}
	for i, l := range o.Lines {
		_, err := s.q(ctx).Exec(ctx, `INSERT INTO order_lines (order_id, position, product_id, sku, name, quantity, unit_price, tax_rate_bp, line_total,
			fulfillment_mode, lead_time_days) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
			o.ID, i, l.ProductID, l.SKU, l.Name, l.Quantity, l.UnitPrice, l.TaxRateBP, l.LineTotal, l.FulfillmentMode, l.LeadTimeDays)
		if err != nil {
			return err
		}
	}
	return nil
}

const orderCols = `id, number, user_id, customer_email, customer_name, locale, idempotency_key, status, payment_status, refund_pending, currency,
	subtotal, promo_discount, shipping, free_shipping, total_excl_tax, tax_rate_bp, tax, total_incl_tax, total_paid, total_refunded, promo_code,
	zone_code, payment_method_code, payment_kind, payment_expires_at, billing_address, shipping_address, country, customer_reference, note,
	cancellation_reason, placed_at, paid_at, cancelled_at, updated_at,
	(SELECT coalesce(sum(quantity), 0) FROM order_lines l WHERE l.order_id = orders.id)`

func scanOrder(r pgx.Row) (*app.Order, error) {
	o := &app.Order{}
	t := &o.Totals
	var bill, ship []byte
	err := r.Scan(&o.ID, &o.Number, &o.UserID, &o.CustomerEmail, &o.CustomerName, &o.Locale, &o.IdempotencyKey, &o.Status, &o.PaymentStatus,
		&o.RefundPending, &o.Currency, &t.Subtotal, &t.PromoDiscount, &t.Shipping, &t.FreeShipping, &t.TotalExclTax, &t.TaxRateBP, &t.Tax,
		&t.TotalInclTax, &o.TotalPaid, &o.TotalRefunded, &o.PromoCode, &o.ZoneCode, &o.PaymentMethodCode, &o.PaymentKind, &o.PaymentExpiresAt,
		&bill, &ship, &o.Country, &o.CustomerReference, &o.Note, &o.CancellationReason, &o.PlacedAt, &o.PaidAt, &o.CancelledAt, &o.UpdatedAt, &o.ItemCount)
	if err != nil {
		return nil, mapErr(err)
	}
	if err := json.Unmarshal(bill, &o.Billing); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(ship, &o.Shipping); err != nil {
		return nil, err
	}
	return o, nil
}

func (s *Store) Order(ctx context.Context, id string, lock bool) (*app.Order, error) {
	o, err := scanOrder(s.q(ctx).QueryRow(ctx, `SELECT `+orderCols+` FROM orders WHERE id = $1`+lockClause(lock), id))
	if err != nil {
		return nil, err
	}
	return o, s.details(ctx, o)
}

func (s *Store) details(ctx context.Context, o *app.Order) error {
	rows, err := s.q(ctx).Query(ctx, `SELECT product_id, sku, name, quantity, unit_price, tax_rate_bp, line_total, fulfillment_mode, lead_time_days
		FROM order_lines WHERE order_id = $1 ORDER BY position`, o.ID)
	if err != nil {
		return err
	}
	o.Lines, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (app.OrderLine, error) {
		var l app.OrderLine
		err := r.Scan(&l.ProductID, &l.SKU, &l.Name, &l.Quantity, &l.UnitPrice, &l.TaxRateBP, &l.LineTotal, &l.FulfillmentMode, &l.LeadTimeDays)
		return l, err
	})
	if err != nil {
		return err
	}
	rows, err = s.q(ctx).Query(ctx, `SELECT kind, from_val, to_val, at, actor, note, reason FROM order_history WHERE order_id = $1 ORDER BY at, id`, o.ID)
	if err != nil {
		return err
	}
	o.History, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (app.History, error) {
		var h app.History
		err := r.Scan(&h.Kind, &h.From, &h.To, &h.At, &h.Actor, &h.Note, &h.Reason)
		return h, err
	})
	return err
}

func (s *Store) OrderByKey(ctx context.Context, userID, key string) (*app.Order, error) {
	o, err := scanOrder(s.q(ctx).QueryRow(ctx, `SELECT `+orderCols+` FROM orders WHERE user_id = $1 AND idempotency_key = $2`, userID, key))
	if err != nil {
		return nil, err
	}
	return o, s.details(ctx, o)
}

func (s *Store) UpdateOrder(ctx context.Context, o *app.Order) error {
	_, err := s.q(ctx).Exec(ctx, `UPDATE orders SET status = $2, payment_status = $3, refund_pending = $4, total_paid = $5, total_refunded = $6,
		cancellation_reason = $7, paid_at = $8, cancelled_at = $9, updated_at = $10 WHERE id = $1`,
		o.ID, o.Status, o.PaymentStatus, o.RefundPending, o.TotalPaid, o.TotalRefunded, o.CancellationReason, o.PaidAt, o.CancelledAt, o.UpdatedAt)
	return mapErr(err)
}

func (s *Store) AddHistory(ctx context.Context, orderID string, h app.History) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO order_history (order_id, kind, from_val, to_val, at, actor, note, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		orderID, h.Kind, h.From, h.To, h.At, h.Actor, h.Note, h.Reason)
	return err
}

var orderSorts = map[string]string{"": "placed_at DESC", "-placedAt": "placed_at DESC", "placedAt": "placed_at ASC",
	"-total": "total_incl_tax DESC", "total": "total_incl_tax ASC", "number": "number ASC", "-number": "number DESC"}

func (s *Store) Orders(ctx context.Context, f app.OrderFilter, limit, offset int, sort string) ([]*app.Order, int64, error) {
	where, args := []string{"true"}, []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, fmt.Sprintf(cond, len(args)))
	}
	if f.UserID != nil {
		add("user_id = $%d", *f.UserID)
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		add("(number ILIKE '%%' || $%[1]d || '%%' OR customer_email ILIKE '%%' || $%[1]d || '%%' OR customer_name ILIKE '%%' || $%[1]d || '%%')", q)
	}
	if f.Status != nil {
		add("status = $%d", *f.Status)
	}
	if f.PaymentStatus != nil {
		add("payment_status = $%d", *f.PaymentStatus)
	}
	if f.PaymentKind != nil {
		add("payment_kind = $%d", *f.PaymentKind)
	}
	if f.RefundPending != nil {
		add("refund_pending = $%d", *f.RefundPending)
	}
	if f.Country != nil {
		add("country = $%d", strings.ToUpper(*f.Country))
	}
	if f.From != nil {
		add("placed_at >= $%d", *f.From)
	}
	if f.To != nil {
		add("placed_at < $%d", *f.To)
	}
	w := strings.Join(where, " AND ")
	var total int64
	if err := s.q(ctx).QueryRow(ctx, `SELECT count(*) FROM orders WHERE `+w, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	order, ok := orderSorts[sort]
	if !ok {
		order = orderSorts[""]
	}
	args = append(args, limit, offset)
	rows, err := s.q(ctx).Query(ctx, fmt.Sprintf(`SELECT %s FROM orders WHERE %s ORDER BY %s, id LIMIT $%d OFFSET $%d`, orderCols, w, order, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []*app.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, o)
	}
	return out, total, rows.Err()
}

func (s *Store) ExpiredOrders(ctx context.Context, now time.Time, limit int) ([]string, error) {
	rows, err := s.q(ctx).Query(ctx, `SELECT id FROM orders WHERE status = 'placed' AND payment_status IN ('pending', 'failed')
		AND payment_expires_at IS NOT NULL AND payment_expires_at <= $1 ORDER BY payment_expires_at LIMIT $2`, now, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// ── stock ─────────────────────────────────────────────────────────────────────

func (s *Store) StockLevels(ctx context.Context, ids []string, lock bool) (map[string]*app.StockLevel, error) {
	out := map[string]*app.StockLevel{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.q(ctx).Query(ctx, `SELECT product_id, sku, on_hand, reserved, updated_at FROM stock_levels WHERE product_id = ANY($1::uuid[]) ORDER BY product_id`+lockClause(lock), ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		l := &app.StockLevel{}
		if err := rows.Scan(&l.ProductID, &l.SKU, &l.OnHand, &l.Reserved, &l.UpdatedAt); err != nil {
			return nil, err
		}
		out[l.ProductID] = l
	}
	return out, rows.Err()
}

func (s *Store) PutStockLevel(ctx context.Context, l *app.StockLevel) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO stock_levels (product_id, sku, on_hand, reserved, updated_at) VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT (product_id) DO UPDATE SET sku = EXCLUDED.sku, on_hand = EXCLUDED.on_hand, reserved = EXCLUDED.reserved, updated_at = EXCLUDED.updated_at`,
		l.ProductID, l.SKU, l.OnHand, l.Reserved, l.UpdatedAt)
	return mapErr(err)
}

func (s *Store) InsertMovement(ctx context.Context, m *app.Movement) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO stock_movements (id, product_id, delta, reason, reference, note, actor, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		m.ID, m.ProductID, m.Delta, m.Reason, m.Reference, m.Note, m.Actor, m.At)
	return err
}

func (s *Store) InsertReservation(ctx context.Context, r *app.Reservation) error {
	_, err := s.q(ctx).Exec(ctx, `INSERT INTO stock_reservations (owner_ref, product_id, quantity, status, expires_at, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		r.OwnerRef, r.ProductID, r.Quantity, r.Status, r.ExpiresAt, r.CreatedAt)
	return mapErr(err)
}

func scanReservations(rows pgx.Rows, err error) ([]*app.Reservation, error) {
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (*app.Reservation, error) {
		x := &app.Reservation{}
		err := r.Scan(&x.OwnerRef, &x.ProductID, &x.Quantity, &x.Status, &x.ExpiresAt, &x.CreatedAt)
		return x, err
	})
}

func (s *Store) Reservations(ctx context.Context, ownerRef string) ([]*app.Reservation, error) {
	return scanReservations(s.q(ctx).Query(ctx, `SELECT owner_ref, product_id, quantity, status, expires_at, created_at FROM stock_reservations
		WHERE owner_ref = $1 ORDER BY product_id`, ownerRef))
}

func (s *Store) SetReservationStatus(ctx context.Context, ownerRef, productID, status string) error {
	_, err := s.q(ctx).Exec(ctx, `UPDATE stock_reservations SET status = $3 WHERE owner_ref = $1 AND product_id = $2`, ownerRef, productID, status)
	return err
}

func (s *Store) HoldReservations(ctx context.Context, ownerRef string) error {
	_, err := s.q(ctx).Exec(ctx, `UPDATE stock_reservations SET expires_at = NULL WHERE owner_ref = $1 AND status = 'active'`, ownerRef)
	return err
}

func (s *Store) ExpiredReservations(ctx context.Context, now time.Time, limit int) ([]*app.Reservation, error) {
	return scanReservations(s.q(ctx).Query(ctx, `SELECT owner_ref, product_id, quantity, status, expires_at, created_at FROM stock_reservations
		WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= $1 ORDER BY expires_at LIMIT $2`, now, limit))
}

func (s *Store) ListStock(ctx context.Context, f app.StockFilter, limit, offset int) ([]*app.StockLevel, int64, error) {
	where, args := []string{"true"}, []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, fmt.Sprintf(cond, len(args)))
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		add("sku ILIKE '%%' || $%d || '%%'", q)
	}
	if f.ProductID != nil {
		add("product_id = $%d", *f.ProductID)
	}
	if f.OutOfStockOnly {
		where = append(where, "on_hand - reserved <= 0")
	}
	if f.LowOnly {
		add("on_hand - reserved <= $%d", f.LowThreshold)
	}
	w := strings.Join(where, " AND ")
	var total int64
	if err := s.q(ctx).QueryRow(ctx, `SELECT count(*) FROM stock_levels WHERE `+w, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := s.q(ctx).Query(ctx, fmt.Sprintf(`SELECT product_id, sku, on_hand, reserved, updated_at FROM stock_levels WHERE %s
		ORDER BY sku, product_id LIMIT $%d OFFSET $%d`, w, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	items, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*app.StockLevel, error) {
		l := &app.StockLevel{}
		err := r.Scan(&l.ProductID, &l.SKU, &l.OnHand, &l.Reserved, &l.UpdatedAt)
		return l, err
	})
	return items, total, err
}

func (s *Store) Movements(ctx context.Context, f app.MovementFilter, after string, limit int) ([]*app.Movement, error) {
	where, args := []string{"true"}, []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, fmt.Sprintf(cond, len(args)))
	}
	if f.ProductID != nil {
		add("product_id = $%d", *f.ProductID)
	}
	if f.From != nil {
		add("at >= $%d", *f.From)
	}
	if f.To != nil {
		add("at < $%d", *f.To)
	}
	if after != "" {
		add("(at, id) < (SELECT at, id FROM stock_movements WHERE id = $%d)", after)
	}
	args = append(args, limit)
	rows, err := s.q(ctx).Query(ctx, fmt.Sprintf(`SELECT id, product_id, delta, reason, reference, note, actor, at FROM stock_movements WHERE %s
		ORDER BY at DESC, id DESC LIMIT $%d`, strings.Join(where, " AND "), len(args)), args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (*app.Movement, error) {
		m := &app.Movement{}
		err := r.Scan(&m.ID, &m.ProductID, &m.Delta, &m.Reason, &m.Reference, &m.Note, &m.Actor, &m.At)
		return m, err
	})
}

// ── réglages ──────────────────────────────────────────────────────────────────

func (s *Store) GetSetting(ctx context.Context, key string, dst any) (bool, error) {
	var raw []byte
	err := s.q(ctx).QueryRow(ctx, `SELECT data FROM settings WHERE key = $1`, key).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, json.Unmarshal(raw, dst)
}

func (s *Store) PutSetting(ctx context.Context, key string, v any, by *string) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = s.q(ctx).Exec(ctx, `INSERT INTO settings (key, data, updated_by, updated_at) VALUES ($1, $2, $3, now())
		ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now()`, key, raw, by)
	return err
}
