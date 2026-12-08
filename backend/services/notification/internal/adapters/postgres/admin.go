package postgres

import (
	"context"
	"strings"

	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
)

// Lectures et écritures d'ADMINISTRATION : elles servent le backoffice, jamais l'envoi. Elles sont ici, et
// non dans store.go, pour que le chemin d'envoi reste court à relire.

// Templates liste les gabarits, contenu compris. `locale` et `keyPrefix` sont des filtres facultatifs.
// Rend aussi le total, pour la pagination.
func (s *Store) Templates(ctx context.Context, locale, keyPrefix string, limit, offset int) ([]domain.Template, int64, error) {
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	locale, keyPrefix = strings.TrimSpace(locale), strings.TrimSpace(keyPrefix)
	// Les filtres vides sont neutralisés dans la requête : une seule requête préparée, aucun SQL assemblé.
	const q = `SELECT key, locale, subject, preheader, title, paragraphs, cta_label, cta_path, cta_base, note,
			row_fields, updated_at, count(*) OVER () AS total
		FROM templates
		WHERE ($1 = '' OR locale = $1) AND ($2 = '' OR key LIKE $2 || '%')
		ORDER BY key, locale LIMIT $3 OFFSET $4`
	rows, err := s.Pool.Query(ctx, q, locale, keyPrefix, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var (
		out   []domain.Template
		total int64
	)
	for rows.Next() {
		var t domain.Template
		if err := rows.Scan(&t.Key, &t.Locale, &t.Subject, &t.Preheader, &t.Title, &t.Paragraphs,
			&t.CTALabel, &t.CTAPath, &t.CTABase, &t.Note, &t.RowFields, &t.UpdatedAt, &total); err != nil {
			return nil, 0, err
		}
		out = append(out, t)
	}
	return out, total, rows.Err()
}
