const pad = (value, width) => {
  const text = value == null ? "" : String(value);
  return text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width);
};

export function renderTable(rows, columns) {
  if (rows.length === 0) return "(keine Datensaetze)";
  const widths = columns.map((col) =>
    Math.min(
      col.width ?? 40,
      Math.max(col.label.length, ...rows.map((r) => String(r[col.key] ?? "").length)),
    ),
  );
  const line = (cells) => cells.map((c, i) => pad(c, widths[i])).join("  ");
  const head = line(columns.map((c) => c.label));
  const rule = widths.map((w) => "-".repeat(w)).join("  ");
  return [head, rule, ...rows.map((row) => line(columns.map((c) => row[c.key])))].join("\n");
}

export function toCsv(rows) {
  if (rows.length === 0) return "";
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value) => {
    if (value == null) return "";
    const text = value instanceof Date ? value.toISOString() : String(value);
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    headers.join(";"),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(";")),
  ].join("\n");
}

/** Fasst den Abgleich pro IMEI zusammen. */
export function buildReport(imeis, backmarketByImei, jtlByImei) {
  return imeis.map((imei) => {
    const bm = backmarketByImei.get(imei);
    const jtl = jtlByImei.get(imei);
    const received = jtl ? jtl.eingegangen !== 0 && jtl.eingegangen !== false : false;

    return {
      imei,
      status: received ? "EINGEGANGEN" : jtl ? "GEFUNDEN (Status pruefen)" : "OFFEN",
      bm_referenz: bm?.reference ?? "",
      bm_artikel: bm?.product ?? "",
      bm_status: bm?.state ?? "",
      jtl_fundort: jtl?.fundort ?? "",
      jtl_referenz: jtl?.referenz ?? "",
      jtl_datum: jtl?.eingang_datum ?? "",
    };
  });
}

export const REPORT_COLUMNS = [
  { key: "imei", label: "IMEI", width: 18 },
  { key: "status", label: "Status", width: 24 },
  { key: "bm_referenz", label: "BM-Referenz", width: 16 },
  { key: "bm_artikel", label: "Artikel", width: 28 },
  { key: "bm_status", label: "BM-Status", width: 12 },
  { key: "jtl_fundort", label: "JTL-Fundort", width: 30 },
  { key: "jtl_datum", label: "JTL-Datum", width: 20 },
];
