import { NextRequest, NextResponse } from "next/server";
import { API_URL, gateway } from "@/lib/api";
import { clearSession, getAccess, getRefresh, setSession, type StaffTokens } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const expectedOrigin = process.env.BACKOFFICE_ORIGIN ?? req.nextUrl.origin;
  if ((origin && origin !== expectedOrigin) || req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Requête refusée." }, { status: 403 });
  }

  let token = await getAccess();
  let result = token
    ? await gateway<{ ticket: string }>("/admin/notifications/ticket", { method: "POST", token })
    : null;

  if (!result || (!result.ok && result.status === 401)) {
    const refresh = await getRefresh();
    const refreshed = refresh
      ? await gateway<StaffTokens>("/admin/auth/refresh", { method: "POST", body: { refreshToken: refresh } })
      : null;
    if (!refreshed?.ok) {
      await clearSession();
      return NextResponse.json({ error: "Session expirée." }, { status: 401 });
    }
    await setSession(refreshed.data);
    token = refreshed.data.accessToken;
    result = await gateway<{ ticket: string }>("/admin/notifications/ticket", { method: "POST", token });
  }

  if (!result?.ok) {
    const status = result?.status ?? 503;
    return NextResponse.json({ error: result?.message ?? "Alertes temps réel indisponibles." }, { status });
  }

  const gatewayURL = process.env.ALERTS_PUBLIC_GATEWAY_URL ??
    process.env.NEXT_PUBLIC_GATEWAY_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    API_URL;
  let socketURL: URL;
  try {
    socketURL = new URL("/v1/admin/notifications/ws", gatewayURL);
    if (socketURL.protocol !== "http:" && socketURL.protocol !== "https:") {
      throw new Error("Protocol non pris en charge");
    }
    if (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(socketURL.hostname) &&
      !["localhost", "127.0.0.1"].includes(req.nextUrl.hostname)) {
      socketURL.hostname = req.nextUrl.hostname;
    }
    socketURL.protocol = socketURL.protocol === "https:" ? "wss:" : "ws:";
  } catch {
    return NextResponse.json({ error: "Adresse du gateway invalide." }, { status: 500 });
  }
  return NextResponse.json(
    { ticket: result.data.ticket, socketUrl: socketURL.toString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
