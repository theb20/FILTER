package server

import (
	"reflect"
	"testing"

	contentpb "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	"google.golang.org/protobuf/types/known/structpb"
)

func quoteDoc(t *testing.T, items ...map[string]any) *contentpb.Document {
	t.Helper()
	list := make([]any, len(items))
	for i, it := range items {
		list[i] = it
	}
	s, err := structpb.NewStruct(map[string]any{"items": list})
	if err != nil {
		t.Fatal(err)
	}
	return &contentpb.Document{Data: s}
}

func TestMeilleuresVentes(t *testing.T) {
	docs := []*contentpb.Document{
		quoteDoc(t, map[string]any{"productId": "b", "quantity": 1.0}, map[string]any{"productId": "b", "quantity": 4.0}, map[string]any{"reference": "libre", "quantity": 99.0}),
		quoteDoc(t, map[string]any{"productId": "a", "quantity": 1.0}, map[string]any{"productId": "c", "quantity": 50.0}),
		quoteDoc(t, map[string]any{"productId": "a", "quantity": 2.0}),
		quoteDoc(t, map[string]any{"productId": "c", "quantity": 1.0}),
	}
	// a et c : 2 devis chacun (c a plus de quantité) ; b : 1 devis (deux lignes du même devis comptent une fois).
	if got, want := bestSellerIDs(docs), []string{"c", "a", "b"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("classement = %v, attendu %v", got, want)
	}
	if got := bestSellerIDs(nil); len(got) != 0 {
		t.Fatalf("sans devis : %v", got)
	}
}
