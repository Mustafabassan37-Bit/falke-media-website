import { type Browser, type BrowserContext, chromium } from "playwright";
import fs from "fs";
import type { ScraperConfig } from "./config";

/**
 * Handles Facebook authentication via cookies or email/password login.
 */
export class FacebookAuth {
  private config: ScraperConfig;

  constructor(config: ScraperConfig) {
    this.config = config;
  }

  /**
   * Creates an authenticated browser context.
   * Tries cookies first, falls back to credentials login.
   */
  async authenticate(): Promise<{ browser: Browser; context: BrowserContext }> {
    const browser = await chromium.launch({
      headless: this.config.headless,
    });

    // Try cookie-based auth first
    if (fs.existsSync(this.config.cookiesPath)) {
      console.log("[Auth] Lade gespeicherte Cookies...");
      const context = await this.loadCookies(browser);
      if (await this.isLoggedIn(context)) {
        console.log("[Auth] Cookie-Login erfolgreich!");
        return { browser, context };
      }
      console.log("[Auth] Cookies abgelaufen, versuche Login...");
      await context.close();
    }

    // Fall back to credentials login
    if (this.config.credentials) {
      console.log("[Auth] Login mit E-Mail/Passwort...");
      const context = await this.loginWithCredentials(browser);
      return { browser, context };
    }

    throw new Error(
      "Keine Authentifizierung möglich. Bitte Cookies oder Zugangsdaten angeben.\n" +
        'Nutze --save-cookies um Cookies aus einer manuellen Session zu speichern.'
    );
  }

  /**
   * Opens a browser for manual login and saves cookies afterwards.
   */
  async saveManualCookies(): Promise<void> {
    console.log("[Auth] Öffne Browser für manuellen Login...");
    console.log("[Auth] Bitte melde dich bei Facebook an.");
    console.log(
      '[Auth] Drücke danach Enter in der Konsole um die Cookies zu speichern.\n'
    );

    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({
      locale: "de-DE",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });

    const page = await context.newPage();
    await page.goto("https://www.facebook.com/login", {
      waitUntil: "networkidle",
    });

    // Wait for user to press Enter
    await new Promise<void>((resolve) => {
      process.stdin.once("data", () => resolve());
    });

    if (await this.isLoggedIn(context)) {
      await this.persistCookies(context);
      console.log(
        `[Auth] Cookies gespeichert unter: ${this.config.cookiesPath}`
      );
    } else {
      console.log("[Auth] Login nicht erkannt. Bitte erneut versuchen.");
    }

    await browser.close();
  }

  private async loadCookies(browser: Browser): Promise<BrowserContext> {
    const cookiesRaw = fs.readFileSync(this.config.cookiesPath, "utf-8");
    const cookies = JSON.parse(cookiesRaw);

    const context = await browser.newContext({
      locale: "de-DE",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });

    await context.addCookies(cookies);
    return context;
  }

  private async loginWithCredentials(
    browser: Browser
  ): Promise<BrowserContext> {
    const { email, password } = this.config.credentials!;

    const context = await browser.newContext({
      locale: "de-DE",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });

    const page = await context.newPage();
    await page.goto("https://www.facebook.com/login", {
      waitUntil: "networkidle",
    });

    // Accept cookie banner if present
    try {
      const cookieButton = page.locator(
        'button[data-cookiebanner="accept_button"], button[title="Alle Cookies erlauben"], button[title="Allow all cookies"]'
      );
      await cookieButton.click({ timeout: 3000 });
    } catch {
      // No cookie banner
    }

    // Fill login form
    await page.fill('input[name="email"], #email', email);
    await page.fill('input[name="pass"], #pass', password);
    await page.click('button[name="login"], #loginbutton, button[type="submit"]');

    // Wait for navigation after login
    await page.waitForNavigation({ waitUntil: "networkidle", timeout: 30000 });

    // Check for 2FA
    const is2FA =
      (await page.locator('input[name="approvals_code"]').count()) > 0;
    if (is2FA) {
      console.log("[Auth] 2FA erkannt! Bitte Code eingeben:");
      const code = await new Promise<string>((resolve) => {
        process.stdin.once("data", (data) => resolve(data.toString().trim()));
      });
      await page.fill('input[name="approvals_code"]', code);
      await page.click('button[type="submit"]');
      await page.waitForNavigation({
        waitUntil: "networkidle",
        timeout: 15000,
      });
    }

    if (!(await this.isLoggedIn(context))) {
      throw new Error(
        "Login fehlgeschlagen. Prüfe E-Mail und Passwort oder nutze Cookie-basierte Authentifizierung."
      );
    }

    // Save cookies for future use
    await this.persistCookies(context);
    console.log("[Auth] Login erfolgreich! Cookies gespeichert.");

    return context;
  }

  private async isLoggedIn(context: BrowserContext): Promise<boolean> {
    const page = await context.newPage();
    try {
      await page.goto("https://www.facebook.com", {
        waitUntil: "networkidle",
        timeout: 15000,
      });
      // If we see the login form, we're not logged in
      const loginForm = await page
        .locator('input[name="email"], #email, form[action*="login"]')
        .count();
      return loginForm === 0;
    } catch {
      return false;
    } finally {
      await page.close();
    }
  }

  private async persistCookies(context: BrowserContext): Promise<void> {
    const cookies = await context.cookies();
    fs.writeFileSync(
      this.config.cookiesPath,
      JSON.stringify(cookies, null, 2),
      "utf-8"
    );
  }
}
