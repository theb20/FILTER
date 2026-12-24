package domain

import (
	"fmt"
	"regexp"

	"github.com/theb20/FILTER/backend/pkg/apperr"
)

// PrincipalKind distingue les deux mondes de comptes (jamais mélangés) : le personnel et les clients.
type PrincipalKind string

const (
	PrincipalStaff    PrincipalKind = "staff"
	PrincipalCustomer PrincipalKind = "customer"
)

// Bornes du contrat (components.schemas.GuidePreferences).
const (
	MaxGuideSeen   = 200
	GuideSeenIDMax = 64
)

var guideSeenID = regexp.MustCompile(`^[a-z0-9-]+$`)

// MaxShopCategories : catégories préférées retenues au plus (slugs du catalogue).
const (
	MaxShopCategories = 20
	ShopCategoryMax   = 80
)

// GuidePreferences : préférences du guide visuel (visites guidées).
type GuidePreferences struct {
	Enabled    bool
	Animations string // "auto" | "off"
	Seen       []string
}

// Preferences : préférences d'interface d'un compte, synchronisées entre appareils.
// Chaque section a ses défauts : un compte qui n'a jamais rien enregistré les reçoit.
// ShopPreferences : catégories préférées du client (slugs du catalogue), pour personnaliser l'accueil.
type ShopPreferences struct {
	Categories []string
}

type Preferences struct {
	Guide GuidePreferences
	Shop  ShopPreferences
}

func DefaultPreferences() Preferences {
	return Preferences{Guide: GuidePreferences{Enabled: true, Animations: "auto", Seen: []string{}}, Shop: ShopPreferences{Categories: []string{}}}
}

// Clone renvoie une copie indépendante (la liste `Seen` n'est jamais partagée entre appelants).
func (p Preferences) Clone() Preferences {
	p.Guide.Seen = append([]string{}, p.Guide.Seen...)
	p.Shop.Categories = append([]string{}, p.Shop.Categories...)
	return p
}

// Validate applique les bornes du contrat ; chaque champ fautif est signalé.
func (p Preferences) Validate() error {
	var f []apperr.Field
	add := func(ptr, msg string) {
		f = append(f, apperr.Field{Pointer: ptr, Code: apperr.CodeValidation, Message: msg})
	}
	if p.Guide.Animations != "auto" && p.Guide.Animations != "off" {
		add("/guide/animations", `doit valoir « auto » ou « off »`)
	}
	if len(p.Guide.Seen) > MaxGuideSeen {
		add("/guide/seen", fmt.Sprintf("au plus %d visites", MaxGuideSeen))
	}
	seen := make(map[string]bool, len(p.Guide.Seen))
	for i, id := range p.Guide.Seen {
		ptr := fmt.Sprintf("/guide/seen/%d", i)
		switch {
		case id == "" || len(id) > GuideSeenIDMax || !guideSeenID.MatchString(id):
			add(ptr, "identifiant invalide (lettres minuscules, chiffres et tirets, 64 caractères au plus)")
		case seen[id]:
			add(ptr, "identifiant en double")
		}
		seen[id] = true
	}
	if len(p.Shop.Categories) > MaxShopCategories {
		add("/shop/categories", fmt.Sprintf("au plus %d catégories", MaxShopCategories))
	}
	cats := make(map[string]bool, len(p.Shop.Categories))
	for i, slug := range p.Shop.Categories {
		ptr := fmt.Sprintf("/shop/categories/%d", i)
		switch {
		case slug == "" || len(slug) > ShopCategoryMax || !guideSeenID.MatchString(slug):
			add(ptr, "catégorie invalide (lettres minuscules, chiffres et tirets, 80 caractères au plus)")
		case cats[slug]:
			add(ptr, "catégorie en double")
		}
		cats[slug] = true
	}
	if len(f) > 0 {
		return apperr.Validation("préférences invalides", f...)
	}
	return nil
}
