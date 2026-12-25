"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import { containsArabic } from "@/lib/format";

interface RichAnswerProps {
  content: string;
  onInspectOrder: (orderId: number) => void;
}

const INLINE_TOKEN_REGEX =
  /(\*\*[^*]+\*\*|`#?(?:ORD-)?1\d{3,5}`|#(1\d{3,5})\b|\bORD-(1\d{3,5})\b|`SKU-[A-Z]{3}-\d{3}`|\bSKU-[A-Z]{3}-\d{3}\b|`[^`]+`|\*[^*\n]+\*)/g;

function extractOrderId(token: string): number | null {
  const cleaned = token.replace(/`/g, "").trim().toUpperCase();
  const match = cleaned.match(/^(?:#|ORD-)(1\d{3,5})$/);
  if (!match) return null;
  return Number.parseInt(match[1], 10);
}

function isSkuToken(token: string): string | null {
  const cleaned = token.replace(/`/g, "").trim();
  return /^SKU-[A-Z]{3}-\d{3}$/.test(cleaned) ? cleaned : null;
}

function renderInline(
  text: string,
  onInspectOrder: (orderId: number) => void,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(INLINE_TOKEN_REGEX.source, "g");

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const orderId = extractOrderId(token);
    const sku = isSkuToken(token);

    if (orderId !== null) {
      nodes.push(
        <button
          key={`${keyPrefix}-ord-${match.index}`}
          type="button"
          dir="ltr"
          onClick={() => onInspectOrder(orderId)}
          className="mx-0.5 inline-flex items-center gap-0.5 border border-hairline bg-subtle px-1.5 py-0.2 font-mono text-[11px] font-medium tabular-nums text-ink transition-colors hover:border-ink hover:bg-invert hover:text-invert-fg"
        >
          <span>#{orderId}</span>
          <ArrowUpRight className="h-2.5 w-2.5 opacity-75" />
        </button>
      );
    } else if (sku !== null) {
      nodes.push(
        <span
          key={`${keyPrefix}-sku-${match.index}`}
          dir="ltr"
          className="mx-0.5 inline-block border border-hairline bg-subtle px-1.5 py-0.2 font-mono text-[11px] font-medium text-ink"
        >
          {sku}
        </span>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${match.index}`}
          className="font-semibold text-ink"
        >
          {renderInline(inner, onInspectOrder, `${keyPrefix}-bi-${match.index}`)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${match.index}`}
          dir="ltr"
          className="mx-0.5 border border-hairline bg-subtle px-1 py-0.2 font-mono text-[11px] text-ink"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      token.startsWith("*") &&
      token.endsWith("*") &&
      !token.startsWith("**")
    ) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={`${keyPrefix}-em-${match.index}`} className="italic text-ink-muted">
          {renderInline(inner, onInspectOrder, `${keyPrefix}-emi-${match.index}`)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{2,}:?$/.test(cell))
  );
}

export function RichAnswer({ content, onInspectOrder }: RichAnswerProps) {
  const isRtl = containsArabic(content);
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 1. Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          dir="ltr"
          className="overflow-x-auto border border-hairline bg-subtle p-3 font-mono text-[11px] leading-relaxed text-ink"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // 2. Markdown Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes("|") &&
        lines[i].trim() !== ""
      ) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto border border-hairline bg-canvas"
        >
          <table className="w-full border-collapse text-[11px]">
            <thead className="border-b border-hairline bg-subtle font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-2.5 py-2 font-medium ${
                      isRtl ? "text-right" : "text-left"
                    }`}
                  >
                    {renderInline(h, onInspectOrder, `th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {rows.map((cells, rIdx) => (
                <tr key={rIdx} className="hover:bg-hover/50">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-2.5 py-2 align-top text-ink-secondary tabular-nums"
                    >
                      {renderInline(
                        cells[cIdx] ?? "",
                        onInspectOrder,
                        `td-${i}-${rIdx}-${cIdx}`
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 3. Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const titleText = headingMatch[2];
      blocks.push(
        <h3
          key={`h-${i}`}
          className="mt-3 first:mt-0 text-xs font-semibold tracking-tight text-ink"
        >
          {renderInline(titleText, onInspectOrder, `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // 4. Unordered or Ordered List
    if (/^([-*•]|\d+\.)\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^([-*•]|\d+\.)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*•]|\d+\.)\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className={`space-y-1.5 text-xs leading-relaxed text-ink-secondary ${
            isRtl ? "pr-4" : "pl-4"
          } list-disc`}
        >
          {items.map((itemText, idx) => (
            <li key={idx}>
              {renderInline(itemText, onInspectOrder, `li-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 5. Horizontal Rule
    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="border-hairline" />);
      i += 1;
      continue;
    }

    // 6. Standard Paragraph
    blocks.push(
      <p
        key={`p-${i}`}
        className="text-xs leading-relaxed text-ink-secondary"
      >
        {renderInline(trimmed, onInspectOrder, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className={`space-y-2.5 ${isRtl ? "text-right" : "text-left"}`}
    >
      {blocks}
    </div>
  );
}
