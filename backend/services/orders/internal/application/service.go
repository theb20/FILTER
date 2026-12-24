// Package application : cas d'usage du service orders (panier, commande, stock). Phase 1 de la commande directe
// (décisions du 10 déc. 2026, docs/PROPOSITION-COMMANDE.md).
//
// Règles transverses :
//   - le prix vient TOUJOURS du catalogue (jamais du navigateur), puis il est figé dans la commande ;
//   - un produit « en stock » sans stock disponible est REFUSÉ à la commande (un produit sans stock saisi aussi) ;
//     un produit « sur commande » ne consomme pas de stock ;
//   - chaque changement d'état d'une commande est écrit dans son historique et publié par l'outbox, dans la même
//     transaction.
package application

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/pkg/events"
	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
	"google.golang.org/grpc/codes"
)

var (
	ErrNotFound = errors.New("introuvable")
	ErrTaken    = errors.New("déjà pris")
)

// ── ports ─────────────────────────────────────────────────────────────────────

// Product : ce que la commande lit dans le catalogue. Prix HORS TAXES en francs CFA.
type Product struct {
	ID, SKU, Name             string
	ImageURL, ImageAlt        *string
	Status                    string // draft | review | active | archived
	PriceMode                 string // fixed | on_quote
	PriceAmount               *int64
	FulfillmentMode           string // stock | made_to_order
	LeadTimeDays, MinOrderQty *int
}

// Orderable : publié et à prix fixe.
func (p *Product) Orderable() bool {
	return p != nil && p.Status == "active" && p.PriceMode == "fixed" && p.PriceAmount != nil && *p.PriceAmount >= 0
}

func (p *Product) MadeToOrder() bool { return p.FulfillmentMode == domain.FulfillMadeToOrder }

type Catalog interface {
	// Product renvoie ErrNotFound si le produit n'existe pas.
	Product(ctx context.Context, id, locale string) (*Product, error)
}

type Content interface {
	Commerce(ctx context.Context) (*domain.Commerce, error)
	// Zone renvoie ErrNotFound si la zone n'existe pas.
	Zone(ctx context.Context, code string) (*domain.Zone, error)
	// Promo renvoie ErrNotFound si le code n'existe pas.
	Promo(ctx context.Context, code string) (*domain.Promo, error)
}

// PaymentMethod : moyen de paiement activé (service finance).
type PaymentMethod struct {
	Code, Kind         string
	MinAmount, MaxAmnt *int64
}

type Payments interface {
	Methods(ctx context.Context, country string, amount int64, zone string) ([]PaymentMethod, error)
	// Window : fin de la fenêtre de paiement pour ce type (nil : pas d'échéance).
	Window(ctx context.Context, kind string) (*time.Time, error)
}

// ── stockage ──────────────────────────────────────────────────────────────────

type Owner struct{ UserID, GuestToken string }

func (o Owner) valid() bool { return (o.UserID == "") != (o.GuestToken == "") }

type Cart struct {
	ID, ZoneCode       string
	UserID, Guest      *string
	PromoCode, Note    *string
	MergeHash          *string
	CreatedAt, Updated time.Time
}

type CartLine struct {
	ProductID  string
	Quantity   int
	Saved      bool
	PriceAtAdd *int64
	AddedAt    time.Time
}

type OrderLine struct {
	ProductID, SKU, Name string
	Quantity             int
	UnitPrice            int64
	TaxRateBP            int
	LineTotal            int64
	FulfillmentMode      string
	LeadTimeDays         *int
}

type History struct {
	Kind         string // order | payment | note
	From         *string
	To           string
	At           time.Time
	Actor        string
	Note, Reason *string
}

type Order struct {
	ID, Number, UserID, CustomerEmail string
	CustomerName                      *string
	Locale, IdempotencyKey            string
	Status, PaymentStatus             string
	RefundPending                     bool
	Currency                          string
	Totals                            domain.Totals
	TotalPaid, TotalRefunded          int64
	PromoCode                         *string
	ZoneCode                          string
	PaymentMethodCode, PaymentKind    string
	PaymentExpiresAt                  *time.Time
	Billing, Shipping                 domain.Address
	Country                           string
	CustomerReference, Note           *string
	CancellationReason                *string
	PlacedAt, UpdatedAt               time.Time
	PaidAt, CancelledAt               *time.Time
	Lines                             []OrderLine
	History                           []History
	ItemCount                         int // listes
}

type OrderFilter struct {
	UserID                             *string
	Query                              string
	Status, PaymentStatus, PaymentKind *string
	RefundPending                      *bool
	Country                            *string
	From, To                           *time.Time
}

type StockLevel struct {
	ProductID, SKU   string
	OnHand, Reserved int64
	UpdatedAt        time.Time
}

func (s *StockLevel) Available() int64 {
	if s == nil {
		return 0
	}
	return max(0, s.OnHand-s.Reserved)
}

type Movement struct {
	ID, ProductID   string
	Delta           int64
	Reason          string
	Reference, Note *string
	Actor           string
	At              time.Time
}

type Reservation struct {
	OwnerRef, ProductID string
	Quantity            int64
	Status              string // active | consumed | released
	ExpiresAt           *time.Time
	CreatedAt           time.Time
}

