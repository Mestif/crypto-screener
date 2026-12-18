package alerts

import (
	"time"

	"screener/backend/internal/usecase/filtering"
)

type Rule struct {
	ID          string
	Name        string
	Enabled     bool
	Conditions  []filtering.Condition
	Destinations []Destination
}

type Destination struct {
	Type   string
	Target string
}

type Trigger struct {
	RuleID    string    `json:"ruleId"`
	RuleName  string    `json:"ruleName"`
	Symbol    string    `json:"symbol"`
	TriggeredAt time.Time `json:"triggeredAt"`
}
