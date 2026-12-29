// Minimal Cloudflare types so the Worker needs no extra dependency.
export interface D1Result<T = unknown> { results: T[]; success: boolean; meta?: { changes?: number } }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database { prepare(sql: string): D1PreparedStatement; batch(statements: D1PreparedStatement[]): Promise<D1Result[]> }
export interface AiBinding { run(model: string, input: unknown): Promise<{ response?: string }> }
export interface Env {
  // Extension gate for the exam: 'off', 'warn' (default) or 'enforce'. See worker/exam.ts.
  EXAM_GATE?: string;
  // Cloudflare Turnstile secret. Unset means the check is off.
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  // Outbound mail for the university expiry warning. Unset means the sweep notifies the owner instead.
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  DB?: D1Database; AI?: AiBinding; ADMIN_KEY?: string; GOOGLE_CLIENT_ID?: string; MS_CLIENT_ID?: string; MS_CLIENT_SECRET?: string; MS_TENANT?: string; MS_REDIRECT?: string; ASSETS: { fetch(request: Request): Promise<Response> } }
