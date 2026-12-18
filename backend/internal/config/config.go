package config

import (
	"errors"
	"os"
)

type Config struct {
	AppEnv             string
	HTTPAddr           string
	PostgresDSN        string
	RedisAddr          string
	RedisPassword      string
	ClickHouseAddr     string
	ClickHouseDatabase string
	ClickHouseUsername string
	ClickHousePassword string
	BinanceBaseURL     string
	BinanceWSBaseURL   string
}

func Load() (Config, error) {
	cfg := Config{
		AppEnv:             env("APP_ENV", "local"),
		HTTPAddr:           env("HTTP_ADDR", ":8080"),
		PostgresDSN:        os.Getenv("POSTGRES_DSN"),
		RedisAddr:          env("REDIS_ADDR", "localhost:6379"),
		RedisPassword:      os.Getenv("REDIS_PASSWORD"),
		ClickHouseAddr:     env("CLICKHOUSE_ADDR", "localhost:9000"),
		ClickHouseDatabase: env("CLICKHOUSE_DATABASE", "screener"),
		ClickHouseUsername: env("CLICKHOUSE_USERNAME", "screener"),
		ClickHousePassword: env("CLICKHOUSE_PASSWORD", "screener"),
		BinanceBaseURL:     env("BINANCE_BASE_URL", "https://fapi.binance.com"),
		BinanceWSBaseURL:   env("BINANCE_WS_BASE_URL", "wss://fstream.binance.com"),
	}

	if cfg.PostgresDSN == "" {
		return Config{}, errors.New("POSTGRES_DSN is required")
	}

	return cfg, nil
}

func env(key string, fallback string) string {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	return value
}
