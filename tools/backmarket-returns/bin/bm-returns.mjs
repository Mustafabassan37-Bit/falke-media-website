#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { loadEnv, backmarketConfig } from "../src/config.mjs";
import {
  BackMarketClient,
  CANDIDATE_ENDPOINTS,
  CANDIDATE_HOSTS,
  summarizeRecord,
} from "../src/backmarket.mjs";
import { normalizeImei, parseImeiList } from "../src/imei.mjs";
// mssql wird erst geladen, wenn wirklich eine JTL-Abfrage laeuft.
const loadJtl = () => import("../src/jtl.mjs");

import { REPORT_COLUMNS, buildReport, renderTable, toCsv } from "../src/report.mjs";

loadEnv();

const argv = process.argv.slice(2);
const command = argv[0] ?? "help";

function flag(name, fallback = undefined) {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const next = argv[index + 1];
  return next && !next.startsWith("--") ? next : true;
}

// Positionals = alles ausser Flags und deren Werten.
const positionals = argv
  .slice(1)
  .filter((a, i) => !a.startsWith("--") && !String(argv[i]).startsWith("--"));

function die(message) {
  console.error(`\nFehler: ${message}\n`);
  process.exit(1);
}

/** IMEIs aus --imei, --file oder STDIN. */
function imeisFromArgs() {
  const file = flag("file");
  if (typeof file === "string") return parseImeiList(readFileSync(file, "utf8"));
  const inline = argv.filter((a, i) => argv[i - 1] === "--imei");
  if (inline.length > 0) return inline.map(normalizeImei);
  if (positionals.length > 0) return positionals.map(normalizeImei).filter(Boolean);
  return [];
}

async function cmdProbe() {
  const config = backmarketConfig();
  const hosts = typeof flag("host") === "string" ? [flag("host")] : CANDIDATE_HOSTS;
  console.log("Teste Host/Endpunkt-Kombinationen (401/403 = falscher Host oder Scheme,");
  console.log("200 = passt, 404 = Endpunkt existiert dort nicht)\n");

  for (const host of hosts) {
    for (const endpoint of CANDIDATE_ENDPOINTS) {
      const client = new BackMarketClient({ ...config, baseUrl: host });
      try {
        const { status, data } = await client.request(endpoint, { retries: 0 });
        const count = data?.count ?? (Array.isArray(data) ? data.length : undefined);
        const keys = data && !Array.isArray(data) ? Object.keys(data).slice(0, 6).join(",") : "";
        console.log(`  ${status}  ${host}${endpoint}` +
          (count !== undefined ? `  count=${count}` : "") + (keys ? `  keys=${keys}` : ""));
      } catch (error) {
        console.log(`  ${error.status ?? "ERR"}  ${host}${endpoint}  ${
          error.status ? "" : error.message.slice(0, 80)}`);
      }
    }
  }
  console.log("\nDen Treffer mit Status 200 in .env als BACKMARKET_API_BASE bzw.");
  console.log("BACKMARKET_RETURNS_ENDPOINT eintragen.");
}

async function cmdReturns() {
  const client = new BackMarketClient();
  const { records, byImei } = await client.fetchReturns({
    endpoint: typeof flag("endpoint") === "string" ? flag("endpoint") : undefined,
    query: typeof flag("query") === "string" ? flag("query") : undefined,
  });

  if (flag("json")) {
    console.log(JSON.stringify(records, null, 2));
    return;
  }

  console.log(`${records.length} Datensaetze, ${byImei.size} IMEIs gefunden\n`);
  const rows = [...byImei.values()].map((hit) => ({
    imei: hit.imei,
    feld: hit.path,
    ...summarizeRecord(hit.record),
  }));
  console.log(renderTable(rows, [
    { key: "imei", label: "IMEI", width: 18 },
    { key: "reference", label: "Referenz", width: 18 },
    { key: "product", label: "Artikel", width: 34 },
    { key: "state", label: "Status", width: 14 },
    { key: "feld", label: "Quellfeld", width: 34 },
  ]));
}

async function cmdJtlTest() {
  const jtl = await loadJtl();
  const pool = await jtl.connect();
  const { recordset } = await pool.request().query(
    "SELECT @@VERSION AS version, DB_NAME() AS datenbank, SUSER_SNAME() AS benutzer",
  );
  console.log(`Datenbank : ${recordset[0].datenbank}`);
  console.log(`Benutzer  : ${recordset[0].benutzer}`);
  console.log(`Server    : ${String(recordset[0].version).split("\n")[0]}`);
  await pool.close();
}

async function cmdJtlDiscover() {
  const jtl = await loadJtl();
  const pool = await jtl.connect();
  const rows = await jtl.discover(pool);
  console.log(renderTable(
    rows.map((r) => ({
      tabelle: `${r.TABLE_SCHEMA}.${r.TABLE_NAME}`,
      spalte: r.COLUMN_NAME,
      typ: r.DATA_TYPE + (r.CHARACTER_MAXIMUM_LENGTH ? `(${r.CHARACTER_MAXIMUM_LENGTH})` : ""),
    })),
    [
      { key: "tabelle", label: "Tabelle", width: 42 },
      { key: "spalte", label: "Spalte", width: 34 },
      { key: "typ", label: "Typ", width: 18 },
    ],
  ));
  console.log(`\n${rows.length} Spalten mit Bezug zu Retouren/Seriennummern.`);
  await pool.close();
}

