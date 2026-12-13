package server

import (
	"context"

	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
)

// Préférences d'interface du compte connecté : le compte est TOUJOURS celui du jeton (jamais un identifiant de l'appelant),
// donc un membre ne peut ni lire ni écrire celles d'un autre. Le personnel et les clients ont deux mondes séparés.

func toPreferences(p *identityv1.Preferences) api.Preferences {
	g := p.GetGuide()
	seen := g.GetSeen()
	if seen == nil {
		seen = []string{}
	}
	cats := p.GetShop().GetCategories()
	if cats == nil {
		cats = []string{}
	}
	return api.Preferences{
		Guide: api.GuidePreferences{Enabled: g.GetEnabled(), Animations: api.GuidePreferencesAnimations(g.GetAnimations()), Seen: seen},
		Shop:  api.NewOptShopPreferences(api.ShopPreferences{Categories: cats}),
	}
}

// fromPreferences : la section « boutique » absente de la requête reprend la valeur enregistrée (`current`), pour que
// l'écran qui n'envoie que le guide (backoffice, visites guidées) n'efface pas les catégories préférées.
func fromPreferences(p *api.Preferences, current *identityv1.Preferences) *identityv1.Preferences {
	shop := current.GetShop()
	if s, ok := p.Shop.Get(); ok {
		shop = &identityv1.ShopPreferences{Categories: s.Categories}
	}
	return &identityv1.Preferences{Guide: &identityv1.GuidePreferences{Enabled: p.Guide.Enabled, Animations: string(p.Guide.Animations), Seen: p.Guide.Seen}, Shop: shop}
}

// mergedPut enregistre les préférences ; si la section « boutique » manque, elle relit d'abord la valeur enregistrée.
func (h *handler) mergedPut(ctx context.Context, kind identityv1.PrincipalKind, sub string, req *api.Preferences) (*identityv1.PutPreferencesResponse, error) {
	var current *identityv1.Preferences
	if !req.Shop.Set {
		cur, err := h.id.GetPreferences(ctx, &identityv1.GetPreferencesRequest{Kind: kind, PrincipalId: sub})
		if err != nil {
			return nil, err
		}
		current = cur.GetPreferences()
	}
	return h.id.PutPreferences(ctx, &identityv1.PutPreferencesRequest{Kind: kind, PrincipalId: sub, Preferences: fromPreferences(req, current)})
}

func (h *handler) AdminGetMyPreferences(ctx context.Context) (api.AdminGetMyPreferencesRes, error) {
	sub := claimsFrom(ctx).Subject
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := h.id.GetPreferences(ctx, &identityv1.GetPreferencesRequest{Kind: identityv1.PrincipalKind_PRINCIPAL_KIND_STAFF, PrincipalId: sub})
	if err != nil {
		return nil, err
	}
	out := toPreferences(res.GetPreferences())
	return &out, nil
}

func (h *handler) AdminPutMyPreferences(ctx context.Context, req *api.Preferences) (api.AdminPutMyPreferencesRes, error) {
	sub := claimsFrom(ctx).Subject
	ctx, cancel := h.staffCtx(ctx)
	defer cancel()
	res, err := h.mergedPut(ctx, identityv1.PrincipalKind_PRINCIPAL_KIND_STAFF, sub, req)
	if err != nil {
		return nil, err
	}
	out := toPreferences(res.GetPreferences())
	return &out, nil
}

func (h *handler) GetMyPreferences(ctx context.Context) (api.GetMyPreferencesRes, error) {
	sub := claimsFrom(ctx).Subject
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	res, err := h.id.GetPreferences(ctx, &identityv1.GetPreferencesRequest{Kind: identityv1.PrincipalKind_PRINCIPAL_KIND_CUSTOMER, PrincipalId: sub})
	if err != nil {
		return nil, err
	}
	out := toPreferences(res.GetPreferences())
	return &out, nil
}

func (h *handler) PutMyPreferences(ctx context.Context, req *api.Preferences) (api.PutMyPreferencesRes, error) {
	sub := claimsFrom(ctx).Subject
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	res, err := h.mergedPut(ctx, identityv1.PrincipalKind_PRINCIPAL_KIND_CUSTOMER, sub, req)
	if err != nil {
		return nil, err
	}
	out := toPreferences(res.GetPreferences())
	return &out, nil
}

// PutMyLoginAlerts active ou désactive l'e-mail envoyé à chaque connexion. Le compte est celui du jeton.
//
// Ce réglage a sa propre route, à l'écart des préférences d'interface : celles-ci sont remplacées EN BLOC
// (dernière écriture gagnante), ce qui réactiverait ou désactiverait un réglage de sécurité par effet de bord.
// Les ALERTES de sécurité (mot de passe modifié, double authentification, sessions révoquées, nouvel appareil)
// ne sont jamais désactivables et ne passent pas par ici.
func (h *handler) PutMyLoginAlerts(ctx context.Context, req *api.LoginAlertsPreference) (api.PutMyLoginAlertsRes, error) {
	sub := claimsFrom(ctx).Subject
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	res, err := h.id.SetLoginAlerts(ctx, &identityv1.SetLoginAlertsRequest{UserId: sub, Enabled: req.Enabled})
	if err != nil {
		return nil, err
	}
	return &api.LoginAlertsPreference{Enabled: res.GetEnabled()}, nil
}
