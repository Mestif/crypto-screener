import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const symbol = sanitizeSymbol(request.nextUrl.searchParams.get("symbol") ?? "BTCUSDT");
  return createBinanceEventStream(`wss://fstream.binance.com/market/ws/${symbol.toLowerCase()}@aggTrade`);
}

function createBinanceEventStream(upstreamUrl: string): Response {
  const encoder = new TextEncoder();
  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      heartbeat = setInterval(() => {
        safeEnqueue(controller, encoder.encode(`: ping ${Date.now()}\n\n`));
      }, 15_000);

      const connect = () => {
        if (cancelled) {
          return;
        }
        socket = new WebSocket(upstreamUrl);

        socket.onmessage = (event) => {
          const payload = typeof event.data === "string" ? event.data : "";
          if (payload) {
            safeEnqueue(controller, encoder.encode(`data: ${payload}\n\n`));
          }
        };

        socket.onerror = () => {
          socket?.close();
        };

        socket.onclose = () => {
          socket = null;
          if (!cancelled) {
            reconnectTimer = setTimeout(connect, 1000);
          }
        };
      };

      connect();
    },
    cancel() {
      cancelled = true;
      if (heartbeat) {
        clearInterval(heartbeat);
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    }
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no"
    }
  });
}

function safeEnqueue(controller: ReadableStreamDefaultController<Uint8Array>, chunk: Uint8Array) {
  try {
    controller.enqueue(chunk);
  } catch {
    // The browser already closed the SSE request.
  }
}

function sanitizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Z0-9]/g, "").slice(0, 30) || "BTCUSDT";
}
