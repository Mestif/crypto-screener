package scanners

import (
	scannerdomain "screener/backend/internal/domain/scanners"
	"screener/backend/internal/domain/realtime"
	"screener/backend/internal/usecase/filtering"
)

type Registry struct {
	scanners []scannerdomain.Scanner
}

func NewRegistry() *Registry {
	return &Registry{
		scanners: []scannerdomain.Scanner{
			scanner("volume_explosion", "Volume Explosion", "Relative volume expansion with high quote volume", []filtering.Condition{
				{Field: "relativeVolume", Operator: filtering.OperatorGTE, Value: 2},
				{Field: "volume", Operator: filtering.OperatorGTE, Value: 10000000},
			}),
			scanner("oi_explosion", "OI Explosion", "Open interest expansion", []filtering.Condition{
				{Field: "openInterestChange", Operator: filtering.OperatorGTE, Value: 5},
			}),
			scanner("funding_extremes", "Funding Extremes", "Negative funding dislocation", []filtering.Condition{
				{Field: "funding", Operator: filtering.OperatorLTE, Value: -0.01},
			}),
			scanner("momentum", "Momentum", "Positive change and momentum score", []filtering.Condition{
				{Field: "change24h", Operator: filtering.OperatorGTE, Value: 3},
				{Field: "momentumScore", Operator: filtering.OperatorGTE, Value: 60},
			}),
			scanner("high_natr", "High NATR", "High normalized range expansion", []filtering.Condition{
				{Field: "natr", Operator: filtering.OperatorGTE, Value: 1.5},
			}),
			scanner("scalp_score", "Scalp Score", "Composite score threshold", []filtering.Condition{
				{Field: "scalpScore", Operator: filtering.OperatorGTE, Value: 70},
			}),
		},
	}
}

func (r *Registry) List() []scannerdomain.Scanner {
	result := make([]scannerdomain.Scanner, len(r.scanners))
	copy(result, r.scanners)
	return result
}

func (r *Registry) Run(id string, snapshots []realtime.MarketSnapshot) ([]realtime.MarketSnapshot, bool, error) {
	for _, scanner := range r.scanners {
		if scanner.ID != id {
			continue
		}

		matches, err := filtering.Apply(snapshots, scanner.Conditions)
		return matches, true, err
	}

	return nil, false, nil
}

func scanner(id string, name string, description string, conditions []filtering.Condition) scannerdomain.Scanner {
	return scannerdomain.Scanner{
		ID:          id,
		Name:        name,
		Description: description,
		Conditions:  conditions,
	}
}
