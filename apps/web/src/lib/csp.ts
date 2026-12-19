export type CspOptions = {
  /** Fresh random value per request; Next.js adds it to its own script tags. */
  nonce: string;
  isDev: boolean;
  /** Supabase project URL (REST, Auth, Realtime). */
  supabaseUrl?: string | undefined;
  /** Origin that serves presigned R2 media URLs. */
  mediaOrigin?: string | undefined;
};

const DISCORD_CDN = ["https://cdn.discordapp.com", "https://media.discordapp.net"];
const VIDEO_EMBEDS = ["https://www.youtube-nocookie.com", "https://player.vimeo.com"];

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy for every page (ADR-030).
 *
 * Scripts only run when they carry this request's nonce (`strict-dynamic` lets those scripts load
 * the chunks they need). The session cookie is readable by scripts (SPECS §3), so this policy is
 * the main defence against session theft through injected scripts.
 */
export function buildCsp({ nonce, isDev, supabaseUrl, mediaOrigin }: CspOptions): string {
  const supabase = origin(supabaseUrl);
  const media = origin(mediaOrigin);
  const supabaseWs = supabase ? supabase.replace(/^https:/, "wss:").replace(/^http:/, "ws:") : null;
  const list = (...items: (string | null)[]) =>
    items.filter((x): x is string => x !== null).join(" ");

  const directives: Record<string, string> = {
    "default-src": "'self'",
    // 'unsafe-eval' only in development: React's dev tooling needs it.
    "script-src": list(
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      isDev ? "'unsafe-eval'" : null,
    ),
    // Inline styles are allowed (frameworks inject them); inline scripts are not.
    "style-src": "'self' 'unsafe-inline'",
    "img-src": list("'self'", "data:", "blob:", media, ...DISCORD_CDN),
    "media-src": list("'self'", "blob:", media),
    "font-src": "'self'",
    "connect-src": list("'self'", supabase, supabaseWs, media, isDev ? "ws:" : null),
    "frame-src": VIDEO_EMBEDS.join(" "),
    "object-src": "'none'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  };

  const policy = Object.entries(directives).map(([key, value]) => `${key} ${value}`);
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
