package binancews

import (
	"context"
	"encoding/json"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"screener/backend/internal/domain/realtime"
)

type Supervisor struct {
	url    string
	sink   realtime.EventSink
	logger *slog.Logger
}

func NewSupervisor(baseURL string, sink realtime.EventSink, logger *slog.Logger) *Supervisor {
	return &Supervisor{
		url:    strings.TrimRight(baseURL, "/") + "/market/ws/!ticker@arr",
		sink:   sink,
		logger: logger,
	}
}

func (s *Supervisor) Run(ctx context.Context) {
	backoff := time.Second

	for ctx.Err() == nil {
		if err := s.runOnce(ctx); err != nil {
			s.logger.Warn("binance websocket disconnected", "error", err)
		}

		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
			if backoff < 30*time.Second {
				backoff *= 2
			}
		}
	}
}

func (s *Supervisor) runOnce(ctx context.Context) error {
	conn, _, err := websocket.DefaultDialer.DialContext(ctx, s.url, nil)
	if err != nil {
		return err
	}
	defer conn.Close()

	s.logger.Info("binance websocket connected", "url", s.url)

	for ctx.Err() == nil {
		_, message, err := conn.ReadMessage()
		if err != nil {
			return err
		}

		var tickers []tickerPayload
		if err := json.Unmarshal(message, &tickers); err != nil {
			s.logger.Warn("decode binance ticker payload", "error", err)
			continue
		}

		for _, ticker := range tickers {
			if !strings.HasSuffix(ticker.Symbol, "USDT") {
				continue
			}

			event, ok := ticker.toEvent()
			if !ok {
				continue
			}

			if err := s.sink.Publish(ctx, event); err != nil {
				s.logger.Warn("publish market event", "symbol", ticker.Symbol, "error", err)
			}
		}
	}

	return ctx.Err()
}

type tickerPayload struct {
	EventTime     int64  `json:"E"`
	Symbol        string `json:"s"`
	LastPrice     string `json:"c"`
	PriceChangePc string `json:"P"`
	QuoteVolume   string `json:"q"`
}

func (p tickerPayload) toEvent() (realtime.MarketEvent, bool) {
	price, err := strconv.ParseFloat(p.LastPrice, 64)
	if err != nil {
		return realtime.MarketEvent{}, false
	}

	change24h, err := strconv.ParseFloat(p.PriceChangePc, 64)
	if err != nil {
		return realtime.MarketEvent{}, false
	}

	quoteVolume, err := strconv.ParseFloat(p.QuoteVolume, 64)
	if err != nil {
		return realtime.MarketEvent{}, false
	}

	return realtime.MarketEvent{
		Type:      realtime.EventTicker,
		Exchange:  "binance_futures",
		Symbol:    p.Symbol,
		EventTime: time.UnixMilli(p.EventTime).UTC(),
		Price:     price,
		Change24h: change24h,
		Volume24h: quoteVolume,
	}, true
}
