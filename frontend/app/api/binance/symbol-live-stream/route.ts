import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const symbol = sanitizeSymbol(request.nextUrl.searchParams.get("symbol") ?? "BTCUSDT").toLowerCase();
  return createBinanceEventStream(`wss://fstream.binance.com/market/stream?streams=${symbol}@depth20@100ms`);
}

function createBinanceEventStream(upstreamUrl: string): Response {
  const encoder = new TextEncoder();
  const sockets = new Set<WebSocket>();
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  const reconnectTimers = new Set<ReturnType<typeof setTimeout>>();
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      heartbeat = setInterval(() => {
        safeEnqueue(controller, encoder.encode(`: ping ${Date.now()}\n\n`));
      }, 15_000);

      const connect = (upstreamUrl: string) => {
        if (cancelled) {
          return;
        }
        const socket = new WebSocket(upstreamUrl);
        sockets.add(socket);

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
          sockets.delete(socket);
          if (!cancelled) {
            const timer = setTimeout(() => {
              reconnectTimers.delete(timer);
              connect(upstreamUrl);
            }, 1000);
            reconnectTimers.add(timer);
          }
        };
      };

      connect(upstreamUrl);
    },
    cancel() {
      cancelled = true;
      if (heartbeat) {
        clearInterval(heartbeat);
      }
      reconnectTimers.forEach((timer) => clearTimeout(timer));
      reconnectTimers.clear();
      sockets.forEach((socket) => socket.close());
      sockets.clear();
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
    // Browser already closed the SSE request.
  }
}

function sanitizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Z0-9]/g, "").slice(0, 30) || "BTCUSDT";
}
