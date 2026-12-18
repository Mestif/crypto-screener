CREATE DATABASE IF NOT EXISTS screener;

CREATE TABLE IF NOT EXISTS screener.candles
(
    exchange LowCardinality(String),
    symbol LowCardinality(String),
    interval LowCardinality(String),
    open_time DateTime64(3, 'UTC'),
    close_time DateTime64(3, 'UTC'),
    open Decimal(38, 18),
    high Decimal(38, 18),
    low Decimal(38, 18),
    close Decimal(38, 18),
    volume Decimal(38, 18),
    quote_volume Decimal(38, 18),
    trade_count UInt64
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(open_time)
ORDER BY (exchange, symbol, interval, open_time);

CREATE TABLE IF NOT EXISTS screener.trades
(
    exchange LowCardinality(String),
    symbol LowCardinality(String),
    trade_id UInt64,
    event_time DateTime64(3, 'UTC'),
    price Decimal(38, 18),
    quantity Decimal(38, 18),
    side LowCardinality(String)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(event_time)
ORDER BY (exchange, symbol, event_time, trade_id);

CREATE TABLE IF NOT EXISTS screener.liquidations
(
    exchange LowCardinality(String),
    symbol LowCardinality(String),
    event_time DateTime64(3, 'UTC'),
    side LowCardinality(String),
    price Decimal(38, 18),
    quantity Decimal(38, 18)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(event_time)
ORDER BY (exchange, symbol, event_time);
