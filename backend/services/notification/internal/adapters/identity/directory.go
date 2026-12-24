package identity

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	notificationapp "github.com/theb20/FILTER/backend/services/notification/internal/application"
)

const staffPageSize = 100

type Directory struct {
	client identityv1.IdentityServiceClient
}

func NewDirectory(client identityv1.IdentityServiceClient) *Directory {
	return &Directory{client: client}
}

func (d *Directory) User(context.Context, string) (string, string, error) {
	return "", "", notificationapp.ErrAudienceUnsupported
}

func (d *Directory) OrderCustomer(context.Context, string) (string, string, error) {
	return "", "", notificationapp.ErrAudienceUnsupported
}

func (d *Directory) StaffWithPermission(ctx context.Context, permission string) ([]notificationapp.Recipient, error) {
	if d.client == nil {
		return nil, errors.New("annuaire identity indisponible")
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	var recipients []notificationapp.Recipient
	seen := make(map[string]struct{})
	for page := int32(1); ; page++ {
		staffPage, err := d.client.ListStaffUsers(ctx, &identityv1.ListStaffUsersRequest{
			Page: &commonv1.PageRequest{Page: page, PageSize: staffPageSize},
		})
		if err != nil {
			return nil, fmt.Errorf("lecture du personnel identity: %w", err)
		}
		if staffPage == nil || staffPage.GetPage() == nil {
			return nil, errors.New("réponse de pagination identity invalide")
		}
		for _, staff := range staffPage.GetItems() {
			if staff == nil || staff.GetStatus() != identityv1.StaffStatus_STAFF_STATUS_ACTIVE || strings.TrimSpace(staff.GetEmail()) == "" {
				continue
			}
			check, err := d.client.CheckPermission(ctx, &identityv1.CheckPermissionRequest{
				StaffId: staff.GetId(), Permission: permission,
			})
			if err != nil {
				return nil, fmt.Errorf("vérification de permission identity: %w", err)
			}
			if check == nil || !check.GetAllowed() {
				continue
			}
			email := strings.TrimSpace(staff.GetEmail())
			key := strings.ToLower(email)
			if _, exists := seen[key]; exists {
				continue
			}
			seen[key] = struct{}{}
			recipients = append(recipients, notificationapp.Recipient{Email: email, Locale: "fr"})
		}
		if page >= staffPage.GetPage().GetTotalPages() {
			break
		}
	}
	return recipients, nil
}
