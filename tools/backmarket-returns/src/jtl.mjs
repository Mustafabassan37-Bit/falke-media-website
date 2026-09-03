import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sql from "mssql";
import { jtlConfig, toolRoot } from "./config.mjs";

export async function connect(config = jtlConfig()) {
  return sql.connect({
    server: config.server,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    requestTimeout: config.requestTimeout,
    options: {
      encrypt: config.encrypt,
      trustServerCertificate: config.trustServerCertificate,
    },
  });
}

/**
 * Listet Tabellen/Spalten, die nach Retouren oder Seriennummern aussehen.
 * Die JTL-Schemata unterscheiden sich je nach Wawi-Version, deshalb wird
 * nichts fest verdrahtet.
 */
export async function discover(pool) {
  const { recordset } = await pool.request().query(`
    SELECT c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME, c.DATA_TYPE,
           c.CHARACTER_MAXIMUM_LENGTH
    FROM INFORMATION_SCHEMA.COLUMNS c
    JOIN INFORMATION_SCHEMA.TABLES t
      ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
    WHERE t.TABLE_TYPE = 'BASE TABLE'
      AND (
        c.COLUMN_NAME LIKE '%imei%'
        OR c.COLUMN_NAME LIKE '%serien%'
        OR c.TABLE_NAME LIKE '%retoure%'
        OR c.TABLE_NAME LIKE '%rma%'
      )
    ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION
  `);
  return recordset;
}

/** Textspalten, in denen eine IMEI ueberhaupt stehen kann. */
export async function candidateColumns(pool) {
  const { recordset } = await pool.request().query(`
    SELECT c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS c
    JOIN INFORMATION_SCHEMA.TABLES t
      ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
    WHERE t.TABLE_TYPE = 'BASE TABLE'
      AND c.DATA_TYPE IN ('char', 'varchar', 'nchar', 'nvarchar')
      AND (c.CHARACTER_MAXIMUM_LENGTH >= 15 OR c.CHARACTER_MAXIMUM_LENGTH = -1)
      AND (
        c.COLUMN_NAME LIKE '%imei%'
        OR c.COLUMN_NAME LIKE '%serien%'
        OR c.COLUMN_NAME LIKE '%seriennr%'
        OR c.TABLE_NAME LIKE '%retoure%'
        OR c.TABLE_NAME LIKE '%rma%'
      )
    ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME
  `);
  return recordset;
}

const quote = (name) => `[${String(name).replace(/]/g, "]]")}]`;

/**
 * Sucht die IMEIs in allen Kandidatenspalten und liefert die Treffer inkl.
 * kompletter Zeile zurueck. Damit laesst sich einmalig feststellen, wo die
 * Wawi die Seriennummern fuehrt - danach kann sql/imei-lookup.sql die
 * praezise Abfrage uebernehmen.
 */
export async function findImeis(pool, imeis, { columns, onProgress } = {}) {
  const cols = columns ?? (await candidateColumns(pool));
  const hits = [];

  for (const [index, col] of cols.entries()) {
    const target = `${quote(col.TABLE_SCHEMA)}.${quote(col.TABLE_NAME)}`;
    const column = quote(col.COLUMN_NAME);
    const request = pool.request();
    const params = imeis.map((imei, i) => {
      request.input(`p${i}`, sql.NVarChar(64), imei);
      return `@p${i}`;
    });

    try {
      const { recordset } = await request.query(
        `SELECT TOP 200 * FROM ${target} WHERE ${column} IN (${params.join(", ")})`,
      );
      for (const row of recordset) {
        hits.push({
          schema: col.TABLE_SCHEMA,
          table: col.TABLE_NAME,
          column: col.COLUMN_NAME,
          imei: String(row[col.COLUMN_NAME]).replace(/[^0-9]/g, ""),
          row,
        });
      }
    } catch (error) {
      // Einzelne Tabellen koennen fuer den User gesperrt sein - nicht abbrechen.
      onProgress?.({ column: col, error: error.message });
      continue;
    }
    onProgress?.({ column: col, index: index + 1, total: cols.length });
  }

  return hits;
}

/**
 * Fuehrt die feste Abfrage aus sql/imei-lookup.sql aus, sofern hinterlegt.
 * Die Datei bekommt die IMEIs als kommaseparierten Parameter @imeis und
 * zerlegt sie per STRING_SPLIT(@imeis, ',') (siehe README).
 */
export function lookupSqlPath() {
  return resolve(toolRoot, "sql", "imei-lookup.sql");
}

export function hasLookupSql() {
  const path = lookupSqlPath();
  if (!existsSync(path)) return false;
  const body = readFileSync(path, "utf8");
  return !/^\s*(--[^\n]*\n|\s)*$/.test(body) && !body.includes("PLATZHALTER");
}

export async function runLookupSql(pool, imeis) {
  const query = readFileSync(lookupSqlPath(), "utf8");
  const request = pool.request();
  // Als kommaseparierte Liste uebergeben, damit in der JTL-Datenbank kein
  // eigener Tabellentyp angelegt werden muss (SQL Server >= 2016).
  request.input("imeis", sql.NVarChar(sql.MAX), imeis.join(","));
  const { recordset } = await request.query(query);
  return recordset;
}

export { sql };
