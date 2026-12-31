/**
 * Minimal OpenAI Chat Completions client (fetch only, no SDK, works on Cloudflare Workers).
 * The key stays on the server; nothing here is logged.
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type ChatResult =
  | { ok: true; text: string; usage: { input: number; output: number } }
  | { ok: false; error: "not_configured" | "rate_limited" | "bad_key" | "timeout" | "provider" };

export const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

export async function chatComplete(input: {
  apiKey: string | undefined;
  model: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<ChatResult> {
  if (!input.apiKey) return { ok: false, error: "not_configured" };
  const doFetch = input.fetchImpl ?? fetch;
  try {
    const response = await doFetch(OPENAI_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        max_completion_tokens: input.maxOutputTokens ?? 900,
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 30_000),
    });
    if (response.status === 401 || response.status === 403) return { ok: false, error: "bad_key" };
    if (response.status === 429) return { ok: false, error: "rate_limited" };
    const body = (await response.json().catch(() => null)) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    } | null;
    const text = body?.choices?.[0]?.message?.content?.trim();
    if (!response.ok || !text) return { ok: false, error: "provider" };
    return {
      ok: true,
      text,
      usage: { input: body?.usage?.prompt_tokens ?? 0, output: body?.usage?.completion_tokens ?? 0 },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "provider",
    };
  }
}
