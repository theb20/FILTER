package grpcserver

import (
	"context"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	pb "github.com/theb20/FILTER/backend/pkg/gen/financeadmin/v1"
	"github.com/theb20/FILTER/backend/services/finance/internal/application"
	"github.com/theb20/FILTER/backend/services/finance/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// ── paiement des devis ──

func paySetTo(v *application.PaymentSettingsView) *pb.PaymentSettings {
	out := &pb.PaymentSettings{MobileMoneyEnabled: v.MobileMoneyEnabled, ProviderConfigured: v.ProviderConfigured, ProviderSandbox: v.ProviderSandbox,
		BankName: v.BankName, AccountHolder: v.AccountHolder, Iban: v.IBAN, Bic: v.BIC, AccountNumber: v.AccountNumber, BankInstructions: v.BankInfo,
		DepositCategoryId: v.DepositCategoryID, TotalCategoryId: v.TotalCategoryID, MobileMoneyAccountId: v.MobileMoneyAccountID,
		BankTransferAccountId: v.BankTransferAccountID, JournalId: v.JournalID, AccountingReady: v.AccountingReady()}
	if v.UpdatedAt != nil {
		out.UpdatedAt = timestamppb.New(*v.UpdatedAt)
	}
	return out
}

func qpTo(p *domain.QuotePayment) *pb.QuotePayment {
	out := &pb.QuotePayment{Id: p.ID, RequestId: p.RequestID, QuoteNumber: p.QuoteNumber, DueKind: p.DueKind, Method: p.Method, Status: p.Status,
		Amount: p.Amount, Currency: p.Currency, CustomerEmail: p.CustomerEmail, CustomerName: p.CustomerName, Provider: p.Provider,
		ProviderTransactionId: p.ProviderTxID, PayerPhone: p.PayerPhone, FailureReason: p.FailureReason, Note: p.Note, OperationId: p.OperationID,
		DecidedBy: p.DecidedBy, CreatedAt: timestamppb.New(p.CreatedAt)}
	if p.SettledAt != nil {
		out.SettledAt = timestamppb.New(*p.SettledAt)
	}
	return out
}

func (s *Server) GetPaymentSettings(ctx context.Context, _ *pb.GetPaymentSettingsRequest) (*pb.GetPaymentSettingsResponse, error) {
	v, err := s.Svc.GetPaymentSettings(ctx)
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.GetPaymentSettingsResponse{Settings: paySetTo(v)}, nil
}

func (s *Server) PutPaymentSettings(ctx context.Context, r *pb.PutPaymentSettingsRequest) (*pb.PutPaymentSettingsResponse, error) {
	in := r.GetSettings()
	v, err := s.Svc.PutPaymentSettings(ctx, actor(ctx), domain.PaymentSettings{MobileMoneyEnabled: in.GetMobileMoneyEnabled(), BankName: in.GetBankName(),
		AccountHolder: in.GetAccountHolder(), IBAN: in.GetIban(), BIC: in.GetBic(), AccountNumber: in.GetAccountNumber(), BankInfo: in.GetBankInstructions(),
		DepositCategoryID: in.DepositCategoryId, TotalCategoryID: in.TotalCategoryId, MobileMoneyAccountID: in.MobileMoneyAccountId,
		BankTransferAccountID: in.BankTransferAccountId, JournalID: in.JournalId})
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.PutPaymentSettingsResponse{Settings: paySetTo(v)}, nil
}

func (s *Server) StartQuotePayment(ctx context.Context, r *pb.StartQuotePaymentRequest) (*pb.StartQuotePaymentResponse, error) {
	p, url, err := s.Svc.StartQuotePayment(ctx, application.StartPaymentInput{RequestID: r.GetRequestId(), QuoteNumber: r.GetQuoteNumber(),
		DueKind: r.GetDueKind(), Method: r.GetMethod(), AmountDue: r.GetAmountDue(), CustomerEmail: r.GetCustomerEmail(), CustomerName: r.GetCustomerName(),
		CustomerPhone: r.GetCustomerPhone(), Lang: r.GetLang(), ReturnURL: r.GetReturnUrl()})
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.StartQuotePaymentResponse{Payment: qpTo(p), RedirectUrl: url}, nil
}

func (s *Server) ListQuotePayments(ctx context.Context, r *pb.ListQuotePaymentsRequest) (*pb.ListQuotePaymentsResponse, error) {
	p, err := s.Svc.ListQuotePayments(ctx, application.PaymentFilter{RequestID: r.RequestId, RequestIDs: r.GetRequestIds(), Status: r.Status},
		int(r.GetPage().GetPage()), int(r.GetPage().GetPageSize()))
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	out := &pb.ListQuotePaymentsResponse{Items: []*pb.QuotePayment{}, Page: pageResp(p)}
	for _, x := range p.Items {
		out.Items = append(out.Items, qpTo(x))
	}
	return out, nil
}

func (s *Server) CheckQuotePayment(ctx context.Context, r *pb.CheckQuotePaymentRequest) (*pb.CheckQuotePaymentResponse, error) {
	p, err := s.Svc.CheckQuotePayment(ctx, r.GetId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.CheckQuotePaymentResponse{Payment: qpTo(p)}, nil
}

func (s *Server) ConfirmQuotePayment(ctx context.Context, r *pb.ConfirmQuotePaymentRequest) (*pb.ConfirmQuotePaymentResponse, error) {
	p, err := s.Svc.ConfirmQuotePayment(ctx, actor(ctx), r.GetId(), r.GetReceivedOn(), r.GetNote())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.ConfirmQuotePaymentResponse{Payment: qpTo(p)}, nil
}

func (s *Server) RejectQuotePayment(ctx context.Context, r *pb.RejectQuotePaymentRequest) (*pb.RejectQuotePaymentResponse, error) {
	p, err := s.Svc.RejectQuotePayment(ctx, actor(ctx), r.GetId(), r.GetReason())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.RejectQuotePaymentResponse{Payment: qpTo(p)}, nil
}

func (s *Server) RecordQuotePaymentAccounting(ctx context.Context, r *pb.RecordQuotePaymentAccountingRequest) (*pb.RecordQuotePaymentAccountingResponse, error) {
	p, err := s.Svc.RecordQuotePaymentAccounting(ctx, actor(ctx), r.GetId())
	if err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.RecordQuotePaymentAccountingResponse{Payment: qpTo(p)}, nil
}

func (s *Server) HandlePaymentNotification(ctx context.Context, r *pb.HandlePaymentNotificationRequest) (*pb.HandlePaymentNotificationResponse, error) {
	if err := s.Svc.HandlePaymentNotification(ctx, r.GetProvider(), r.GetBody()); err != nil {
		return nil, apperr.ToGRPC(err)
	}
	return &pb.HandlePaymentNotificationResponse{}, nil
}
