import type { BrowserContext, Page } from "playwright";
import type { ScraperConfig } from "./config";

export interface PostComment {
  author: string;
  authorProfileUrl: string;
  text: string;
  timestamp: string;
  likes: number;
}

export interface GroupPost {
  id: string;
  author: string;
  authorProfileUrl: string;
  text: string;
  timestamp: string;
  likes: number;
  comments: number;
  shares: number;
  imageUrls: string[];
  linkUrl: string | null;
  commentsList: PostComment[];
  scrapedAt: string;
}

export interface GroupData {
  groupUrl: string;
  groupName: string;
  scrapedAt: string;
  totalPosts: number;
  posts: GroupPost[];
}

/**
 * Scrapes posts and comments from Facebook groups.
 */
export class FacebookGroupScraper {
  private config: ScraperConfig;
  private context: BrowserContext;

  constructor(config: ScraperConfig, context: BrowserContext) {
    this.config = config;
    this.context = context;
  }

  async scrapeGroup(groupUrl: string): Promise<GroupData> {
    const page = await this.context.newPage();

    try {
      console.log(`\n[Scraper] Öffne Gruppe: ${groupUrl}`);
      await page.goto(groupUrl, { waitUntil: "networkidle", timeout: 30000 });

      // Dismiss any popups
      await this.dismissPopups(page);

      // Get group name
      const groupName = await this.getGroupName(page);
      console.log(`[Scraper] Gruppe: ${groupName}`);

      // Scroll and collect posts
      const posts = await this.collectPosts(page);

      return {
        groupUrl,
        groupName,
        scrapedAt: new Date().toISOString(),
        totalPosts: posts.length,
        posts,
      };
    } finally {
      await page.close();
    }
  }

  private async dismissPopups(page: Page): Promise<void> {
    try {
      // Close "Join Group" popup
      const closeButtons = page.locator(
        'div[aria-label="Schließen"], div[aria-label="Close"], [role="dialog"] div[aria-label="Close"]'
      );
      if ((await closeButtons.count()) > 0) {
        await closeButtons.first().click({ timeout: 2000 });
      }
    } catch {
      // No popups
    }
  }

  private async getGroupName(page: Page): Promise<string> {
    try {
      // Try common selectors for group name
      const nameEl = page.locator("h1").first();
      const name = await nameEl.textContent({ timeout: 5000 });
      return name?.trim() || "Unbekannte Gruppe";
    } catch {
      return "Unbekannte Gruppe";
    }
  }

  private async collectPosts(page: Page): Promise<GroupPost[]> {
    const posts: GroupPost[] = [];
    let scrollAttempts = 0;
    const maxScrollAttempts = Math.ceil(this.config.maxPosts / 3) + 10;

    console.log(
      `[Scraper] Sammle bis zu ${this.config.maxPosts} Posts...`
    );

    while (posts.length < this.config.maxPosts && scrollAttempts < maxScrollAttempts) {
      // Extract posts currently visible on page
      const newPosts = await this.extractVisiblePosts(page, posts.length);

      for (const post of newPosts) {
        if (posts.length >= this.config.maxPosts) break;

        // Avoid duplicates
        if (posts.some((p) => p.id === post.id)) continue;

        // Optionally scrape comments
        if (this.config.includeComments && post.comments > 0) {
          post.commentsList = await this.extractComments(
            page,
            post.id
          );
        }

        posts.push(post);
        console.log(
          `[Scraper] Post ${posts.length}/${this.config.maxPosts}: "${post.text.substring(0, 60)}..."`
        );
      }

      // Scroll down to load more
      await page.evaluate(() => window.scrollBy(0, 1500));
      await page.waitForTimeout(this.config.scrollDelay);
      scrollAttempts++;
    }

    console.log(`[Scraper] ${posts.length} Posts gesammelt.`);
    return posts;
  }

