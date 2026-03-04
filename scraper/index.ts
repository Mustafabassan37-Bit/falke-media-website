import fs from "fs";
import path from "path";
import { defaultConfig, type ScraperConfig } from "./config";
import { FacebookAuth } from "./auth";
import { FacebookGroupScraper, type GroupData } from "./group-scraper";

function parseArgs(): {
  config: Partial<ScraperConfig>;
  saveCookies: boolean;
} {
  const args = process.argv.slice(2);
  const config: Partial<ScraperConfig> = {};
  let saveCookies = false;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--url":
      case "-u":
        if (!config.groupUrls) config.groupUrls = [];
        config.groupUrls.push(args[++i]);
        break;
      case "--max-posts":
      case "-n":
        config.maxPosts = parseInt(args[++i]);
        break;
      case "--no-comments":
        config.includeComments = false;
        break;
      case "--max-comments":
        config.maxCommentsPerPost = parseInt(args[++i]);
        break;
      case "--headless":
        config.headless = true;
        break;
      case "--output":
      case "-o":
        config.outputDir = path.resolve(args[++i]);
        break;
      case "--cookies":
      case "-c":
        config.cookiesPath = path.resolve(args[++i]);
        break;
      case "--email":
        if (!config.credentials) config.credentials = { email: "", password: "" };
        config.credentials.email = args[++i];
        break;
      case "--password":
        if (!config.credentials) config.credentials = { email: "", password: "" };
        config.credentials.password = args[++i];
        break;
      case "--save-cookies":
        saveCookies = true;
        break;
      case "--scroll-delay":
        config.scrollDelay = parseInt(args[++i]);
        break;
      case "--help":
      case "-h":
        printHelp();
        process.exit(0);
      default:
        // Treat bare arguments as group URLs
        if (args[i] && !args[i].startsWith("-")) {
          if (!config.groupUrls) config.groupUrls = [];
          config.groupUrls.push(args[i]);
        }
    }
  }

  return { config, saveCookies };
}

function printHelp(): void {
  console.log(`
╔══════════════════════════════════════════════════╗
║     Facebook Gruppen Scraper - Falke Media       ║
╚══════════════════════════════════════════════════╝

Verwendung:
  npx tsx scraper/index.ts [Optionen] [Gruppen-URLs]

Authentifizierung:
  --save-cookies          Browser öffnen für manuellen Login & Cookies speichern
  --cookies, -c <path>    Pfad zur Cookies-Datei (Standard: scraper/cookies.json)
  --email <email>         Facebook E-Mail (Fallback-Login)
  --password <pass>       Facebook Passwort (Fallback-Login)

Scraping:
  --url, -u <url>         Facebook Gruppen-URL (mehrfach verwendbar)
  --max-posts, -n <num>   Max. Anzahl Posts pro Gruppe (Standard: 50)
  --no-comments           Kommentare nicht scrapen
  --max-comments <num>    Max. Kommentare pro Post (Standard: 10)
  --scroll-delay <ms>     Scroll-Verzögerung in ms (Standard: 2000)

Ausgabe:
  --output, -o <dir>      Ausgabeverzeichnis (Standard: scraper/output)
  --headless              Browser ohne GUI starten

Beispiele:
  # Schritt 1: Cookies speichern (einmalig)
  npx tsx scraper/index.ts --save-cookies

  # Schritt 2: Gruppe scrapen
  npx tsx scraper/index.ts -u https://www.facebook.com/groups/DEINE_GRUPPE

  # Mit Login-Daten
  npx tsx scraper/index.ts --email user@mail.de --password geheim -u https://www.facebook.com/groups/123

  # Mehrere Gruppen, max 100 Posts
  npx tsx scraper/index.ts -n 100 -u https://facebook.com/groups/g1 -u https://facebook.com/groups/g2
`);
}

function saveResults(data: GroupData, outputDir: string): string {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const sanitizedName = data.groupName
    .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, "_")
    .substring(0, 50);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `${sanitizedName}_${timestamp}.json`;
  const filepath = path.join(outputDir, filename);

  fs.writeFileSync(filepath, JSON.stringify(data, null, 2), "utf-8");
  return filepath;
}

async function main(): Promise<void> {
  console.log(
    "\n🦅 Facebook Gruppen Scraper - Falke Media\n" +
      "═".repeat(45)
  );

  const { config: userConfig, saveCookies } = parseArgs();
  const config: ScraperConfig = { ...defaultConfig, ...userConfig };

  const auth = new FacebookAuth(config);

  // Mode: save cookies manually
  if (saveCookies) {
    await auth.saveManualCookies();
    return;
  }

  // Validate input
  if (!config.groupUrls || config.groupUrls.length === 0) {
    console.error(
      "\nFehler: Keine Gruppen-URL angegeben.\n" +
        "Nutze: npx tsx scraper/index.ts --help\n"
    );
    process.exit(1);
  }

  // Authenticate
  const { browser, context } = await auth.authenticate();
  const scraper = new FacebookGroupScraper(config, context);

  try {
    for (const groupUrl of config.groupUrls) {
      console.log(`\n${"─".repeat(45)}`);

      const data = await scraper.scrapeGroup(groupUrl);
      const filepath = saveResults(data, config.outputDir);

      console.log(`\n[Ergebnis] ${data.totalPosts} Posts gespeichert`);
      console.log(`[Ergebnis] Datei: ${filepath}`);
    }

    console.log(`\n${"═".repeat(45)}`);
    console.log("Scraping abgeschlossen!\n");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("\nFehler:", err.message);
  process.exit(1);
});
