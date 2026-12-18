import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type TelegramPayload = {
  botToken?: string;
  chatId?: string;
  parseMode?: "HTML" | "MarkdownV2";
  text?: string;
};

const corsHeaders = {
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store"
};

export async function OPTIONS() {
  return new Response(null, { headers: corsHeaders });
}

export async function POST(request: NextRequest) {
  const payload = (await request.json().catch(() => null)) as TelegramPayload | null;
  const botToken = sanitizeToken(payload?.botToken?.trim() ? payload.botToken : (process.env.TELEGRAM_BOT_TOKEN ?? ""));
  const chatId = sanitizeChatId(payload?.chatId ?? process.env.TELEGRAM_CHAT_ID ?? "");
  const parseMode = payload?.parseMode === "HTML" || payload?.parseMode === "MarkdownV2" ? payload.parseMode : undefined;
  const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, 3500) : "";

  if (!botToken || !chatId || !text) {
    return NextResponse.json({ error: "botToken, chatId and text are required" }, { headers: corsHeaders, status: 400 });
  }

  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    body: JSON.stringify({
      chat_id: chatId,
      disable_web_page_preview: true,
      parse_mode: parseMode,
      text
    }),
    headers: {
      "Content-Type": "application/json"
    },
    method: "POST",
    signal: AbortSignal.timeout(8000)
  }).catch((error: unknown) => {
    return {
      ok: false,
      status: 0,
      text: async () => (error instanceof Error ? error.message : "telegram request failed")
    } as Response;
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    return NextResponse.json({ error: `Telegram failed: ${response.status}`, body: body.slice(0, 500) }, { headers: corsHeaders, status: 502 });
  }

  return NextResponse.json({ ok: true }, { headers: corsHeaders });
}

function sanitizeToken(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9:_-]/g, "");
}

function sanitizeChatId(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9_@.-]/g, "");
}