type StockFilter struct {
	Query                   string
	ProductID               *string
	OutOfStockOnly, LowOnly bool
	LowThreshold            int64
}

type MovementFilter struct {
	ProductID *string
	From, To  *time.Time
}

type Store interface {
	Do(ctx context.Context, fn func(ctx context.Context) error) error

	// panier
	Cart(ctx context.Context, o Owner, lock bool) (*Cart, error) // ErrNotFound si absent
	CreateCart(ctx context.Context, c *Cart) error
	UpdateCart(ctx context.Context, c *Cart) error
	CartLines(ctx context.Context, cartID string) ([]CartLine, error)
	PutCartLine(ctx context.Context, cartID string, l CartLine) error
	DeleteCartLine(ctx context.Context, cartID, productID string) error
	ClearCart(ctx context.Context, cartID string) error // lignes du panier (pas « plus tard »), code promo et note
	ConversionStats(ctx context.Context, from, to *time.Time) (withCart, converted int64, err error)

	// commandes
	NextNumber(ctx context.Context, year int) (int64, error)
	InsertOrder(ctx context.Context, o *Order) error
	Order(ctx context.Context, id string, lock bool) (*Order, error)
	OrderByKey(ctx context.Context, userID, key string) (*Order, error)
	UpdateOrder(ctx context.Context, o *Order) error
	AddHistory(ctx context.Context, orderID string, h History) error
	Orders(ctx context.Context, f OrderFilter, limit, offset int, sort string) ([]*Order, int64, error)
	ExpiredOrders(ctx context.Context, now time.Time, limit int) ([]string, error)

	// stock
	StockLevels(ctx context.Context, productIDs []string, lock bool) (map[string]*StockLevel, error)
	PutStockLevel(ctx context.Context, s *StockLevel) error
	InsertMovement(ctx context.Context, m *Movement) error
	InsertReservation(ctx context.Context, r *Reservation) error
	Reservations(ctx context.Context, ownerRef string) ([]*Reservation, error)
	SetReservationStatus(ctx context.Context, ownerRef, productID, status string) error
	// HoldReservations : les réservations actives de la commande tiennent jusqu'à l'expédition (plus d'échéance).
	HoldReservations(ctx context.Context, ownerRef string) error
	ExpiredReservations(ctx context.Context, now time.Time, limit int) ([]*Reservation, error)
	ListStock(ctx context.Context, f StockFilter, limit, offset int) ([]*StockLevel, int64, error)
	Movements(ctx context.Context, f MovementFilter, after string, limit int) ([]*Movement, error)

	// réglages
	GetSetting(ctx context.Context, key string, dst any) (bool, error)
	PutSetting(ctx context.Context, key string, v any, by *string) error
}

// ── service ───────────────────────────────────────────────────────────────────

type Config struct {
	Store    Store
	Catalog  Catalog
	Content  Content
	Payments Payments
	Events   events.Publisher
	Now      func() time.Time
	NewID    func() string
}

type Service struct{ Config }

func New(c Config) *Service {
	if c.Now == nil {
		c.Now = func() time.Time { return time.Now().UTC() }
	}
	if c.NewID == nil {
		c.NewID = func() string { return uuid.Must(uuid.NewV7()).String() }
	}
	return &Service{Config: c}
}

// Actor : auteur d'une action. Staff : identifiant du membre ; client : identifiant du compte.
type Actor struct {
	ID, Type, IP, TraceID string // Type : customer | staff | system
}

func (a Actor) label() string {
	if a.Type == "staff" && a.ID != "" {
		return "staff:" + a.ID
	}
	if a.Type == domain.ActorCustomer {
		return domain.ActorCustomer
	}
	return domain.ActorSystem
}

type Page[T any] struct {
	Items                 []T
	Page, PageSize, Pages int
	Total                 int64
}

func paging(page, size int) (int, int) {
	if page < 1 {
		page = 1
	}
	if size < 1 {
		size = 20
	}
	return page, min(size, 100)
}

func pageOf[T any](items []T, total int64, page, size int) *Page[T] {
	return &Page[T]{Items: items, Total: total, Page: page, PageSize: size, Pages: int((total + int64(size) - 1) / int64(size))}
}

// ── erreurs ───────────────────────────────────────────────────────────────────

func invalid(ptr, msg string) error {
	return apperr.Validation(msg, apperr.Field{Pointer: ptr, Code: "INVALID", Message: msg})
}

func invalidCode(ptr, code, msg string) error {
	return apperr.Validation(msg, apperr.Field{Pointer: ptr, Code: code, Message: msg})
}

func conflict(code, msg string) error { return apperr.New(codes.Aborted, code, msg) }

func precondition(code, msg string) error { return apperr.FailedPrecondition(code, msg) }

func notFound(msg string) error { return apperr.NotFound(msg) }

func fail(err error) error {
	var ae *apperr.Error
	switch {
	case err == nil:
		return nil
	case errors.As(err, &ae):
		return err
	case errors.Is(err, ErrNotFound):
		return apperr.NotFound("ressource introuvable")
	}
	return apperr.Internal(err)
}

func unavailable(msg string, err error) error {
	return apperr.New(codes.Unavailable, "DEPENDENCY_UNAVAILABLE", msg).WithCause(err)
}

func ptr[T any](v T) *T { return &v }
