# Implementation Roadmap

## Phase 1: Infrastructure

- Monorepo structure
- Backend bootstrapping
- Frontend bootstrapping
- Docker Compose
- Health/readiness probes
- Authentication foundation

## Phase 2: Binance Market Data

- Exchange adapter boundary
- Binance Futures REST metadata sync: started with USDT perpetual symbol universe
- Binance WebSocket stream supervisor: started with `!ticker@arr`
- Price, trade, candle, order book ingestion
- Internal event bus

## Phase 3: Analytics

- Candle and trade persistence
- Indicator calculation workers: started with NATR function
- Redis live projections: started as in-memory projection, Redis adapter pending
- ClickHouse historical storage

## Phase 4: Screener

- Live table API and internal WebSocket: started
- Column configuration
- Filters, sorting, watchlists: backend filter engine and frontend sorting started
- User settings persistence

## Phase 5: Charts and Depth

- TradingView Lightweight Charts
- Order book panel
- Liquidity heatmap
- Market statistics

## Phase 6: Alerts

- Alert rules: evaluation core started
- Telegram, browser, desktop, webhook delivery
- Scanner-triggered alerts

## Phase 7: Optimization

- Load tests
- Backpressure tuning
- Memory profiling
- Documentation
