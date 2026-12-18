package app

import (
	"context"
	"log/slog"
	"time"

	"screener/backend/internal/config"
	"screener/backend/internal/platform/binance"
	"screener/backend/internal/platform/binancews"
	"screener/backend/internal/platform/clickhouse"
	"screener/backend/internal/platform/http"
	"screener/backend/internal/platform/postgres"
	"screener/backend/internal/platform/redis"
	usecasemarket "screener/backend/internal/usecase/market"
	usecaserealtime "screener/backend/internal/usecase/realtime"
	usecasescanners "screener/backend/internal/usecase/scanners"
)

type Application struct {
	server     *http.Server
	postgres  *postgres.Client
	redis     *redis.Client
	clickhouse *clickhouse.Client
	ctx       context.Context
	cancel    context.CancelFunc
	ws        *binancews.Supervisor
}

func New(cfg config.Config, logger *slog.Logger) (*Application, error) {
	postgresClient, err := postgres.New(context.Background(), cfg.PostgresDSN)
	if err != nil {
		return nil, err
	}

	redisClient := redis.New(cfg.RedisAddr, cfg.RedisPassword)

	clickhouseClient, err := clickhouse.New(clickhouse.Config{
		Addr:     cfg.ClickHouseAddr,
		Database: cfg.ClickHouseDatabase,
		Username: cfg.ClickHouseUsername,
		Password: cfg.ClickHousePassword,
	})
	if err != nil {
		redisClient.Close()
		postgresClient.Close()
		return nil, err
	}

	binanceClient, err := binance.NewClient(cfg.BinanceBaseURL)
	if err != nil {
		redisClient.Close()
		clickhouseClient.Close()
		postgresClient.Close()
		return nil, err
	}

	symbolService := usecasemarket.NewSymbolService(binanceClient, 10*time.Minute)
	liveStore := usecaserealtime.NewLiveStore()
	scannerRegistry := usecasescanners.NewRegistry()
	runCtx, cancel := context.WithCancel(context.Background())
	wsSupervisor := binancews.NewSupervisor(cfg.BinanceWSBaseURL, liveStore, logger)

	dependencies := http.Dependencies{
		Postgres:      postgresClient,
		Redis:         redisClient,
		ClickHouse:    clickhouseClient,
		SymbolService: symbolService,
		Snapshots:     liveStore,
		Scanners:      scannerRegistry,
	}

	return &Application{
		server:     http.NewServer(cfg.HTTPAddr, logger, dependencies),
		postgres:  postgresClient,
		redis:     redisClient,
		clickhouse: clickhouseClient,
		ctx:       runCtx,
		cancel:    cancel,
		ws:        wsSupervisor,
	}, nil
}

func (a *Application) Start() error {
	go a.ws.Run(a.ctx)
	return a.server.Start()
}

func (a *Application) Shutdown(ctx context.Context) error {
	a.cancel()

	done := make(chan error, 1)
	go func() {
		if err := a.server.Shutdown(); err != nil {
			done <- err
			return
		}

		a.redis.Close()
		a.clickhouse.Close()
		a.postgres.Close()
		done <- nil
	}()

	select {
	case <-ctx.Done():
		return ctx.Err()
	case err := <-done:
		return err
	}
}
