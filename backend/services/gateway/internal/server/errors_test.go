package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ogen-go/ogen/validate"
)

func TestErrorHandlerReportsInvalidContractField(t *testing.T) {
	s := &Server{}
	req := httptest.NewRequest(http.MethodPost, "/v1/admin/products", nil)
	rec := httptest.NewRecorder()

	s.errorHandler(req.Context(), rec, req, &validate.Error{
		Fields: []validate.FieldError{{Name: "gtin", Error: errors.New("invalid value")}},
	})

	var got struct {
		Errors []struct {
			Field   string `json:"field"`
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if rec.Code != http.StatusUnprocessableEntity || len(got.Errors) != 1 {
		t.Fatalf("unexpected validation response: %d %s", rec.Code, rec.Body.String())
	}
	if got.Errors[0].Field != "gtin" || got.Errors[0].Message != "Valeur invalide pour « gtin »." {
		t.Fatalf("validation field was not reported: %+v", got.Errors[0])
	}
}
