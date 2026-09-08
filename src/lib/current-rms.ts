/**
 * Server-side Current RMS API client.
 *
 * Current RMS does not send CORS headers, so a browser cannot call its API
 * directly — every request goes through this module from a route handler,
 * which also keeps the API key off the client.
 */

const BASE = "https://api.current-rms.com/api/v1";
const PER_PAGE = 100;
const MAX_PAGES = 300; // 30,000 rows — a safety stop, not an expected limit
const PAGE_DELAY_MS = 400;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 5;

export class CurrentRmsError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "CurrentRmsError";
    this.status = status;
  }
}

export type Json = Record<string, unknown>;
export type QueryParams = Record<string, string | number | undefined | (string | number)[]>;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Credentials are read per call rather than at module load (as auth.ts does
 * for JWT_SECRET) so that an unconfigured Current RMS integration returns a
 * 503 from this feature instead of stopping the whole app from booting.
 */
function credentials() {
  const subdomain = process.env.CURRENT_RMS_SUBDOMAIN;
  const apiKey = process.env.CURRENT_RMS_API_KEY;
  if (!subdomain || !apiKey) {
    throw new CurrentRmsError(
      "Current RMS is not configured — set CURRENT_RMS_SUBDOMAIN and CURRENT_RMS_API_KEY.",
      503
    );
  }
  return { subdomain, apiKey };
}

export async function crmsGet(path: string, params?: QueryParams): Promise<Json> {
  const { subdomain, apiKey } = credentials();

  const url = new URL(BASE + path);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)));
    else url.searchParams.set(key, String(value));
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let res: Response;
    try {
      res = await fetch(url.toString(), {
        headers: {
          "X-SUBDOMAIN": subdomain,
          "X-AUTH-TOKEN": apiKey,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      if (attempt < MAX_ATTEMPTS) {
        await sleep(500 * 2 ** (attempt - 1));
        continue;
      }
      throw new CurrentRmsError(`Could not reach Current RMS: ${detail}`, 504);
    }

    if (res.status === 429) {
      // Prefer the reset hint when present; fall back to a plain backoff.
      const reset = Number(res.headers.get("X-RateLimit-Reset"));
      const untilReset = Number.isFinite(reset) ? reset * 1000 - Date.now() : NaN;
      const wait = Number.isFinite(untilReset) && untilReset > 0 ? untilReset + 250 : 5000 * attempt;
      if (attempt < MAX_ATTEMPTS) {
        await sleep(Math.min(wait, 60_000));
        continue;
      }
      throw new CurrentRmsError("Current RMS rate limit hit repeatedly — try again shortly.", 429);
    }

    if (res.status === 401 || res.status === 403) {
      throw new CurrentRmsError(
        "Current RMS rejected the credentials — check CURRENT_RMS_SUBDOMAIN and CURRENT_RMS_API_KEY.",
        502
      );
    }

    if (res.status >= 500 && attempt < MAX_ATTEMPTS) {
      await sleep(500 * 2 ** (attempt - 1));
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new CurrentRmsError(`Current RMS returned HTTP ${res.status}: ${body.slice(0, 300)}`, 502);
    }

    return (await res.json()) as Json;
  }

  throw new CurrentRmsError("Current RMS request failed after repeated attempts.", 502);
}

export interface PagedResult {
  items: Json[];
  pages: number;
  truncated: boolean;
  reportedTotal: number | null;
}

/**
 * Pages through a collection endpoint.
 *
 * Stops on the first short page rather than trusting `meta.total_pages`:
 * Current RMS's meta carries `total_row_count`, not `total_pages`, so keying
 * the loop off `total_pages || 1` silently caps every pull at 100 rows while
 * still reporting success.
 */
export async function fetchAllPages(
  path: string,
  params: QueryParams,
  key: string
): Promise<PagedResult> {
  const items: Json[] = [];
  let reportedTotal: number | null = null;
  let truncated = false;
  let page = 1;

  for (;;) {
    const data = await crmsGet(path, { ...params, page, per_page: PER_PAGE });

    const meta = data.meta as { total_row_count?: number } | undefined;
    if (meta && typeof meta.total_row_count === "number") reportedTotal = meta.total_row_count;

    const batch = Array.isArray(data[key]) ? (data[key] as Json[]) : [];
    items.push(...batch);

    if (batch.length < PER_PAGE) break;
    if (page >= MAX_PAGES) {
      truncated = true;
      break;
    }
    page++;
    await sleep(PAGE_DELAY_MS);
  }

  return { items, pages: page, truncated, reportedTotal };
}

/* ---------- small readers for a loosely-typed API ---------- */

export function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number") return String(value);
  return null;
}

/**
 * Member records have been seen with the classification under both `type` and
 * `membership_type`; read whichever is present rather than depending on one.
 */
export function memberType(member: Json | undefined): string {
  if (!member) return "Unknown";
  return asString(member.type) ?? asString(member.membership_type) ?? "Unknown";
}

export function memberName(member: Json | undefined, id: string): string {
  if (!member) return `Member #${id}`;
  return asString(member.name) ?? asString(member.display_name) ?? `Member #${id}`;
}

export async function loadMembers(): Promise<Map<string, Json>> {
  const { items } = await fetchAllPages("/members", { filtermode: "all", "q[s][]": "id asc" }, "members");
  const map = new Map<string, Json>();
  for (const m of items) {
    const id = asString(m.id);
    if (id) map.set(id, m);
  }
  return map;
}
