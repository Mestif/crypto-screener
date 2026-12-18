package market

import "context"

type SymbolSource interface {
	FetchSymbols(ctx context.Context) ([]Symbol, error)
}