  private async extractVisiblePosts(
    page: Page,
    skipCount: number
  ): Promise<GroupPost[]> {
    return page.evaluate(
      ({ skip }) => {
        const posts: GroupPost[] = [];

        // Facebook renders posts in divs with role="article"
        const postElements = document.querySelectorAll(
          'div[role="article"]'
        );

        const elements = Array.from(postElements).slice(skip);

        for (const el of elements) {
          try {
            // Extract author
            const authorLink = el.querySelector(
              'a[role="link"] strong, h3 a, h4 a'
            );
            const author = authorLink?.textContent?.trim() || "Unbekannt";
            const authorProfileUrl =
              (authorLink as HTMLAnchorElement)?.href || "";

            // Extract text content
            const textEl = el.querySelector(
              'div[data-ad-preview="message"], div[dir="auto"]'
            );
            const text = textEl?.textContent?.trim() || "";

            // Extract timestamp
            const timeEl = el.querySelector(
              'a[href*="/posts/"] abbr, span[id] a abbr, a[aria-label] span'
            );
            const timestamp =
              timeEl?.getAttribute("title") ||
              timeEl?.textContent?.trim() ||
              "";

            // Extract images
            const images = el.querySelectorAll(
              'img[src*="scontent"], img[src*="fbcdn"]'
            );
            const imageUrls = Array.from(images).map(
              (img) => (img as HTMLImageElement).src
            );

            // Extract link if shared
            const linkEl = el.querySelector(
              'a[href*="l.facebook.com"], a[role="link"][href*="http"]'
            );
            const linkUrl = (linkEl as HTMLAnchorElement)?.href || null;

            // Extract engagement metrics
            const metricsText = el.textContent || "";

            const likesMatch = metricsText.match(
              /(\d+)\s*(Gefällt mir|likes?|reactions?)/i
            );
            const commentsMatch = metricsText.match(
              /(\d+)\s*(Kommentar|comments?)/i
            );
            const sharesMatch = metricsText.match(
              /(\d+)\s*(Mal geteilt|shares?)/i
            );

            // Generate a unique ID from content
            const id = btoa(
              encodeURIComponent(
                (author + text.substring(0, 50) + timestamp).substring(0, 100)
              )
            ).substring(0, 20);

            if (text.length > 0) {
              posts.push({
                id,
                author,
                authorProfileUrl,
                text,
                timestamp,
                likes: likesMatch ? parseInt(likesMatch[1]) : 0,
                comments: commentsMatch ? parseInt(commentsMatch[1]) : 0,
                shares: sharesMatch ? parseInt(sharesMatch[1]) : 0,
                imageUrls,
                linkUrl,
                commentsList: [],
                scrapedAt: new Date().toISOString(),
              });
            }
          } catch {
            // Skip malformed post
          }
        }

        return posts;
      },
      { skip: skipCount }
    );
  }

  private async extractComments(
    page: Page,
    postId: string
  ): Promise<PostComment[]> {
    try {
      // Try to expand comments section
      const commentButtons = page.locator(
        `text=/Kommentar|Comment/i`
      );
      if ((await commentButtons.count()) > 0) {
        try {
          await commentButtons.first().click({ timeout: 2000 });
          await page.waitForTimeout(1000);
        } catch {
          // Comments might already be visible
        }
      }

      const comments = await page.evaluate(
        ({ maxComments }) => {
          const results: PostComment[] = [];
          const commentEls = document.querySelectorAll(
            'div[role="article"] div[role="article"]'
          );

          for (const el of Array.from(commentEls).slice(0, maxComments)) {
            try {
              const authorEl = el.querySelector("a[role='link'] span, a span");
              const author = authorEl?.textContent?.trim() || "Unbekannt";
              const authorProfileUrl =
                (authorEl?.closest("a") as HTMLAnchorElement)?.href || "";

              const textEl = el.querySelector('div[dir="auto"]');
              const text = textEl?.textContent?.trim() || "";

              const timeEl = el.querySelector("abbr, a[aria-label] span");
              const timestamp = timeEl?.textContent?.trim() || "";

              if (text) {
                results.push({
                  author,
                  authorProfileUrl,
                  text,
                  timestamp,
                  likes: 0,
                });
              }
            } catch {
              // Skip
            }
          }

          return results;
        },
        { maxComments: this.config.maxCommentsPerPost }
      );

      return comments;
    } catch {
      return [];
    }
  }
}
