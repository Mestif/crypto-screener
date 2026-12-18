package analytics

import domain "screener/backend/internal/domain/analytics"

func NATR(candles []domain.Candle, period int) float64 {
	if period <= 0 || len(candles) < period+1 {
		return 0
	}

	start := len(candles) - period
	trueRangeSum := 0.0
	for i := start; i < len(candles); i++ {
		current := candles[i]
		previousClose := candles[i-1].Close
		trueRangeSum += trueRange(current.High, current.Low, previousClose)
	}

	latestClose := candles[len(candles)-1].Close
	if latestClose == 0 {
		return 0
	}

	averageTrueRange := trueRangeSum / float64(period)
	return (averageTrueRange / latestClose) * 100
}

func trueRange(high float64, low float64, previousClose float64) float64 {
	highLow := high - low
	highClose := abs(high - previousClose)
	lowClose := abs(low - previousClose)

	return max(highLow, max(highClose, lowClose))
}

func abs(value float64) float64 {
	if value < 0 {
		return -value
	}
	return value
}
