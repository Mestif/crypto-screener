package realtime

import "time"

type EventType string

const (
	EventTicker EventType = "ticker"
	EventTrade  EventType = "trade"
	EventCandle EventType = "candle"
)

type MarketEvent struct {
	Type      EventType `json:"type"`
	Exchange  string    `json:"exchange"`
	Symbol    string    `json:"symbol"`
	EventTime time.Time `json:"eventTime"`
	Price     float64   `json:"price,omitempty"`
	Quantity  float64   `json:"quantity,omitempty"`
	Volume24h float64   `json:"volume24h,omitempty"`
	Change24h float64   `json:"change24h,omitempty"`
}

type MarketSnapshot struct {
	Exchange         string    `json:"exchange"`
	Symbol           string    `json:"symbol"`
	Price            float64   `json:"price"`
	Change24h        float64   `json:"change24h"`
	Volume24h        float64   `json:"volume24h"`
	RelativeVolume   float64   `json:"relativeVolume"`
	VolumeSpike      bool      `json:"volumeSpike"`
	NATR             float64   `json:"natr"`
	Spread           float64   `json:"spread"`
	Funding          float64   `json:"funding"`
	OpenInterest     float64   `json:"openInterest"`
	OpenInterestChg  float64   `json:"openInterestChange"`
	LiquidationVolume float64  `json:"liquidationVolume"`
	LongLiquidations float64   `json:"longLiquidations"`
	ShortLiquidations float64  `json:"shortLiquidations"`
	Delta            float64   `json:"delta"`
	CVD              float64   `json:"cvd"`
	VWAPDistance     float64   `json:"vwapDistance"`
	EMA20            float64   `json:"ema20"`
	EMA50            float64   `json:"ema50"`
	EMA200           float64   `json:"ema200"`
	RSI              float64   `json:"rsi"`
	MACD             float64   `json:"macd"`
	ADX              float64   `json:"adx"`
	BollingerWidth   float64   `json:"bollingerWidth"`
	Volatility       float64   `json:"volatility"`
	TrendScore       int       `json:"trendScore"`
	MomentumScore    int       `json:"momentumScore"`
	ScalpScore       int       `json:"scalpScore"`
	CustomScore      int       `json:"customScore"`
	UpdatedAt        time.Time `json:"updatedAt"`
}
