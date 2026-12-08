package server

import (
	"context"
	"strings"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	pb "github.com/theb20/FILTER/backend/pkg/gen/notification/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
	"google.golang.org/grpc/codes"
)

// Administration des e-mails : le CONTENU des messages et la liste des adresses bloquées.
//
// Ce que ces routes NE font pas : déclencher un envoi. Le seul chemin d'envoi reste la table des règles du
// service notification appliquée aux événements. Une porte d'administration capable d'envoyer un e-mail à une
// adresse choisie serait un moyen d'écrire à n'importe qui depuis notre domaine.

func (h *handler) notification() (pb.NotificationServiceClient, error) {
	if h.notif == nil {
		return nil, apperr.New(codes.Unimplemented, apperr.CodeNotImplemented, "le service notification n'est pas configuré")
	}
	return h.notif, nil
}

func toNotifTemplate(t *pb.Template) api.NotificationTemplate {
	out := api.NotificationTemplate{
		Key: t.GetKey(), Locale: api.Locale(t.GetLocale()), Subject: t.GetSubject(),
		Preheader: t.GetPreheader(), Title: t.GetTitle(), Paragraphs: strs(t.GetParagraphs()),
		CtaLabel: t.GetCtaLabel(), CtaPath: t.GetCtaPath(),
		CtaBase: api.NotificationTemplateCtaBase(t.GetCtaBase()), Note: t.GetNote(),
		RowFields: strs(t.GetRowFields()),
	}
	if ts := t.GetUpdatedAt(); ts != nil {
		out.UpdatedAt = api.NewOptNilDateTime(ts.AsTime())
	} else {
		out.UpdatedAt.SetToNull()
	}
	return out
}

// strs garantit un tableau JSON, jamais `null` : un client qui itère sur la réponse ne doit pas avoir à se
// défendre contre l'absence.
func strs(in []string) []string {
	if in == nil {
		return []string{}
	}
	return in
}

// fromNotifInput traduit ce que le backoffice envoie. La validation de fond (chemin relatif, base connue) est
// faite par le service, qui est la seule autorité sur son contenu : le gateway ne la duplique pas.
func fromNotifInput(in *api.NotificationTemplateInput) *pb.Template {
	return &pb.Template{
		Key: in.GetKey(), Locale: string(in.GetLocale()), Subject: in.GetSubject(),
		Preheader: in.Preheader.Or(""), Title: in.Title.Or(""), Paragraphs: in.GetParagraphs(),
		CtaLabel: in.CtaLabel.Or(""), CtaPath: in.CtaPath.Or(""),
		CtaBase: string(in.CtaBase.Or("site")), Note: in.Note.Or(""), RowFields: in.GetRowFields(),
	}
}

func (h *handler) AdminNotificationTemplatesList(ctx context.Context, p api.AdminNotificationTemplatesListParams) (api.AdminNotificationTemplatesListRes, error) {
	c, err := h.notification()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	req := &pb.ListTemplatesRequest{}
	if v, ok := p.Locale.Get(); ok {
		s := string(v)
		req.Locale = &s
	}
	if v, ok := p.KeyPrefix.Get(); ok {
		s := strings.TrimSpace(v)
		req.KeyPrefix = &s
	}
	res, err := c.ListTemplates(ctx, req)
	if err != nil {
		return nil, err
	}
	out := api.AdminNotificationTemplatesListOKApplicationJSON{}
	for _, t := range res.GetItems() {
		out = append(out, toNotifTemplate(t))
	}
	return &out, nil
}

func (h *handler) AdminNotificationTemplatesPut(ctx context.Context, req *api.NotificationTemplateInput) (api.AdminNotificationTemplatesPutRes, error) {
	c, err := h.notification()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := c.PutTemplate(ctx, &pb.PutTemplateRequest{Template: fromNotifInput(req)})
	if err != nil {
		return nil, err
	}
	out := toNotifTemplate(res.GetTemplate())
	return &out, nil
}

func (h *handler) AdminNotificationTemplatesPreview(ctx context.Context, req *api.NotificationTemplateInput) (api.AdminNotificationTemplatesPreviewRes, error) {
	c, err := h.notification()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := c.PreviewTemplate(ctx, &pb.PreviewTemplateRequest{Template: fromNotifInput(req)})
	if err != nil {
		return nil, err
	}
	return &api.NotificationTemplatePreview{
		Subject: res.GetSubject(), HTML: res.GetHtml(), Text: res.GetText(),
		UnknownFields: strs(res.GetUnknownFields()),
		KnownFields:   strs(res.GetKnownFields()),
	}, nil
}

func (h *handler) AdminSuppressionsList(ctx context.Context) (api.AdminSuppressionsListRes, error) {
	c, err := h.notification()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := c.ListSuppressions(ctx, &pb.ListSuppressionsRequest{})
	if err != nil {
		return nil, err
	}
	out := api.AdminSuppressionsListOKApplicationJSON{}
	for _, s := range res.GetItems() {
		out = append(out, api.Suppression{
			Email: s.GetEmail(), Reason: api.SuppressionReason(s.GetReason()),
			Detail: s.GetDetail(), CreatedAt: s.GetCreatedAt().AsTime(),
		})
	}
	return &out, nil
}

func (h *handler) AdminSuppressionsUnblock(ctx context.Context, p api.AdminSuppressionsUnblockParams) (api.AdminSuppressionsUnblockRes, error) {
	c, err := h.notification()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := c.Unblock(ctx, &pb.UnblockRequest{Email: p.Email})
	if err != nil {
		return nil, err
	}
	return &api.SuppressionUnblocked{Removed: res.GetRemoved()}, nil
}
