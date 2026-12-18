package alerts

import (
	"time"

	alertdomain "screener/backend/internal/domain/alerts"
	"screener/backend/internal/domain/realtime"
	"screener/backend/internal/usecase/filtering"
)

type Evaluator struct{}

func NewEvaluator() *Evaluator {
	return &Evaluator{}
}

func (e *Evaluator) Evaluate(rule alertdomain.Rule, snapshots []realtime.MarketSnapshot) ([]alertdomain.Trigger, error) {
	if !rule.Enabled {
		return nil, nil
	}

	matches, err := filtering.Apply(snapshots, rule.Conditions)
	if err != nil {
		return nil, err
	}

	triggers := make([]alertdomain.Trigger, 0, len(matches))
	for _, snapshot := range matches {
		triggers = append(triggers, alertdomain.Trigger{
			RuleID:      rule.ID,
			RuleName:    rule.Name,
			Symbol:      snapshot.Symbol,
			TriggeredAt: time.Now().UTC(),
		})
	}

	return triggers, nil
}