async function cmdJtlFind() {
  const jtl = await loadJtl();
  const imeis = imeisFromArgs();
  if (imeis.length === 0) die("Keine IMEI angegeben: jtl:find <imei> [...] oder --file liste.txt");

  const pool = await jtl.connect();
  const columns = await jtl.candidateColumns(pool);
  console.log(`Durchsuche ${columns.length} Spalten nach ${imeis.length} IMEI(s)...\n`);
  const hits = await jtl.findImeis(pool, imeis, { columns });

  if (hits.length === 0) {
    console.log("Keine Treffer. Die IMEIs sind (noch) nicht in der Wawi erfasst,");
    console.log("oder sie stehen in einer Spalte ausserhalb des Suchmusters.");
  } else {
    console.log(renderTable(
      hits.map((h) => ({
        imei: h.imei,
        fundort: `${h.schema}.${h.table}.${h.column}`,
        felder: Object.keys(h.row).slice(0, 8).join(","),
      })),
      [
        { key: "imei", label: "IMEI", width: 18 },
        { key: "fundort", label: "Fundort", width: 50 },
        { key: "felder", label: "Spalten der Zeile", width: 60 },
      ],
    ));
  }
  await pool.close();
}

async function cmdCheck() {
  const jtl = await loadJtl();
  let imeis = imeisFromArgs();
  const backmarketByImei = new Map();

  if (imeis.length === 0) {
    console.log("Hole Retouren von Back Market...");
    const client = new BackMarketClient();
    const { byImei } = await client.fetchReturns();
    for (const [imei, hit] of byImei) backmarketByImei.set(imei, summarizeRecord(hit.record));
    imeis = [...byImei.keys()];
  }

  if (imeis.length === 0) die("Keine IMEIs zu pruefen.");
  console.log(`Pruefe ${imeis.length} IMEI(s) gegen JTL...\n`);

  const pool = await jtl.connect();
  const jtlByImei = new Map();

  if (jtl.hasLookupSql()) {
    for (const row of await jtl.runLookupSql(pool, imeis)) {
      jtlByImei.set(normalizeImei(row.imei), { ...row, fundort: "sql/imei-lookup.sql" });
    }
  } else {
    for (const hit of await jtl.findImeis(pool, imeis)) {
      if (jtlByImei.has(hit.imei)) continue;
      jtlByImei.set(hit.imei, {
        fundort: `${hit.schema}.${hit.table}.${hit.column}`,
        referenz: hit.row.cRetoureNr ?? hit.row.cBestellNr ?? "",
        eingang_datum: hit.row.dErstellt ?? hit.row.dErstellDatum ?? "",
        eingegangen: true,
      });
    }
  }
  await pool.close();

  const report = buildReport(imeis, backmarketByImei, jtlByImei);
  console.log(renderTable(report, REPORT_COLUMNS));

  const offen = report.filter((r) => r.status === "OFFEN").length;
  console.log(`\n${report.length - offen} eingegangen / ${offen} offen`);

  const csv = flag("csv");
  if (typeof csv === "string") {
    writeFileSync(csv, toCsv(report), "utf8");
    console.log(`CSV geschrieben: ${csv}`);
  }
  if (flag("json")) console.log(JSON.stringify(report, null, 2));
}

const COMMANDS = {
  probe: cmdProbe,
  returns: cmdReturns,
  check: cmdCheck,
  "jtl:test": cmdJtlTest,
  "jtl:discover": cmdJtlDiscover,
  "jtl:find": cmdJtlFind,
};

function help() {
  console.log(`
bm-returns - Back-Market-Retouren gegen den JTL-Wareneingang abgleichen

  probe                     Findet heraus, welcher Back-Market-Host/Endpunkt
                            fuer den Account antwortet
  returns [--endpoint P]    Listet Retouren/Auftraege inkl. erkannter IMEIs
          [--query Q] [--json]
  check   [imei ...]        Hauptbefehl: IMEIs gegen JTL pruefen. Ohne IMEIs
          [--file liste.txt]  werden sie aus Back Market geholt.
          [--csv out.csv] [--json]
  jtl:test                  Verbindungstest zur Wawi-Datenbank
  jtl:discover              Zeigt Retouren-/Seriennummern-Tabellen
  jtl:find <imei ...>       Sucht eine IMEI in allen Kandidatenspalten

Konfiguration: tools/backmarket-returns/.env (Vorlage: .env.example)
`);
}

const handler = COMMANDS[command];
if (!handler) {
  help();
  process.exit(command === "help" || command === "--help" ? 0 : 1);
}

handler().catch((error) => {
  console.error(`\nFehler: ${error.message}`);
  if (process.env.DEBUG) console.error(error);
  process.exit(1);
});
