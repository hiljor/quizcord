import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./components/markdown";
import { buildCsp } from "./lib/csp";

describe("buildCsp", () => {
  const prod = buildCsp({
    nonce: "abc",
    isDev: false,
    supabaseUrl: "https://xyz.supabase.co",
    mediaOrigin: "https://media.example.r2.cloudflarestorage.com/some/path",
  });

  it("only allows scripts with the request nonce", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(prod).not.toContain("unsafe-eval");
  });

  it("allows Supabase over https and websockets, and media by origin only", () => {
    expect(prod).toContain("connect-src 'self' https://xyz.supabase.co wss://xyz.supabase.co");
    expect(prod).toContain("https://media.example.r2.cloudflarestorage.com");
    expect(prod).not.toContain("/some/path");
  });

  it("limits frames to the video embed hosts and blocks framing of the app", () => {
    expect(prod).toContain("frame-src https://www.youtube-nocookie.com https://player.vimeo.com");
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
  });

  it("adds unsafe-eval only in development", () => {
    expect(buildCsp({ nonce: "n", isDev: true })).toContain("'unsafe-eval'");
  });

  it("ignores a malformed origin instead of adding it", () => {
    expect(buildCsp({ nonce: "n", isDev: false, mediaOrigin: "not a url" })).not.toContain(
      "not a url",
    );
  });
});

describe("Markdown", () => {
  const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

  it("renders https links with safe rel", () => {
    expect(html("[site](https://example.com)")).toContain(
      '<a href="https://example.com/" target="_blank" rel="noopener noreferrer">site</a>',
    );
  });

  it("drops javascript and http links", () => {
    expect(html("[x](javascript:alert(1))")).not.toContain("javascript:");
    expect(html("[x](http://example.com)")).not.toContain("href=");
  });

  it("drops raw HTML and images", () => {
    const out = html(
      "<script>alert(1)</script><img src=x onerror=alert(1)> ![a](https://example.com/a.png)",
    );
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("onerror");
  });
});
