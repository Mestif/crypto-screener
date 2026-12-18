package clickhouse

import (
	"context"

	clickhousev2 "github.com/ClickHouse/clickhouse-go/v2"
)

type Config struct {
	Addr     string
	Database string
	Username string
	Password string
}

type Client struct {
	conn clickhousev2.Conn
}

func New(cfg Config) (*Client, error) {
	conn, err := clickhousev2.Open(&clickhousev2.Options{
		Addr: []string{cfg.Addr},
		Auth: clickhousev2.Auth{
			Database: cfg.Database,
			Username: cfg.Username,
			Password: cfg.Password,
		},
	})
	if err != nil {
		return nil, err
	}

	return &Client{conn: conn}, nil
}

func (c *Client) Ping(ctx context.Context) error {
	return c.conn.Ping(ctx)
}

func (c *Client) Close() {
	_ = c.conn.Close()
}
