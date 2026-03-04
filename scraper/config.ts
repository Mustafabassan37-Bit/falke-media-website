import path from "path";

export interface ScraperConfig {
  /** Facebook group URL(s) to scrape */
  groupUrls: string[];
  /** Max number of posts to scrape per group */
  maxPosts: number;
  /** Include comments on posts */
  includeComments: boolean;
  /** Max comments per post (0 = all) */
  maxCommentsPerPost: number;
  /** Output directory for JSON files */
  outputDir: string;
  /** Run browser in headless mode */
  headless: boolean;
  /** Scroll delay in ms (to load more posts) */
  scrollDelay: number;
  /** Path to saved cookies file */
  cookiesPath: string;
  /** Facebook credentials (fallback if no cookies) */
  credentials?: {
    email: string;
    password: string;
  };
}

export const defaultConfig: ScraperConfig = {
  groupUrls: [],
  maxPosts: 50,
  includeComments: true,
  maxCommentsPerPost: 10,
  outputDir: path.resolve(__dirname, "output"),
  headless: false,
  scrollDelay: 2000,
  cookiesPath: path.resolve(__dirname, "cookies.json"),
};
