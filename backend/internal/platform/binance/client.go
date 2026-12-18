package binance

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"screener/backend/internal/domain/market"
)

type Client struct {
	baseURL    string
	httpClient *http.Client
}

func NewClient(baseURL string) (*Client, error) {
	parsedURL, err := url.Parse(baseURL)
	if err != nil {
		return nil, err
	}

	if parsedURL.Scheme == "" || parsedURL.Host == "" {
		return nil, fmt.Errorf("invalid binance base url: %s", baseURL)
	}

	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}, nil
}

func (c *Client) FetchSymbols(ctx context.Context) ([]market.Symbol, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/fapi/v1/exchangeInfo", nil)
	if err != nil {
		return nil, err
	}

	response, err := c.httpClient.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()

	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("binance exchangeInfo failed: status=%d", response.StatusCode)
	}

	var payload exchangeInfoResponse
	if err := json.NewDecoder(response.Body).Decode(&payload); err != nil {
		return nil, err
	}

	symbols := make([]market.Symbol, 0, len(payload.Symbols))
	for _, symbol := range payload.Symbols {
		if symbol.QuoteAsset != "USDT" || symbol.MarginAsset != "USDT" || symbol.ContractType != "PERPETUAL" {
			continue
		}

		symbols = append(symbols, market.Symbol{
			Exchange:          market.ExchangeBinanceFutures,
			Name:              symbol.Symbol,
			Pair:              symbol.Pair,
			ContractType:      symbol.ContractType,
			Status:            symbol.Status,
			Base:              symbol.BaseAsset,
			Quote:             symbol.QuoteAsset,
			MarginAsset:       symbol.MarginAsset,
			PricePrecision:    symbol.PricePrecision,
			QuantityPrecision: symbol.QuantityPrecision,
			Active:            symbol.Status == "TRADING",
		})
	}

	return symbols, nil
}

type exchangeInfoResponse struct {
	Symbols []exchangeInfoSymbol `json:"symbols"`
}

type exchangeInfoSymbol struct {
	Symbol            string `json:"symbol"`
	Pair              string `json:"pair"`
	ContractType      string `json:"contractType"`
	Status            string `json:"status"`
	BaseAsset         string `json:"baseAsset"`
	QuoteAsset        string `json:"quoteAsset"`
	MarginAsset       string `json:"marginAsset"`
	PricePrecision    int    `json:"pricePrecision"`
	QuantityPrecision int    `json:"quantityPrecision"`
}
