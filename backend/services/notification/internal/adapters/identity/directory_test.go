package identity

import (
	"context"
	"errors"
	"testing"

	commonv1 "github.com/theb20/FILTER/backend/pkg/gen/common/v1"
	identityv1 "github.com/theb20/FILTER/backend/pkg/gen/identity/v1"
	notificationapp "github.com/theb20/FILTER/backend/services/notification/internal/application"
	"google.golang.org/grpc"
)

type fakeIdentityClient struct {
	identityv1.IdentityServiceClient
	pages       map[int32]*identityv1.ListStaffUsersResponse
	permissions map[string]bool
	listErr     error
	checkErr    error
	pageCalls   int
	checkCalls  int
}

func (f *fakeIdentityClient) ListStaffUsers(_ context.Context, req *identityv1.ListStaffUsersRequest, _ ...grpc.CallOption) (*identityv1.ListStaffUsersResponse, error) {
	f.pageCalls++
	if f.listErr != nil {
		return nil, f.listErr
	}
	return f.pages[req.GetPage().GetPage()], nil
}

func (f *fakeIdentityClient) CheckPermission(_ context.Context, req *identityv1.CheckPermissionRequest, _ ...grpc.CallOption) (*identityv1.CheckPermissionResponse, error) {
	f.checkCalls++
	if f.checkErr != nil {
		return nil, f.checkErr
	}
	return &identityv1.CheckPermissionResponse{Allowed: f.permissions[req.GetStaffId()]}, nil
}

func TestStaffWithPermissionPaginatesAndReturnsOnlyActiveAuthorizedRecipients(t *testing.T) {
	client := &fakeIdentityClient{
		pages: map[int32]*identityv1.ListStaffUsersResponse{
			1: {
				Items: []*identityv1.StaffUser{
					{Id: "active-1", Email: "Orders@Example.test", Status: identityv1.StaffStatus_STAFF_STATUS_ACTIVE},
					{Id: "inactive", Email: "inactive@example.test", Status: identityv1.StaffStatus_STAFF_STATUS_DEACTIVATED},
				},
				Page: &commonv1.PageResponse{Page: 1, TotalPages: 2},
			},
			2: {
				Items: []*identityv1.StaffUser{
					{Id: "active-2", Email: "owner@example.test", Status: identityv1.StaffStatus_STAFF_STATUS_ACTIVE},
					{Id: "no-email", Status: identityv1.StaffStatus_STAFF_STATUS_ACTIVE},
				},
				Page: &commonv1.PageResponse{Page: 2, TotalPages: 2},
			},
		},
		permissions: map[string]bool{"active-1": true, "active-2": false},
	}
	directory := NewDirectory(client)

	recipients, err := directory.StaffWithPermission(context.Background(), "orders:read")
	if err != nil {
		t.Fatalf("StaffWithPermission : %v", err)
	}
	if len(recipients) != 1 || recipients[0].Email != "Orders@Example.test" || recipients[0].Locale != "fr" {
		t.Fatalf("destinataires inattendus : %#v", recipients)
	}
	if client.pageCalls != 2 || client.checkCalls != 2 {
		t.Fatalf("appels identity : pages=%d permissions=%d, attendus 2/2", client.pageCalls, client.checkCalls)
	}
}

func TestStaffWithPermissionReturnsDirectoryErrors(t *testing.T) {
	client := &fakeIdentityClient{listErr: errors.New("identity indisponible")}
	directory := NewDirectory(client)

	if _, err := directory.StaffWithPermission(context.Background(), "orders:read"); err == nil {
		t.Fatal("l'erreur identity doit demander une nouvelle tentative")
	}
	if _, err := NewDirectory(nil).StaffWithPermission(context.Background(), "orders:read"); err == nil {
		t.Fatal("un annuaire non configuré doit remonter une erreur")
	}
}

var _ notificationapp.Directory = (*Directory)(nil)
