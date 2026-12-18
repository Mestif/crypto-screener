package http

import (
	"context"
	"log/slog"
	"time"

	fiberwebsocket "github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"

	"screener/backend/internal/domain/market"
	"screener/backend/internal/domain/realtime"
	"screener/backend/internal/domain/scanners"
	"screener/backend/internal/usecase/filtering"
)

type HealthChecker interface {
	Ping(ctx context.Context) error
}

type SymbolService interface {
	ListSymbols(ctx context.Context) ([]market.Symbol, error)
}

type SnapshotReader interface {
	ListSnapshots(ctx context.Context) ([]realtime.MarketSnapshot, error)
}

type ScannerRegistry interface {
	List() []scanners.Scanner
	Run(id string, snapshots []realtime.MarketSnapshot) ([]realtime.MarketSnapshot, bool, error)
}

type Dependencies struct {
	Postgres      HealthChecker
	Redis         HealthChecker
	ClickHouse    HealthChecker
	SymbolService SymbolService
	Snapshots     SnapshotReader
	Scanners      ScannerRegistry
}

type Server struct {
	addr string
	app  *fiber.App
}

func NewServer(addr string, logger *slog.Logger, dependencies Dependencies) *Server {
	fiberApp := fiber.New(fiber.Config{
		AppName:               "crypto-screener-api",
		DisableStartupMessage: true,
	})

	fiberApp.Get("/healthz", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok"})
	})

	fiberApp.Get("/readyz", readinessHandler(dependencies))

	api := fiberApp.Group("/api/v1")
	api.Get("/markets/symbols", symbolsHandler(dependencies.SymbolService))
	api.Get("/markets/snapshots", snapshotsHandler(dependencies.Snapshots))
	api.Post("/markets/filter", filterSnapshotsHandler(dependencies.Snapshots))
	api.Get("/scanners", scannersHandler(dependencies.Scanners))
	api.Get("/scanners/:id/results", scannerResultsHandler(dependencies.Scanners, dependencies.Snapshots))

	fiberApp.Use("/ws", func(c *fiber.Ctx) error {
		if fiberwebsocket.IsWebSocketUpgrade(c) {
			return c.Next()
		}
		return fiber.ErrUpgradeRequired
	})
	fiberApp.Get("/ws/v1/markets", fiberwebsocket.New(marketStreamHandler(dependencies.Snapshots)))

	fiberApp.Use(func(c *fiber.Ctx) error {
		logger.Info("request", "method", c.Method(), "path", c.Path())
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "not found"})
	})

	return &Server{addr: addr, app: fiberApp}
}

func scannersHandler(registry ScannerRegistry) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if registry == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "scanner registry unavailable"})
		}

		scanners := registry.List()
		return c.JSON(fiber.Map{
			"count":    len(scanners),
			"scanners": scanners,
		})
	}
}

func scannerResultsHandler(registry ScannerRegistry, reader SnapshotReader) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if registry == nil || reader == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "scanner unavailable"})
		}

		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		snapshots, err := reader.ListSnapshots(ctx)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load snapshots"})
		}

		matches, found, err := registry.Run(c.Params("id"), snapshots)
		if err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
		}
		if !found {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "scanner not found"})
		}

		return c.JSON(fiber.Map{
			"count":     len(matches),
			"snapshots": matches,
		})
	}
}

func filterSnapshotsHandler(reader SnapshotReader) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if reader == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "snapshot reader unavailable"})
		}

		var request struct {
			Conditions []filtering.Condition `json:"conditions"`
		}
		if err := c.BodyParser(&request); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid filter request"})
		}

		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		snapshots, err := reader.ListSnapshots(ctx)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load snapshots"})
		}

		filtered, err := filtering.Apply(snapshots, request.Conditions)
		if err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
		}

		return c.JSON(fiber.Map{
			"count":     len(filtered),
			"snapshots": filtered,
		})
	}
}

func snapshotsHandler(reader SnapshotReader) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if reader == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "snapshot reader unavailable"})
		}

		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		snapshots, err := reader.ListSnapshots(ctx)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load snapshots"})
		}

		return c.JSON(fiber.Map{
			"count":     len(snapshots),
			"snapshots": snapshots,
		})
	}
}

func marketStreamHandler(reader SnapshotReader) func(*fiberwebsocket.Conn) {
	return func(conn *fiberwebsocket.Conn) {
		defer conn.Close()

		if reader == nil {
			_ = conn.WriteJSON(fiber.Map{"type": "error", "error": "snapshot reader unavailable"})
			return
		}

		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()

		for range ticker.C {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			snapshots, err := reader.ListSnapshots(ctx)
			cancel()
			if err != nil {
				_ = conn.WriteJSON(fiber.Map{"type": "error", "error": "failed to load snapshots"})
				continue
			}

			if err := conn.WriteJSON(fiber.Map{
				"type":      "snapshot_batch",
				"count":     len(snapshots),
				"snapshots": snapshots,
			}); err != nil {
				return
			}
		}
	}
}

func (s *Server) Start() error {
	return s.app.Listen(s.addr)
}

func (s *Server) Shutdown() error {
	return s.app.Shutdown()
}

func readinessHandler(dependencies Dependencies) fiber.Handler {
	return func(c *fiber.Ctx) error {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		checks := map[string]HealthChecker{
			"postgres":   dependencies.Postgres,
			"redis":      dependencies.Redis,
			"clickhouse": dependencies.ClickHouse,
		}

		failures := make(map[string]string)
		for name, checker := range checks {
			if err := checker.Ping(ctx); err != nil {
				failures[name] = err.Error()
			}
		}

		if len(failures) > 0 {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
				"status":   "not_ready",
				"failures": failures,
			})
		}

		return c.JSON(fiber.Map{"status": "ready"})
	}
}

func symbolsHandler(service SymbolService) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if service == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "symbol service unavailable"})
		}

		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		symbols, err := service.ListSymbols(ctx)
		if err != nil {
			return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{
				"error": "failed to load symbols",
			})
		}

		return c.JSON(fiber.Map{
			"exchange": "binance_futures",
			"count":    len(symbols),
			"symbols":  symbols,
		})
	}
}
