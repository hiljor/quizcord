import ReactMarkdown from "react-markdown";
import { toSafeHttpsUrl } from "@quizcord/core";

/**
 * Renders player- or quizmaster-written markdown (question text, descriptions) safely (ADR-030):
 * raw HTML is dropped, links are kept only when they are https, and images are not rendered
 * (media comes from uploads, never from markdown).
 */
export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      skipHtml
      disallowedElements={["img"]}
      unwrapDisallowed
      urlTransform={(url) => toSafeHttpsUrl(url) ?? ""}
      components={{
        a: ({ href, children: label }) =>
          href ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ) : (
            <span>{label}</span>
          ),
      }}
    >
      {children}
    </ReactMarkdown>
  );
}
