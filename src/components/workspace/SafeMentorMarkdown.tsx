'use client';

import { Fragment, type ReactNode } from 'react';

import { parseInlineTokens } from '@/lib/ai/safe-markdown-parser';

export interface SafeMentorMarkdownProps {
  text: string;
  className?: string;
}

function renderInlineFormatting(line: string, keyPrefix: string): ReactNode[] {
  const tokens = parseInlineTokens(line);

  return tokens.map((token, idx) => {
    if (token.type === 'code') {
      return (
        <code
          key={`${keyPrefix}-code-${idx}`}
          className="rounded bg-[#E2E8F0]/80 px-1.5 py-0.5 font-mono text-[12px] text-[#0F172A]"
        >
          {token.text}
        </code>
      );
    }

    if (token.type === 'math') {
      return (
        <span
          key={`${keyPrefix}-math-${idx}`}
          className="font-mono text-[0.95em]"
        >
          {token.segments.map((seg, segIdx) => {
            if (seg.kind === 'sup') {
              return (
                <sup key={`${keyPrefix}-math-${idx}-sup-${segIdx}`}>
                  {seg.value}
                </sup>
              );
            }
            if (seg.kind === 'sub') {
              return (
                <sub key={`${keyPrefix}-math-${idx}-sub-${segIdx}`}>
                  {seg.value}
                </sub>
              );
            }
            return (
              <Fragment key={`${keyPrefix}-math-${idx}-txt-${segIdx}`}>
                {seg.value}
              </Fragment>
            );
          })}
        </span>
      );
    }

    if (token.type === 'bold') {
      return (
        <strong
          key={`${keyPrefix}-bold-${idx}`}
          className="font-semibold text-[#0F172A]"
        >
          {token.text}
        </strong>
      );
    }

    if (token.type === 'italic') {
      return (
        <em key={`${keyPrefix}-italic-${idx}`} className="italic">
          {token.text}
        </em>
      );
    }

    return <Fragment key={`${keyPrefix}-text-${idx}`}>{token.text}</Fragment>;
  });
}

type ParsedBlock =
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; lines: string[] };

const BULLET_LINE_REGEX = /^\s*[-*]\s+(.+)$/;
const ORDERED_LINE_REGEX = /^\s*\d+\.\s+(.+)$/;

function parseMarkdownBlocks(rawText: string): ParsedBlock[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const rawParagraphs = normalized.split(/\n{2,}/);
  const blocks: ParsedBlock[] = [];

  for (const rawParagraph of rawParagraphs) {
    const lines = rawParagraph
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0);

    if (lines.length === 0) {
      continue;
    }

    let currentBlock: ParsedBlock | null = null;

    const flushCurrent = () => {
      if (currentBlock !== null) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
    };

    for (const line of lines) {
      const bulletMatch = BULLET_LINE_REGEX.exec(line);
      if (bulletMatch) {
        if (currentBlock?.type === 'ul') {
          currentBlock.items.push(bulletMatch[1]);
        } else {
          flushCurrent();
          currentBlock = { type: 'ul', items: [bulletMatch[1]] };
        }
        continue;
      }

      const orderedMatch = ORDERED_LINE_REGEX.exec(line);
      if (orderedMatch) {
        if (currentBlock?.type === 'ol') {
          currentBlock.items.push(orderedMatch[1]);
        } else {
          flushCurrent();
          currentBlock = { type: 'ol', items: [orderedMatch[1]] };
        }
        continue;
      }

      if (currentBlock?.type === 'paragraph') {
        currentBlock.lines.push(line);
      } else {
        flushCurrent();
        currentBlock = { type: 'paragraph', lines: [line] };
      }
    }

    flushCurrent();
  }

  return blocks;
}

/**
 * Merender teks markdown ringan dari AI Mentor menggunakan pure React nodes
 * (tanpa dangerouslySetInnerHTML, 100% aman dari XSS).
 */
export function SafeMentorMarkdown({
  text,
  className = 'space-y-2.5 text-[13.5px] leading-relaxed text-[#0F172A]',
}: SafeMentorMarkdownProps) {
  const blocks = parseMarkdownBlocks(text);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={className}>
      {blocks.map((block, blockIdx) => {
        if (block.type === 'ul') {
          return (
            <ul
              key={`ul-${blockIdx}`}
              className="list-disc space-y-1 pl-5 text-[#0F172A]"
            >
              {block.items.map((item, itemIdx) => (
                <li key={`ul-${blockIdx}-${itemIdx}`}>
                  {renderInlineFormatting(item, `ul-${blockIdx}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol
              key={`ol-${blockIdx}`}
              className="list-decimal space-y-1 pl-5 text-[#0F172A]"
            >
              {block.items.map((item, itemIdx) => (
                <li key={`ol-${blockIdx}-${itemIdx}`}>
                  {renderInlineFormatting(item, `ol-${blockIdx}-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={`p-${blockIdx}`}>
            {block.lines.map((line, lineIdx) => (
              <Fragment key={`p-${blockIdx}-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineFormatting(line, `p-${blockIdx}-${lineIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
