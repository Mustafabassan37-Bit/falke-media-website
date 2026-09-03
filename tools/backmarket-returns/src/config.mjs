import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const toolRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Laedt .env aus dem Tool-Verzeichnis (Node >= 20.12 kann das nativ).
 * Bereits gesetzte Umgebungsvariablen haben Vorrang.
 */
export function loadEnv() {
  const envPath = resolve(toolRoot, ".env");
  if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Umgebungsvariable ${name} fehlt. Lege tools/backmarket-returns/.env an ` +
        `(Vorlage: .env.example).`,
    );
  }
  return value;
}

export function backmarketConfig() {
  return {
    token: required("BACKMARKET_API_TOKEN"),
    // Back Market betreibt pro Land eine eigene Domain. Welche fuer den Account
    // gilt, ermittelt `bm-returns probe`.
    baseUrl: (process.env.BACKMARKET_API_BASE ?? "https://www.backmarket.fr").replace(/\/+$/, ""),
    authScheme: process.env.BACKMARKET_AUTH_SCHEME ?? "Basic",
    locale: process.env.BACKMARKET_LOCALE ?? "de-de",
    userAgent: process.env.BACKMARKET_USER_AGENT ?? "falke-media-returns/1.0",
    // Endpunkt, der die Retouren/Auftraege liefert. Per probe verifizieren.
    returnsEndpoint: process.env.BACKMARKET_RETURNS_ENDPOINT ?? "/ws/orders",
    returnsQuery: process.env.BACKMARKET_RETURNS_QUERY ?? "",
    maxPages: Number(process.env.BACKMARKET_MAX_PAGES ?? 20),
  };
}

export function jtlConfig() {
  return {
    server: required("JTL_SQL_SERVER"),
    port: Number(process.env.JTL_SQL_PORT ?? 1433),
    user: required("JTL_SQL_USER"),
    password: required("JTL_SQL_PASSWORD"),
    database: process.env.JTL_SQL_DATABASE ?? "eazybusiness",
    encrypt: (process.env.JTL_SQL_ENCRYPT ?? "true") !== "false",
    trustServerCertificate: (process.env.JTL_SQL_TRUST_CERT ?? "true") !== "false",
    requestTimeout: Number(process.env.JTL_SQL_TIMEOUT_MS ?? 60000),
  };
}

export { toolRoot };
