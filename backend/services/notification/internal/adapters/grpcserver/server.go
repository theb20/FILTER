// Package grpcserver expose au backoffice, et à lui seul, le contenu des e-mails et la liste de blocage.
//
// Ce serveur n'envoie RIEN. Le seul chemin d'envoi reste la table des règles appliquée aux événements : une
// porte d'administration capable de déclencher un e-mail serait un moyen d'en envoyer à n'importe qui.
package grpcserver

import (
	"context"
	"errors"
	"log/slog"
	"strings"

	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	notificationv1 "github.com/theb20/FILTER/backend/pkg/gen/notification/v1"
	"github.com/theb20/FILTER/backend/services/notification/internal/application"
	"github.com/theb20/FILTER/backend/services/notification/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Store est ce que le serveur attend de la base. Il ne voit ni le bus, ni l'expéditeur.
type Store interface {
	Templates(ctx context.Context, locale, keyPrefix string, limit, offset int) ([]domain.Template, int64, error)
	PutTemplate(ctx context.Context, t domain.Template) error
	Blocks(ctx context.Context, limit int) ([]application.Block, error)
	Unblock(ctx context.Context, email string) (bool, error)
}

// Previewer rend un gabarit sans rien enregistrer.
type Previewer interface {
	Preview(t domain.Template) (m domain.Message, known, unknown []string, err error)
}

type Server struct {
	notificationv1.UnimplementedNotificationServiceServer
	Store   Store
	Preview Previewer
	Brand   domain.Brand
	Log     *slog.Logger
}

// fail journalise la cause RÉELLE et ne rend qu'un message neutre à l'appelant. Sans la trace, une écriture
// refusée par la base est indiagnosticable depuis le backoffice.
func (s *Server) fail(what string, err error) error {
	log := s.Log
	if log == nil {
		log = slog.Default()
	}
	log.Error("administration : "+what, "error", err.Error())
	return status.Error(codes.Internal, what)
}

// bounds ramène une demande de pagination à des bornes sûres : une page_size non bornée laisserait un appel
// vider la table en une fois.
func bounds(pg, sz int32) (limit, offset int, size int32) {
	if sz <= 0 || sz > 200 {
		sz = 200
	}
	if pg <= 0 {
		pg = 1
	}
	return int(sz), int((pg - 1) * sz), sz
}

// pageOf décrit la page rendue.
func pageOf(pg, size int32, total int64) *commonv1.PageResponse {
	if pg <= 0 {
		pg = 1
	}
	pages := int32(0)
	if size > 0 {
		pages = int32((total + int64(size) - 1) / int64(size))
	}
	return &commonv1.PageResponse{Page: pg, PageSize: size, Total: total, TotalPages: pages}
}

func (s *Server) ListTemplates(ctx context.Context, req *notificationv1.ListTemplatesRequest) (*notificationv1.ListTemplatesResponse, error) {
	limit, offset, size := bounds(req.GetPage().GetPage(), req.GetPage().GetPageSize())
	list, total, err := s.Store.Templates(ctx, req.GetLocale(), req.GetKeyPrefix(), limit, offset)
	if err != nil {
		return nil, s.fail("lecture des gabarits", err)
	}
	out := &notificationv1.ListTemplatesResponse{Page: pageOf(req.GetPage().GetPage(), size, total)}
	for _, t := range list {
		out.Items = append(out.Items, toProto(t))
	}
	return out, nil
}

func (s *Server) PutTemplate(ctx context.Context, req *notificationv1.PutTemplateRequest) (*notificationv1.PutTemplateResponse, error) {
	t, err := fromProto(req.GetTemplate())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, err.Error())
	}
	if err := s.Store.PutTemplate(ctx, t); err != nil {
		return nil, s.fail("écriture du gabarit", err)
	}
	return &notificationv1.PutTemplateResponse{Template: toProto(t)}, nil
}

func (s *Server) PreviewTemplate(ctx context.Context, req *notificationv1.PreviewTemplateRequest) (*notificationv1.PreviewTemplateResponse, error) {
	t, err := fromProto(req.GetTemplate())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, err.Error())
	}
	m, known, unknown, err := s.Preview.Preview(t)
	if err != nil {
		return nil, status.Error(codes.Internal, "rendu du gabarit")
	}
	html, text, err := m.HTML(s.Brand, domain.LabelsFor(t.Locale))
	if err != nil {
		return nil, status.Error(codes.Internal, "rendu du gabarit")
	}
	return &notificationv1.PreviewTemplateResponse{Subject: m.Subject, Html: html, Text: text, UnknownFields: unknown, KnownFields: known}, nil
}

