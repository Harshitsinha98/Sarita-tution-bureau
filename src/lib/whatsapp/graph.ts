/**
 * Meta Graph API version for every WhatsApp Cloud API call. v21.0 is removed on 21 Jan 2027
 * (https://developers.facebook.com/docs/graph-api/changelog/versions). When Meta announces the
 * end date of this version, move to the newest one and send one real message to check.
 */
export const GRAPH_VERSION = "v27.0";

export function graphMessagesUrl(phoneNumberId: string): string {
  return `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`;
}

/** A Graph API error with Meta's user-facing detail (never contains the token). */
export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly metaCode?: number,
  ) {
    super(message);
    this.name = "GraphError";
  }
}

type GraphErrorBody = {
  error?: { message?: string; code?: number; error_user_msg?: string; error_data?: { details?: string } };
};

/** One Graph API call. GET unless a body is given. */
export async function graphRequest<T>(
  path: string,
  opts: {
    token: string;
    method?: "GET" | "POST" | "DELETE";
    body?: unknown;
    query?: Record<string, string>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const response = await (opts.fetchImpl ?? fetch)(url, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: {
      authorization: `Bearer ${opts.token}`,
      ...(opts.body ? { "content-type": "application/json" } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15000),
  });
  const data = (await response.json().catch(() => ({}))) as T & GraphErrorBody;
  if (!response.ok || data?.error) {
    const e = data?.error ?? {};
    const detail =
      e.error_user_msg || e.error_data?.details || e.message || `Meta responded ${response.status}`;
    throw new GraphError(String(detail).slice(0, 300), response.status, e.code);
  }
  return data;
}
