// Package postgres : adaptateur PostgreSQL du service notification (gabarits et liste de blocage).
package postgres

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"io/fs"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/theb20/FILTER/backend/pkg/outbox"
	"github.com/theb20/FILTER/backend/pkg/pgxtx"
	"github.com/theb20/FILTER/backend/services/notification/internal/application"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

const MigrationsTable = "goose_notification"

func Migrations() fs.FS {
	sub, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		panic(err)
	}
	return sub
}

func Migrate(ctx context.Context, url string) error {
	db, err := sql.Open("pgx", url)
	if err != nil {
		return err
	}
	defer db.Close()
	return outbox.Migrate(ctx, db, Migrations(), MigrationsTable)
}

type Store struct{ Pool *pgxpool.Pool }

var (
	_ application.Templates   = (*Store)(nil)
	_ application.Suppression = (*Store)(nil)
)

func New(ctx context.Context, url string) (*Store, error) {
	p, err := pgxtx.NewPool(ctx, url)
	if err != nil {
		return nil, err
	}
	return &Store{Pool: p}, nil
}

func (s *Store) Close() { s.Pool.Close() }

// Get rend le gabarit de la langue demandée, et retombe sur le français quand il manque : un e-mail en
// français vaut mieux qu'aucun e-mail.
func (s *Store) Get(ctx context.Context, key, locale string) (domain.Template, error) {
	t, err := s.one(ctx, key, domain.NormalizeLocale(locale))
	if errors.Is(err, application.ErrNoTemplate) && locale != domain.DefaultLocale {
		return s.one(ctx, key, domain.DefaultLocale)
	}
	return t, err
}

func (s *Store) one(ctx context.Context, key, locale string) (domain.Template, error) {
	var t domain.Template
	err := s.Pool.QueryRow(ctx, `SELECT key, locale, subject, preheader, title, paragraphs, cta_label, cta_path, cta_base, note, row_fields
		FROM templates WHERE key = $1 AND locale = $2`, key, locale).
		Scan(&t.Key, &t.Locale, &t.Subject, &t.Preheader, &t.Title, &t.Paragraphs, &t.CTALabel, &t.CTAPath, &t.CTABase, &t.Note, &t.RowFields)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Template{}, application.ErrNoTemplate
	}
	return t, err
}

// Blocked : l'adresse est-elle définitivement bloquée ? La comparaison est insensible à la casse.
func (s *Store) Blocked(ctx context.Context, email string) (bool, error) {
	var exists bool
	err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM suppressions WHERE email = $1)`,
		strings.ToLower(strings.TrimSpace(email))).Scan(&exists)
	return exists, err
}

// Block inscrit une adresse sur la liste de blocage (rebond permanent, plainte, décision manuelle).
func (s *Store) Block(ctx context.Context, email, reason, detail string) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO suppressions (email, reason, detail) VALUES ($1, $2, $3)
		ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, detail = EXCLUDED.detail`,
		strings.ToLower(strings.TrimSpace(email)), reason, detail)
	return err
}

// Ping vérifie que la base répond. Sert à la sonde de disponibilité : un service qui ne peut plus lire ses
// gabarits n'enverra rien, et doit le dire.
func (s *Store) Ping(ctx context.Context) error { return s.Pool.Ping(ctx) }

// Unblock retire une adresse de la liste de blocage. Rend false si elle n'y était pas.
//
// Indispensable : un blocage à tort coupe une personne de la récupération de son compte, et les messages
// obligatoires ne passent PAS outre un blocage. Il faut donc une porte de sortie.
func (s *Store) Unblock(ctx context.Context, email string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM suppressions WHERE email = $1`,
		strings.ToLower(strings.TrimSpace(email)))
	return tag.RowsAffected() > 0, err
}

// Blocks liste les adresses bloquées, les plus récentes d'abord.
func (s *Store) Blocks(ctx context.Context, limit int) ([]application.Block, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	rows, err := s.Pool.Query(ctx, `SELECT email, reason, detail, created_at FROM suppressions
		ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []application.Block
	for rows.Next() {
		var b application.Block
		if err := rows.Scan(&b.Email, &b.Reason, &b.Detail, &b.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// list garantit un tableau, jamais NULL : les colonnes sont NOT NULL, et un gabarit sans paragraphe ni ligne
// de tableau est parfaitement légitime (un e-mail qui ne porte qu'un code, par exemple).
func list(in []string) []string {
	if in == nil {
		return []string{}
	}
	return in
}

// base garantit une valeur acceptée par la contrainte de la table.
func base(b string) string {
	if b == "backoffice" {
		return b
	}
	return "site"
}

// PutTemplate crée ou remplace un gabarit. Sert à l'amorçage et au backoffice.
func (s *Store) PutTemplate(ctx context.Context, t domain.Template) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO templates (key, locale, subject, preheader, title, paragraphs, cta_label, cta_path, cta_base, note, row_fields, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
		ON CONFLICT (key, locale) DO UPDATE SET subject = EXCLUDED.subject, preheader = EXCLUDED.preheader,
			title = EXCLUDED.title, paragraphs = EXCLUDED.paragraphs, cta_label = EXCLUDED.cta_label,
			cta_path = EXCLUDED.cta_path, cta_base = EXCLUDED.cta_base, note = EXCLUDED.note,
			row_fields = EXCLUDED.row_fields, updated_at = now()`,
		t.Key, domain.NormalizeLocale(t.Locale), t.Subject, t.Preheader, t.Title, list(t.Paragraphs),
		t.CTALabel, t.CTAPath, base(t.CTABase), t.Note, list(t.RowFields))
	return err
}
