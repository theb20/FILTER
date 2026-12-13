package application

import (
	"testing"

	"github.com/theb20/FILTER/backend/services/orders/internal/domain"
)

func TestStockAvailability(t *testing.T) {
	pr := &pricing{lowStock: 3, zone: &domain.Zone{DaysMin: 2, DaysMax: 4}}
	leadTime := 5

	tests := []struct {
		name     string
		item     AvailabilityInput
		level    *StockLevel
		status   string
		quantity *int64
		shipsMin int
		shipsMax int
		leadTime *int
	}{
		{name: "out of stock", level: &StockLevel{}, status: "out_of_stock", shipsMin: 2, shipsMax: 4},
		{name: "low stock", level: &StockLevel{OnHand: 3}, status: "low_stock", quantity: int64p(3), shipsMin: 2, shipsMax: 4},
		{name: "available", level: &StockLevel{OnHand: 4}, status: "in_stock", shipsMin: 2, shipsMax: 4},
		{name: "made to order", item: AvailabilityInput{MadeToOrder: true, LeadTimeDays: &leadTime}, status: "made_to_order", shipsMin: 7, shipsMax: 9, leadTime: &leadTime},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := stockAvailability(tt.item, tt.level, pr)
			if got.Status != tt.status || got.ShipsMin != tt.shipsMin || got.ShipsMax != tt.shipsMax {
				t.Fatalf("got status/range %q %d-%d; want %q %d-%d", got.Status, got.ShipsMin, got.ShipsMax, tt.status, tt.shipsMin, tt.shipsMax)
			}
			if !sameInt64(got.Quantity, tt.quantity) || !sameInt(got.LeadTimeDays, tt.leadTime) {
				t.Fatalf("got quantity/lead-time %v/%v; want %v/%v", got.Quantity, got.LeadTimeDays, tt.quantity, tt.leadTime)
			}
		})
	}
}

func int64p(value int64) *int64 { return &value }

func sameInt64(a, b *int64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func sameInt(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}
