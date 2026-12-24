package domain

import (
	"strings"
	"testing"
)

func TestProductValidateShapeAllowsLongNames(t *testing.T) {
	p := Product{
		Name:            Localized{"fr": strings.Repeat("x", 301)},
		CategoryID:      "category-id",
		FulfillmentMode: FulfillStock,
		PriceMode:       PriceFixed,
	}

	if err := p.ValidateShape(); err != nil {
		t.Fatalf("ValidateShape() rejected a long product name: %v", err)
	}
}

func TestProductValidateShapeLimitsNameLength(t *testing.T) {
	p := Product{
		Name:            Localized{"fr": strings.Repeat("x", 20001)},
		CategoryID:      "category-id",
		FulfillmentMode: FulfillStock,
		PriceMode:       PriceFixed,
	}

	if err := p.ValidateShape(); err == nil {
		t.Fatal("ValidateShape() accepted a product name longer than 20,000 characters")
	}
}
