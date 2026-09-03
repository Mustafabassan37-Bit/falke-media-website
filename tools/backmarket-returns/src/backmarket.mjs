import { backmarketConfig } from "./config.mjs";
import { extractImeis } from "./imei.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class BackMarketClient {
  constructor(config = backmarketConfig()) {
    this.config = config;
  }

  headers() {
    const { token, authScheme, locale, userAgent } = this.config;
    return {
      Authorization: `${authScheme} ${token}`,
      Accept: "application/json",
      "Accept-Language": locale,
      "User-Agent": userAgent,
      "Content-Type": "application/json",
    };
  }

  /** Ein Request mit Retry bei 429/5xx (exponentielles Backoff). */
  async request(path, { method = "GET", body, baseUrl, retries = 4 } = {}) {
    const base = (baseUrl ?? this.config.baseUrl).replace(/\/+$/, "");
    const url = path.startsWith("http") ? path : `${base}${path}`;

    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await fetch(url, {
          method,
          headers: this.headers(),
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (cause) {
        if (attempt >= retries) {
          throw new Error(`Netzwerkfehler bei ${url}: ${cause.message}`, { cause });
        }
        await sleep(2 ** attempt * 1000);
        continue;
      }

      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        const retryAfter = Number(response.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000);
        continue;
      }

      const text = await response.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null; // z.B. HTML-Fehlerseite
      }

      if (!response.ok) {
        const detail = data ? JSON.stringify(data).slice(0, 300) : text.slice(0, 300);
        const error = new Error(`${method} ${url} -> HTTP ${response.status}: ${detail}`);
        error.status = response.status;
        error.body = data ?? text;
        throw error;
      }

      return { status: response.status, data, raw: text };
    }
  }

  /**
   * Laeuft die Paginierung ab. Back Market liefert Django-REST-Style
   * ({count, next, results}); Listen-Antworten werden ebenfalls unterstuetzt.
   */
  async *paginate(path, { maxPages = this.config.maxPages } = {}) {
    let next = path;
    for (let page = 0; next && page < maxPages; page += 1) {
      const { data } = await this.request(next);
      if (Array.isArray(data)) {
        yield* data;
        return;
      }
      const results = data?.results ?? data?.items ?? data?.data;
      if (Array.isArray(results)) yield* results;
      else if (data) yield data;
      next = data?.next ?? null;
    }
  }

  /** Holt Retouren-/Auftragsdatensaetze und indiziert sie nach IMEI. */
  async fetchReturns({ endpoint, query, maxPages } = {}) {
    const path = endpoint ?? this.config.returnsEndpoint;
    const search = query ?? this.config.returnsQuery;
    const url = search ? `${path}${path.includes("?") ? "&" : "?"}${search}` : path;

    const records = [];
    for await (const record of this.paginate(url, { maxPages })) records.push(record);

    const byImei = new Map();
    for (const record of records) {
      for (const hit of extractImeis(record).values()) {
        if (!byImei.has(hit.imei)) byImei.set(hit.imei, { ...hit, record });
      }
    }
    return { records, byImei };
  }
}

/** Kandidaten fuer `probe` - die Doku ist nicht oeffentlich abrufbar. */
export const CANDIDATE_HOSTS = [
  "https://www.backmarket.fr",
  "https://www.backmarket.de",
  "https://www.backmarket.com",
  "https://preprod.backmarket.fr",
];

export const CANDIDATE_ENDPOINTS = [
  "/ws/orders?page=1",
  "/ws/orders",
  "/ws/orderlines",
  "/ws/listings?page=1",
  "/ws/customer-requests",
  "/ws/customer_requests",
  "/ws/returns",
  "/ws/refunds",
  "/ws/shippings",
  "/ws/buyback/orders",
];

const FIRST_MATCH = (record, keys) => {
  for (const key of keys) {
    const value = record?.[key];
    if (value != null && value !== "") return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
  return "";
};

/**
 * Zieht die wichtigsten Felder aus einem Datensatz. Die Feldnamen variieren je
 * nach Endpunkt, deshalb wird eine Kandidatenliste durchprobiert.
 */
export function summarizeRecord(record) {
  const line = Array.isArray(record?.orderlines) ? record.orderlines[0] : undefined;
  return {
    reference: FIRST_MATCH(record, ["order_id", "reference", "id", "number", "name"]),
    product: FIRST_MATCH(line ?? record, ["product", "product_title", "title", "listing", "sku"]),
    state: FIRST_MATCH(line ?? record, ["state", "status", "state_label", "shipping_state"]),
  };
}
