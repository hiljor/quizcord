import { describe, expect, it } from "vitest";
import { isSnowflake, parseVideoEmbed, toSafeHttpsUrl, toSnowflake } from "./index";

describe("snowflake", () => {
  it("accepts 17 to 20 digit strings", () => {
    expect(isSnowflake("12345678901234567")).toBe(true);
    expect(isSnowflake("12345678901234567890")).toBe(true);
  });

  it("rejects numbers, even when they look right", () => {
    const asNumber = Number("123456789012345678");
    expect(isSnowflake(asNumber)).toBe(false);
    expect(() => toSnowflake(asNumber)).toThrow();
  });

  it("rejects wrong lengths and non-digits", () => {
    expect(isSnowflake("1234")).toBe(false);
    expect(isSnowflake("123456789012345678901")).toBe(false);
    expect(isSnowflake("12345678901234567a")).toBe(false);
    expect(isSnowflake(" 12345678901234567")).toBe(false);
  });

  it("keeps ids above 2^53 exact", () => {
    const id = "1234567890123456789";
    expect(toSnowflake(id)).toBe(id);
    expect(String(Number(id))).not.toBe(id); // why snowflakes must stay strings
  });
});

describe("toSafeHttpsUrl", () => {
  it("allows https links", () => {
    expect(toSafeHttpsUrl("https://example.com/a?b=c")).toBe("https://example.com/a?b=c");
    expect(toSafeHttpsUrl("  https://example.com  ")).toBe("https://example.com/");
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "http://example.com",
    "//example.com",
    "/relative",
    "https://user:pass@example.com",
    "vbscript:msgbox(1)",
    "not a url",
  ])("rejects %s", (input) => {
    expect(toSafeHttpsUrl(input)).toBeNull();
  });
});

describe("parseVideoEmbed", () => {
  const ytEmbed = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";

  it.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
  ])("parses YouTube link %s", (input) => {
    expect(parseVideoEmbed(input)).toEqual({
      provider: "youtube",
      id: "dQw4w9WgXcQ",
      embedUrl: ytEmbed,
    });
  });

  it.each(["https://vimeo.com/76979871", "https://player.vimeo.com/video/76979871"])(
    "parses Vimeo link %s",
    (input) => {
      expect(parseVideoEmbed(input)).toEqual({
        provider: "vimeo",
        id: "76979871",
        embedUrl: "https://player.vimeo.com/video/76979871",
      });
    },
  );

  it.each([
    "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ%22onload%3D",
    "https://evil.example/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/channel/abc",
    "https://vimeo.com/not-a-number",
    "javascript:alert(1)",
  ])("rejects %s", (input) => {
    expect(parseVideoEmbed(input)).toBeNull();
  });
});
