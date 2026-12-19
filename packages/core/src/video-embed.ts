import { toSafeHttpsUrl } from "./safe-url";

export type VideoEmbed =
  | { provider: "youtube"; id: string; embedUrl: string }
  | { provider: "vimeo"; id: string; embedUrl: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const YOUTUBE_PATH_PREFIXES = ["/embed/", "/shorts/", "/live/", "/v/"];

function youtube(id: string | null | undefined): VideoEmbed | null {
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { provider: "youtube", id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}` };
}

function vimeo(id: string | null | undefined): VideoEmbed | null {
  if (!id || !VIMEO_ID.test(id)) return null;
  return { provider: "vimeo", id, embedUrl: `https://player.vimeo.com/video/${id}` };
}

/**
 * Turns a YouTube or Vimeo link into an embed. The embed URL is rebuilt from the parsed video id on
 * a fixed host, never taken from the input, so a crafted link cannot point the iframe elsewhere
 * (ADR-030). Returns `null` for anything else.
 */
export function parseVideoEmbed(input: string): VideoEmbed | null {
  const safe = toSafeHttpsUrl(input);
  if (safe === null) return null;
  const url = new URL(safe);
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") return youtube(segments[0]);
  if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === "/watch") return youtube(url.searchParams.get("v"));
    const prefix = YOUTUBE_PATH_PREFIXES.find((p) => url.pathname.startsWith(p));
    return prefix ? youtube(segments[1]) : null;
  }
  if (host === "vimeo.com" || host === "www.vimeo.com") return vimeo(segments[0]);
  if (host === "player.vimeo.com" && segments[0] === "video") return vimeo(segments[1]);
  return null;
}
