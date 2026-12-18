package market

type Exchange string

const (
	ExchangeBinanceFutures Exchange = "binance_futures"
)

type Symbol struct {
	Exchange          Exchange `json:"exchange"`
	Name              string   `json:"name"`
	Pair              string   `json:"pair"`
	ContractType      string   `json:"contractType"`
	Status            string   `json:"status"`
	Base              string   `json:"base"`
	Quote             string   `json:"quote"`
	MarginAsset       string   `json:"marginAsset"`
	PricePrecision    int      `json:"pricePrecision"`
	QuantityPrecision int      `json:"quantityPrecision"`
	Active            bool     `json:"active"`
}
