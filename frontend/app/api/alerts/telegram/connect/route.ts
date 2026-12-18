import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type TelegramConnectPayload = {
  botToken?: string;
};

type TelegramGetMeResponse = {
  ok?: boolean;
  result?: {
    username?: string;
  };
};

type TelegramUpdatesResponse = {
  ok?: boolean;
  result?: Array<{
    message?: {
      chat?: TelegramChat;
    };
  }>;
};

type TelegramChat = {
  id?: number | string;
  title?: string;
  type?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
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
  const payload = (await request.json().catch(() => null)) as TelegramConnectPayload | null;
  const botToken = sanitizeToken(payload?.botToken?.trim() ? payload.botToken : (process.env.TELEGRAM_BOT_TOKEN ?? ""));

  if (!botToken) {
    return NextResponse.json({ error: "botToken is required" }, { headers: corsHeaders, status: 400 });
  }

  const meResponse = await fetchTelegram<TelegramGetMeResponse>(botToken, "getMe");
  if (!meResponse.ok || !meResponse.body.ok) {
    return NextResponse.json({ error: "Telegram getMe failed" }, { headers: corsHeaders, status: 502 });
  }

  const updatesResponse = await fetchTelegram<TelegramUpdatesResponse>(botToken, "getUpdates?limit=50&allowed_updates=%5B%22message%22%5D");
  const chat = updatesResponse.ok && updatesResponse.body.ok ? findLatestChat(updatesResponse.body) : null;

  return NextResponse.json(
    {
      botUsername: meResponse.body.result?.username ?? "",
      chatId: chat?.id ? String(chat.id) : "",
      chatTitle: chat?.title ?? "",
      chatType: chat?.type ?? ""
    },
    { headers: corsHeaders }
  );
}

async function fetchTelegram<T>(botToken: string, method: string): Promise<{ body: T; ok: boolean; status: number }> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000)
  }).catch((error: unknown) => {
    return {
      ok: false,
      status: 0,
      json: async () => ({ error: error instanceof Error ? error.message : "telegram request failed" })
    } as Response;
  });

  return {
    body: (await response.json().catch(() => ({}))) as T,
    ok: response.ok,
    status: response.status
  };
}

function findLatestChat(payload: TelegramUpdatesResponse): TelegramChat | null {
  const chats = (payload.result ?? [])
    .map((update) => update.message?.chat)
    .filter((chat): chat is TelegramChat => Boolean(chat?.id));
  const latestChats = [...chats].reverse();
  return latestChats.find((chat) => chat.type === "private") ?? latestChats[0] ?? null;
}

function sanitizeToken(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9:_-]/g, "");
}
