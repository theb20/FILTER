package cinetpay

import (
	"context"

	"github.com/theb20/FILTER/backend/services/finance/internal/application"
)

// Provider branche le client CinetPay sur le port application.PaymentProvider.
type Provider struct{ C *Client }

var _ application.PaymentProvider = Provider{}

func (p Provider) Name() string  { return p.C.Name() }
func (p Provider) Sandbox() bool { return p.C.Sandbox() }

func (p Provider) Initialize(ctx context.Context, in application.ProviderPayment) (*application.ProviderInit, error) {
	r, err := p.C.Initialize(ctx, Payment{MerchantTxID: in.MerchantTxID, Currency: in.Currency, Lang: in.Lang, Designation: in.Designation,
		Amount: in.Amount, Email: in.Email, FirstName: in.FirstName, LastName: in.LastName, Phone: in.Phone,
		SuccessURL: in.SuccessURL, FailedURL: in.FailedURL, NotifyURL: in.NotifyURL})
	if err != nil {
		return nil, err
	}
	return &application.ProviderInit{ProviderTxID: r.ProviderTxID, PaymentURL: r.PaymentURL, NotifyToken: r.NotifyToken}, nil
}

func (p Provider) Status(ctx context.Context, merchantTxID string) (*application.ProviderStatus, error) {
	st, err := p.C.Status(ctx, merchantTxID)
	if err != nil {
		return nil, err
	}
	return &application.ProviderStatus{Status: st.Status, Label: st.ProviderLabel, ProviderTxID: st.ProviderTxID, PayerPhone: st.PayerPhone}, nil
}

func (p Provider) ParseNotification(body []byte) (*application.ProviderNotification, error) {
	n, err := ParseNotification(body)
	if err != nil {
		return nil, err
	}
	return &application.ProviderNotification{NotifyToken: n.NotifyToken, MerchantTxID: n.MerchantTxID, ProviderTxID: n.ProviderTxID}, nil
}
