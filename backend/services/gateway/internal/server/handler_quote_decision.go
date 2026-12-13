package server

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"

	pb "github.com/theb20/FILTER/backend/pkg/gen/contentadmin/v1"
	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
	"google.golang.org/grpc/codes"
	"google.golang.org/protobuf/types/known/structpb"
)

// DecideMyQuote : réponse du client à un devis ENVOYÉ.
//   - accept    : le devis est accepté (le paiement en ligne reste possible tant qu'il est valide) ;
//   - decline   : refus motivé (note obligatoire), la demande est clôturée ;
//   - negotiate : le client indique ce qu'il veut revoir (note obligatoire), la demande repasse « en cours » ;
//   - renew     : devis expiré, le client en demande la reconduction, la demande repasse « en cours ».
//
// La réponse est écrite sur la demande (champs decision, decisionNote, decisionAt) : l'équipe la voit dans le backoffice.
func (h *handler) DecideMyQuote(ctx context.Context, req *api.QuoteDecisionInput, params api.DecideMyQuoteParams) (api.DecideMyQuoteRes, error) {
	c, err := h.content()
	if err != nil {
		return nil, err
	}
	ctx, cancel := h.rpc(ctx)
	defer cancel()
	id := params.ID.String()
	_, request, t, err := h.myQuote(ctx, id)
	if err != nil {
		return nil, err
	}
	note := ""
	if req.Note.Set && !req.Note.Null {
		note = strings.TrimSpace(req.Note.Value)
	}
	refuse := func(msg string) error { return apperr.New(codes.FailedPrecondition, apperr.CodeConflict, msg) }
	needNote := func(msg string) error {
		if utf8.RuneCountInString(note) < 5 {
			return apperr.Validation(msg, apperr.Field{Pointer: "/note", Code: "NOTE_REQUIRED", Message: msg})
		}
		return nil
	}
	if str(request, "status") != "quoted" {
		return nil, refuse("ce devis n'attend plus de réponse")
	}
	expired := t.expired(time.Now())
	data := map[string]any{"decisionAt": time.Now().UTC().Format(time.RFC3339), "decisionNote": note}
	switch req.Decision {
	case api.QuoteDecisionInputDecisionAccept:
		if expired {
			return nil, refuse("ce devis a expiré : demandez sa reconduction")
		}
		data["decision"] = "accepted"
	case api.QuoteDecisionInputDecisionDecline:
		if err := needNote("indiquez la raison du refus"); err != nil {
			return nil, err
		}
		data["decision"], data["status"] = "declined", "closed"
	case api.QuoteDecisionInputDecisionNegotiate:
		if err := needNote("indiquez ce que vous souhaitez revoir dans ce devis"); err != nil {
			return nil, err
		}
		data["decision"], data["status"] = "negotiation", "in_progress"
	case api.QuoteDecisionInputDecisionRenew:
		if !expired {
			return nil, refuse("ce devis est encore valable : vous pouvez l'accepter")
		}
		data["decision"], data["status"] = "renewal", "in_progress"
	default:
		return nil, apperr.Validation("réponse inconnue")
	}
	s, err := structpb.NewStruct(data)
	if err != nil {
		return nil, apperr.Internal(err)
	}
	if _, err := c.UpdateDocument(ctx, &pb.UpdateDocumentRequest{Kind: "quote_request", Id: id, Data: s}); err != nil {
		return nil, err
	}
	return &api.DecideMyQuoteNoContent{}, nil
}

// myDecision : dernière réponse du client, telle qu'enregistrée sur la demande.
func myDecision(m map[string]any) api.OptMyQuoteDecision {
	kind := str(m, "decision")
	at, err := time.Parse(time.RFC3339, str(m, "decisionAt"))
	if kind == "" || err != nil {
		return api.OptMyQuoteDecision{}
	}
	d := api.MyQuoteDecision{Kind: api.MyQuoteDecisionKind(kind), At: at}
	if n := str(m, "decisionNote"); n != "" {
		d.Note = api.NewOptString(n)
	}
	return api.NewOptMyQuoteDecision(d)
}
