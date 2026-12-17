import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getAiStatus, setAiProvider, setOpenRouter } from "@/lib/config";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// AI features config: key/model presence + enabled flag.
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  return NextResponse.json(getAiStatus());
}

// Update the OpenRouter API key/model, the enabled toggle, and/or the provider
// (openrouter | local) with the local model server URL + model.
export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const enabled = typeof body.enabled === "boolean" ? body.enabled : undefined;
  const provider = body.provider === "local" || body.provider === "openrouter" ? body.provider : undefined;
  const localBaseUrl = typeof body.localBaseUrl === "string" ? body.localBaseUrl.trim() : "";
  const localModel = typeof body.localModel === "string" ? body.localModel.trim() : "";
  if (localBaseUrl && !/^https?:\/\/[^\s]+$/i.test(localBaseUrl)) {
    return NextResponse.json({ error: "The local model server must be an http(s) URL" }, { status: 400 });
  }

  if (provider || localBaseUrl || localModel) {
    setAiProvider({ provider, localBaseUrl: localBaseUrl || undefined, localModel: localModel || undefined });
    logAction("AI_CONFIG", { provider, localBaseUrl: localBaseUrl || undefined, localModel: localModel || undefined });
  }
  if (!apiKey && !model && enabled === undefined) {
    if (provider || localBaseUrl || localModel) return NextResponse.json(getAiStatus());
    return NextResponse.json(
      { error: "Nothing to update" },
      { status: 400 },
    );
  }
  setOpenRouter({
    apiKey: apiKey || undefined,
    model: model || undefined,
    enabled,
  });
  logAction("AI_CONFIG", {
    model: model || undefined,
    keyChanged: Boolean(apiKey),
    enabled,
  });
  return NextResponse.json(getAiStatus());
}
