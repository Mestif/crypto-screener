package filtering

import (
	"fmt"

	"screener/backend/internal/domain/realtime"
)

type Operator string

const (
	OperatorGT      Operator = "gt"
	OperatorGTE     Operator = "gte"
	OperatorLT      Operator = "lt"
	OperatorLTE     Operator = "lte"
	OperatorEQ      Operator = "eq"
	OperatorBetween Operator = "between"
)

type Condition struct {
	Field    string   `json:"field"`
	Operator Operator `json:"operator"`
	Value    float64  `json:"value"`
	Min      float64  `json:"min"`
	Max      float64  `json:"max"`
}

func Apply(snapshots []realtime.MarketSnapshot, conditions []Condition) ([]realtime.MarketSnapshot, error) {
	filtered := make([]realtime.MarketSnapshot, 0, len(snapshots))

	for _, snapshot := range snapshots {
		matched, err := matchesAll(snapshot, conditions)
		if err != nil {
			return nil, err
		}
		if matched {
			filtered = append(filtered, snapshot)
		}
	}

	return filtered, nil
}

func matchesAll(snapshot realtime.MarketSnapshot, conditions []Condition) (bool, error) {
	for _, condition := range conditions {
		value, err := fieldValue(snapshot, condition.Field)
		if err != nil {
			return false, err
		}
		if !matches(value, condition) {
			return false, nil
		}
	}

	return true, nil
}

func matches(value float64, condition Condition) bool {
	switch condition.Operator {
	case OperatorGT:
		return value > condition.Value
	case OperatorGTE:
		return value >= condition.Value
	case OperatorLT:
		return value < condition.Value
	case OperatorLTE:
		return value <= condition.Value
	case OperatorEQ:
		return value == condition.Value
	case OperatorBetween:
		return value >= condition.Min && value <= condition.Max
	default:
		return false
	}
}

func fieldValue(snapshot realtime.MarketSnapshot, field string) (float64, error) {
	switch field {
	case "price":
		return snapshot.Price, nil
	case "change24h":
		return snapshot.Change24h, nil
	case "volume":
		return snapshot.Volume24h, nil
	case "relativeVolume":
		return snapshot.RelativeVolume, nil
	case "natr":
		return snapshot.NATR, nil
	case "spread":
		return snapshot.Spread, nil
	case "funding":
		return snapshot.Funding, nil
	case "openInterest":
		return snapshot.OpenInterest, nil
	case "openInterestChange":
		return snapshot.OpenInterestChg, nil
	case "liquidationVolume":
		return snapshot.LiquidationVolume, nil
	case "longLiquidations":
		return snapshot.LongLiquidations, nil
	case "shortLiquidations":
		return snapshot.ShortLiquidations, nil
	case "delta":
		return snapshot.Delta, nil
	case "cvd":
		return snapshot.CVD, nil
	case "vwapDistance":
		return snapshot.VWAPDistance, nil
	case "rsi":
		return snapshot.RSI, nil
	case "macd":
		return snapshot.MACD, nil
	case "adx":
		return snapshot.ADX, nil
	case "trendScore":
		return float64(snapshot.TrendScore), nil
	case "momentumScore":
		return float64(snapshot.MomentumScore), nil
	case "scalpScore":
		return float64(snapshot.ScalpScore), nil
	case "customScore":
		return float64(snapshot.CustomScore), nil
	default:
		return 0, fmt.Errorf("unsupported filter field: %s", field)
	}
}
