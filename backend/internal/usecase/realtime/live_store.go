package realtime

import (
	"context"
	"sort"
	"sync"
	"time"

	domain "screener/backend/internal/domain/realtime"
	"screener/backend/internal/usecase/scoring"
)

type LiveStore struct {
	mu       sync.RWMutex
	snapshots map[string]domain.MarketSnapshot
	scoring  *scoring.Engine
}

func NewLiveStore() *LiveStore {
	return &LiveStore{
		snapshots: make(map[string]domain.MarketSnapshot),
		scoring:  scoring.NewDefaultEngine(),
	}
}

func (s *LiveStore) Publish(_ context.Context, event domain.MarketEvent) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	snapshot := s.snapshots[event.Symbol]
	snapshot.Exchange = event.Exchange
	snapshot.Symbol = event.Symbol
	snapshot.UpdatedAt = time.Now().UTC()

	if event.Price > 0 {
		snapshot.Price = event.Price
	}
	if event.Volume24h > 0 {
		snapshot.Volume24h = event.Volume24h
	}
	if event.Change24h != 0 {
		snapshot.Change24h = event.Change24h
	}
	snapshot.ScalpScore = s.scoring.Score(snapshot)

	s.snapshots[event.Symbol] = snapshot
	return nil
}

func (s *LiveStore) ListSnapshots(_ context.Context) ([]domain.MarketSnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	snapshots := make([]domain.MarketSnapshot, 0, len(s.snapshots))
	for _, snapshot := range s.snapshots {
		snapshots = append(snapshots, snapshot)
	}

	sort.Slice(snapshots, func(i int, j int) bool {
		return snapshots[i].Symbol < snapshots[j].Symbol
	})

	return snapshots, nil
}