func (s *Server) ListSuppressions(ctx context.Context, req *notificationv1.ListSuppressionsRequest) (*notificationv1.ListSuppressionsResponse, error) {
	limit, _, size := bounds(req.GetPage().GetPage(), req.GetPage().GetPageSize())
	list, err := s.Store.Blocks(ctx, limit)
	if err != nil {
		return nil, s.fail("lecture de la liste de blocage", err)
	}
	out := &notificationv1.ListSuppressionsResponse{Page: pageOf(req.GetPage().GetPage(), size, int64(len(list)))}
	for _, b := range list {
		out.Items = append(out.Items, &notificationv1.Suppression{
			Email: b.Email, Reason: b.Reason, Detail: b.Detail, CreatedAt: timestamppb.New(b.CreatedAt),
		})
	}
	return out, nil
}

func (s *Server) Unblock(ctx context.Context, req *notificationv1.UnblockRequest) (*notificationv1.UnblockResponse, error) {
	email := strings.TrimSpace(req.GetEmail())
	if email == "" || !strings.Contains(email, "@") {
		return nil, status.Error(codes.InvalidArgument, "adresse e-mail attendue")
	}
	removed, err := s.Store.Unblock(ctx, email)
	if err != nil {
		return nil, s.fail("déblocage", err)
	}
	return &notificationv1.UnblockResponse{Removed: removed}, nil
}

func toProto(t domain.Template) *notificationv1.Template {
	out := &notificationv1.Template{
		Key: t.Key, Locale: t.Locale, Subject: t.Subject, Preheader: t.Preheader, Title: t.Title,
		Paragraphs: t.Paragraphs, CtaLabel: t.CTALabel, CtaPath: t.CTAPath, CtaBase: t.CTABase,
		Note: t.Note, RowFields: t.RowFields,
	}
	if !t.UpdatedAt.IsZero() {
		out.UpdatedAt = timestamppb.New(t.UpdatedAt)
	}
	return out
}

// fromProto valide ce qui vient du backoffice. Deux contrôles comptent vraiment :
//   - la BASE du lien doit rester « site » ou « backoffice » : c'est la configuration qui fournit l'URL, et
//     une valeur libre ouvrirait la porte à un lien arbitraire dans un e-mail signé de notre domaine ;
//   - le CHEMIN doit commencer par « / » : une valeur comme « https://ailleurs.example » remplacerait la base
//     et ferait de chaque e-mail un hameçon.
func fromProto(p *notificationv1.Template) (domain.Template, error) {
	key := strings.TrimSpace(p.GetKey())
	if key == "" {
		return domain.Template{}, errors.New("clé de gabarit vide")
	}
	path := strings.TrimSpace(p.GetCtaPath())
	if path != "" && !strings.HasPrefix(path, "/") {
		return domain.Template{}, errors.New("le chemin du lien doit commencer par « / » : la base vient de la configuration")
	}
	base := strings.TrimSpace(p.GetCtaBase())
	if base != "" && base != "site" && base != "backoffice" {
		return domain.Template{}, errors.New("la base du lien doit être « site » ou « backoffice »")
	}
	if base == "" {
		base = "site"
	}
	var paragraphs []string
	for _, s := range p.GetParagraphs() {
		if strings.TrimSpace(s) != "" {
			paragraphs = append(paragraphs, s)
		}
	}
	var rows []string
	for _, s := range p.GetRowFields() {
		if s = strings.TrimSpace(s); s == "" {
			continue
		}
		if !strings.Contains(s, ":") {
			return domain.Template{}, errors.New("une ligne de tableau s'écrit « champ:Libellé »")
		}
		rows = append(rows, s)
	}
	return domain.Template{
		Key: key, Locale: domain.NormalizeLocale(p.GetLocale()), Subject: p.GetSubject(),
		Preheader: p.GetPreheader(), Title: p.GetTitle(), Paragraphs: paragraphs,
		CTALabel: p.GetCtaLabel(), CTAPath: path, CTABase: base, Note: p.GetNote(), RowFields: rows,
	}, nil
}
