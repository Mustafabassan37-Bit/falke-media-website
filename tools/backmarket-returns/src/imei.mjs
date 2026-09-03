/** Entfernt Leerzeichen, Bindestriche und fuehrende Apostrophe (Excel-Export). */
export function normalizeImei(value) {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

/** Luhn-Pruefsumme - eine echte IMEI hat 15 Stellen und ist Luhn-valide. */
export function isValidImei(value) {
  const digits = normalizeImei(value);
  if (digits.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    let d = Number(digits[14 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const IMEI_KEY = /imei|serial|seriennummer|sn\b/i;
const DIGITS_14_17 = /^\d{14,17}$/;

/**
 * Durchsucht ein beliebiges JSON-Objekt rekursiv nach IMEI-artigen Werten.
 * Die Back-Market-Feldnamen sind je nach Endpunkt unterschiedlich, deshalb
 * greifen wir sowohl ueber den Feldnamen als auch ueber das Wertformat.
 */
export function extractImeis(node, path = "", found = new Map()) {
  if (node == null) return found;

  if (Array.isArray(node)) {
    node.forEach((item, i) => extractImeis(item, `${path}[${i}]`, found));
    return found;
  }

  if (typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      extractImeis(value, path ? `${path}.${key}` : key, found);
    }
    return found;
  }

  if (typeof node === "string" || typeof node === "number") {
    const raw = String(node).trim();
    const digits = normalizeImei(raw);
    const key = path.split(/[.[]/).pop() ?? "";
    const nameHit = IMEI_KEY.test(path);
    const shapeHit = DIGITS_14_17.test(raw) && (isValidImei(raw) || nameHit);
    if (digits.length >= 14 && digits.length <= 17 && (nameHit || shapeHit)) {
      // Reine Zahlenfelder wie Preise/IDs ausschliessen, wenn der Feldname
      // nichts mit Seriennummern zu tun hat und die Luhn-Pruefung scheitert.
      if (nameHit || isValidImei(digits)) {
        if (!found.has(digits)) found.set(digits, { imei: digits, path, field: key });
      }
    }
  }
  return found;
}

/** Liest IMEIs aus Datei-/STDIN-Text: eine pro Zeile, Komma oder Semikolon. */
export function parseImeiList(text) {
  return [...new Set(
    String(text)
      .split(/[\s,;]+/)
      .map(normalizeImei)
      .filter((v) => v.length >= 14 && v.length <= 17),
  )];
}
