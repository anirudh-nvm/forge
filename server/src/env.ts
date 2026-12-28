export interface Env {
  DB: D1Database;
  /** A Cloudflare secret. Never in a file that is committed. */
  GEMINI_API_KEY: string;
  FAST_MODEL: string;
  MAIN_MODEL: string;
}
