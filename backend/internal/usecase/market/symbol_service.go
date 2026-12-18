package market

import (
	"context"
	"sync"
	"time"

	domain "screener/backend/internal/domain/market"
)

type SymbolService struct {
	source domain.SymbolSource
	ttl    time.Duration

	mu        sync.RWMutex
	symbols   []domain.Symbol
	expiresAt time.Time
}

func NewSymbolService(source domain.SymbolSource, ttl time.Duration) *SymbolService {
	return &SymbolService{
		source: source,
		ttl:    ttl,
	}
}

func (s *SymbolService) ListSymbols(ctx context.Context) ([]domain.Symbol, error) {
	now := time.Now()

	s.mu.RLock()
	if now.Before(s.expiresAt) && s.symbols != nil {
		cached := cloneSymbols(s.symbols)
		s.mu.RUnlock()
		return cached, nil
	}
	s.mu.RUnlock()

	s.mu.Lock()
	defer s.mu.Unlock()

	if time.Now().Before(s.expiresAt) && s.symbols != nil {
		return cloneSymbols(s.symbols), nil
	}

	symbols, err := s.source.FetchSymbols(ctx)
	if err != nil {
		return nil, err
	}

	s.symbols = cloneSymbols(symbols)
	s.expiresAt = time.Now().Add(s.ttl)

	return cloneSymbols(s.symbols), nil
}

func cloneSymbols(symbols []domain.Symbol) []domain.Symbol {
	cloned := make([]domain.Symbol, len(symbols))
	copy(cloned, symbols)
	return cloned
}
