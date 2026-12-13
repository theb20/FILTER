package domain

import (
	"fmt"
	"testing"
)

func TestCategoriesPreferees(t *testing.T) {
	ok := DefaultPreferences()
	ok.Shop.Categories = []string{"filtration", "epi"}
	if err := ok.Validate(); err != nil {
		t.Fatalf("valide refusé : %v", err)
	}
	for name, cats := range map[string][]string{
		"double":   {"epi", "epi"},
		"invalide": {"Filtration !"},
		"vide":     {""},
	} {
		p := DefaultPreferences()
		p.Shop.Categories = cats
		if p.Validate() == nil {
			t.Errorf("%s : accepté", name)
		}
	}
	trop := DefaultPreferences()
	for i := 0; i <= MaxShopCategories; i++ {
		trop.Shop.Categories = append(trop.Shop.Categories, fmt.Sprintf("c-%d", i))
	}
	if trop.Validate() == nil {
		t.Error("plus de 20 catégories acceptées")
	}
	c := ok.Clone()
	c.Shop.Categories[0] = "x"
	if ok.Shop.Categories[0] != "filtration" {
		t.Error("Clone partage le tableau des catégories")
	}
}
