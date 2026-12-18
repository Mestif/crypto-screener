# CryptoWatcher

**English** | [Русский](README.ru.md)

A Binance USDT-M futures screener for macOS. Track price, volume, and volatility across hundreds of contracts in real time, view up to four charts at once, and receive alerts, including through Telegram. Runs locally using public Binance market data, with no exchange account or API keys required.

![Workspace with four BTCUSDT timeframes and a watchlist](docs/screenshots/grid.png)

![Symbol detail page with a chart, open interest, and asset information](docs/screenshots/detail.png)

## Features

- **Watchlist with 700+ contracts**, showing price, 24-hour change, NATR 5/14, and volume. Sort, favorite, filter by volume, and search by symbol.
- **Chart grid** with one, two, or four panels on different timeframes. Right-click a chart or watchlist row to open a large chart; press Escape to return.
- **Live candles.** Historical loading and streaming start together. Trades update the current candle before the official Binance candle arrives, and missing bars are recovered through REST.
- **Chart drawings:** lines, rays, a ruler, and price levels, with undo and redo. Drawings are saved locally.
- **Alerts** for price levels on any symbol, momentum rules, and BTC/ETH moves, with event history and Telegram delivery.
- **Symbol detail page** with a chart, an open interest strip, and Overview, Market, Contract, CoinGlass, and Links tabs. Market cap, supply, and asset network data come from CoinGecko.
- **Themes** and workspace export/import.

## Tech stack

Next.js 15, React 19, TypeScript, Zustand, TanStack Table, and [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/). A native macOS shell built with AppKit and WKWebView (`frontend/macos/`) runs an embedded Next.js server. An alternative Electron shell is also included.

### Data flow

- An initial ticker snapshot is followed by a shared WebSocket connection. SSE is a fallback when the connection drops, rather than a second parallel stream.
- `lib/realtime/stream-manager.ts` maintains one subscription per symbol/interval pair and releases it when the last consumer disconnects.
- `lib/server/binance-request.ts` deduplicates identical requests, limits concurrency, and backs off after 429 and 418 responses to respect exchange rate limits.
- Chart cursor state is distributed through a separate store without rerendering the entire workspace.

## Getting started

Requires macOS, Xcode Command Line Tools, and Node.js 24.

```bash
cd frontend
npm ci
cd ..
./script/build_and_run.sh --run
```

The script builds `frontend/dist/CryptoWatcher.app` with a local ad-hoc signature. The app is not notarized and is intended to run on your own Mac.

For browser mode on any operating system:

```bash
cd frontend
npm ci
npm run dev -- --port 3100
```

Open http://localhost:3100.

### Optional API keys

Only the features listed below require keys. During development, keys are read from `frontend/.env.local`; macOS builds use `frontend/app.env`. Both files are in `.gitignore`.

| Variable | Purpose |
|---|---|
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Telegram alert delivery (can also be configured in app settings) |
| `COINGECKO_DEMO_API_KEY` | Higher CoinGecko rate limits for asset information |
| `FINNHUB_API_KEY` | Stock and fund information |
| `COINGLASS_API_KEY` | CoinGlass tab: open interest, liquidations, and funding across exchanges |

## Checks

From the `frontend` directory:

```bash
npm test          # unit tests using node:test
npm run lint
npx tsc --noEmit
npm run build
```

`scripts/verify-ui.cjs` runs Playwright against a local server with mocked API and WebSocket responses. `scripts/verify-binance.cjs` is a manual check against live Binance data and is not part of the regular test suite.

## Experimental backend

`backend/` (Go), `infra/`, and `docker-compose.yml` contain a server prototype using PostgreSQL, ClickHouse, and Redis (see [`docs/roadmap.md`](docs/roadmap.md)). The desktop app does not use it.

## Limitations

Alerts work while the app is running. This is a local app, so notifications are not guaranteed when the Mac is asleep. Chart POC is an OHLCV-based approximation, not a true volume profile.

## License

The code is available under the [MIT license](LICENSE). Charts use TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache 2.0).
