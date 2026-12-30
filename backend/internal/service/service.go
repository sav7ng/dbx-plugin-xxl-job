package service

import (
	"context"

	"github.com/sav7ng/dbx-plugin-xxl-job/backend/internal/xxljob"
)

// Service provides high-level XXL-JOB domain and release-orchestration
// operations backed by an authenticated Client.
type Service struct {
	client *xxljob.Client
}

func New(client *xxljob.Client) *Service {
	return &Service{client: client}
}

func (s *Service) Client() *xxljob.Client {
	return s.client
}

func (s *Service) Connect(ctx context.Context) (xxljob.ConnectionStatus, *xxljob.APIError) {
	if err := s.client.Login(ctx); err != nil {
		return s.client.StatusSnapshot(), err
	}
	return s.client.StatusSnapshot(), nil
}

func (s *Service) Status() xxljob.ConnectionStatus {
	return s.client.StatusSnapshot()
}

func (s *Service) Relogin(ctx context.Context) (xxljob.ConnectionStatus, *xxljob.APIError) {
	if err := s.client.Login(ctx); err != nil {
		return s.client.StatusSnapshot(), err
	}
	return s.client.StatusSnapshot(), nil
}
