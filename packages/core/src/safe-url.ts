/**
 * Returns the URL as a string when it is safe to render as a link, otherwise `null`.
 *
 * Content written by players (Discord posts, signup answers, question text) must never become a
 * `javascript:` or `data:` link that runs in another user's browser (ADR-030). Only absolute
 * `https:` URLs without embedded credentials are allowed.
 */
export function toSafeHttpsUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  return url.href;
}
