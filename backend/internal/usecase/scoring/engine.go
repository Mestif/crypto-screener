package scoring

import domain "screener/backend/internal/domain/realtime"

type Engine struct {
	rules []Rule
}

type Rule struct {
	Name   string
	Points int
	Match  func(domain.MarketSnapshot) bool
}

func NewDefaultEngine() *Engine {
	return &Engine{
		rules: []Rule{
			{Name: "volume_spike", Points: 10, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.VolumeSpike }},
			{Name: "oi_increase", Points: 15, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.OpenInterestChg > 0 }},
			{Name: "negative_funding", Points: 8, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.Funding < 0 }},
			{Name: "above_ema200", Points: 12, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.EMA200 > 0 && snapshot.Price > snapshot.EMA200 }},
			{Name: "strong_trend", Points: 20, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.TrendScore >= 70 }},
			{Name: "positive_delta", Points: 18, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.Delta > 0 }},
			{Name: "high_natr", Points: 8, Match: func(snapshot domain.MarketSnapshot) bool { return snapshot.NATR >= 1.5 }},
		},
	}
}

func (e *Engine) Score(snapshot domain.MarketSnapshot) int {
	score := 0
	for _, rule := range e.rules {
		if rule.Match(snapshot) {
			score += rule.Points
		}
	}

	if score > 100 {
		return 100
	}

	return score
}
