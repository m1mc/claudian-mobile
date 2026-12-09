import { t } from "@/i18n";

/** Silent retries of a request the service refused as busy (429/503). */
export const MAX_BUSY_RETRIES = 2;
/** Longer waits are not worth a silent pause; the error is shown instead. */
const MAX_BUSY_WAIT_MS = 10_000;

/**
 * Sends a request, retrying it when the service answers 429 (rate limited)
 * or 503 (overloaded), as free API tiers often do. Waits as long as the
 * service asks, up to MAX_BUSY_WAIT_MS; a quota of 0 ("limit: 0", a model
 * the plan does not include) is returned at once, since waiting cannot help.
 */
export async function sendWithRetry(send: () => Promise<Response>, signal: AbortSignal): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await send();
    if ((response.status !== 429 && response.status !== 503) || attempt >= MAX_BUSY_RETRIES) return response;
    const body = await response.clone().text().catch(() => "");
    if (/limit: 0\b/.test(body)) return response;
    const wait = retryDelayMs(response.headers.get("retry-after"), body, attempt);
    if (wait === null || !(await sleep(wait, signal))) return response;
  }
}

/** The wait a 429/503 asks for (Retry-After, or Gemini's retryDelay), else a short backoff; null if too long. */
export function retryDelayMs(retryAfter: string | null, body: string, attempt: number): number | null {
  const asked =
    (retryAfter && /^\d+(\.\d+)?$/.test(retryAfter.trim()) ? Number(retryAfter) : null) ??
    numberFrom(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body)) ??
    numberFrom(/retry in (\d+(?:\.\d+)?)\s*s/i.exec(body));
  const ms = asked !== null ? Math.ceil(asked * 1000) : 2000 * (attempt + 1);
  return ms > MAX_BUSY_WAIT_MS ? null : ms;
}

function numberFrom(match: RegExpExecArray | null): number | null {
  return match ? Number(match[1]) : null;
}

/** Resolves true after `ms`, or false as soon as `signal` aborts. */
export function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false);
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

interface ApiErrorBody {
  error?: {
    type?: string;
    status?: string;
    message?: string | null;
    code?: string | number | null;
  };
  message?: string | null;
}

/**
 * Builds a readable error message from a non-ok HTTP response. Handles
 * Anthropic's shape ({type, error: {type, message}}), OpenAI-compatible
 * shapes ({error: {message, type, code}}) and Gemini's, which wraps the
 * same object in an array ([{error: {code, message, status}}]).
 */
export function formatApiError(status: number, bodyText: string): string {
  try {
    let parsed = JSON.parse(bodyText) as ApiErrorBody | ApiErrorBody[];
    if (Array.isArray(parsed)) parsed = parsed[0] ?? {};
    const err = parsed.error;
    const detail = err?.message ?? parsed.message ?? (err?.code != null ? String(err.code) : undefined);
    const type = err?.type ?? err?.status;
    if (detail || type) {
      return t().api.error(status, type, detail ?? t().api.noDetail);
    }
  } catch {
    // Body wasn't JSON — fall through to the raw text below.
  }
  return t().api.error(status, undefined, bodyText.trim().slice(0, 500));
}
