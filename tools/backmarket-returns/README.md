# Back-Market-Retouren gegen JTL abgleichen

Holt die Retouren aus der Back-Market-Verkaeufer-API, zieht die IMEIs heraus und
prueft per SQL gegen die JTL-Wawi (`eazybusiness`), ob das Geraet tatsaechlich im
Lager eingegangen ist.

Ergebnis ist eine Liste pro IMEI: **EINGEGANGEN** oder **OFFEN**, optional als CSV.

## Einrichtung

```bash
cd tools/backmarket-returns
npm install
cp .env.example .env      # und ausfuellen
```

Voraussetzungen: Node >= 20.12 und ein Rechner, der sowohl `backmarket.*` als auch
den JTL-SQL-Server erreicht (VPN/Firewall beachten).

## Erststart: die zwei Unbekannten festnageln

Zwei Dinge lassen sich nicht blind verdrahten, weil sie pro Account bzw. pro
Wawi-Version verschieden sind. Beide ermittelt das Tool selbst.

**1. Welcher Back-Market-Host und -Endpunkt gilt fuer den Account?**

```bash
npm run probe
```

Probiert alle bekannten Domains gegen alle bekannten `/ws/`-Endpunkte durch und
zeigt die HTTP-Codes. Die Zeile mit `200` in `.env` als `BACKMARKET_API_BASE` und
`BACKMARKET_RETURNS_ENDPOINT` eintragen. `401`/`403` heisst: Host oder
Auth-Scheme passen nicht (dann `BACKMARKET_AUTH_SCHEME=Bearer` testen).

**2. In welcher JTL-Tabelle stehen die Seriennummern?**

```bash
node bin/bm-returns.mjs jtl:test                  # Verbindung pruefen
npm run discover                                  # Kandidaten-Tabellen zeigen
node bin/bm-returns.mjs jtl:find 352099001761481  # eine bekannte IMEI suchen
```

`jtl:find` durchsucht jede Textspalte, die nach Seriennummer oder Retoure
aussieht, und meldet den exakten Fundort (`schema.tabelle.spalte`) samt den
Spalten der Trefferzeile. Damit steht fest, wie die endgueltige Abfrage aussieht.

Diese Abfrage dann in `sql/imei-lookup.sql` eintragen (Vertrag und Beispiel
stehen in der Datei). Sobald dort das Wort `PLATZHALTER` entfernt ist, benutzt
`check` die feste Abfrage statt der langsameren Spaltensuche.

## Täglicher Einsatz

```bash
# Retouren aus Back Market holen und komplett gegen JTL pruefen
node bin/bm-returns.mjs check --csv retouren.csv

# nur bestimmte IMEIs pruefen
node bin/bm-returns.mjs check 352099001761481 356938035643809

# IMEIs aus einer Datei (eine pro Zeile, Komma oder Semikolon)
node bin/bm-returns.mjs check --file imeis.txt

# nur schauen, was Back Market gerade liefert
node bin/bm-returns.mjs returns --json
```

Beispielausgabe:

```
IMEI             Status       BM-Referenz  Artikel          JTL-Fundort                      JTL-Datum
---------------  -----------  -----------  ---------------  -------------------------------  ----------
352099001761481  EINGEGANGEN  BM-88213     iPhone 12 64GB   dbo.tRMRetourePos.cSeriennummer   2026-08-29
490154203237518  OFFEN        BM-88999     iPhone 13 128GB
```

## Wie die IMEI-Erkennung funktioniert

Die Feldnamen der Back-Market-Antworten sind je nach Endpunkt unterschiedlich
(`imei`, `serial_number`, verschachtelt in `orderlines` …). Statt einen Namen zu
raten, durchsucht `src/imei.mjs` die komplette JSON-Antwort rekursiv und
akzeptiert einen Wert, wenn der Feldname nach IMEI/Seriennummer klingt **oder**
der Wert 15-stellig und Luhn-valide ist. Preise, IDs und Mengen fallen damit raus.

## Sicherheit

- `.env` ist per `.gitignore` ausgeschlossen; im Repo liegen nur Platzhalter.
- Der SQL-Zugang wird ausschliesslich lesend verwendet (`SELECT`). Fuer den
  Dauerbetrieb empfiehlt sich ein eigener SQL-Login mit `db_datareader` statt `sa`.
- Das Tool laeuft bewusst lokal/on-premise. Die Website (`output: "export"` auf
  GitHub Pages) hat keinen Server und darf das API-Token niemals ausliefern.
