package realtime

import "context"

type EventSink interface {
	Publish(ctx context.Context, event MarketEvent) error
}

type SnapshotReader interface {
	ListSnapshots(ctx context.Context) ([]MarketSnapshot, error)
}

type SnapshotStore interface {
	EventSink
	SnapshotReader
}
