import { Fragment, useState, type ReactNode } from 'react';
import { sanitizeHttpUrl } from '../../utils/url';
import { parseMarkdownBlocks } from '../../utils/markdown';
import { openExternalSafe } from '../../utils/desktop';

function renderSafeLink(label: string, rawUrl: string, key: string): ReactNode {
  const safeUrl = sanitizeHttpUrl(rawUrl);
  if (!safeUrl) {
    return <span key={key}>{label}</span>;
  }
  return (
    <a
      key={key}
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.preventDefault();
        void openExternalSafe(safeUrl);
      }}
      className="text-[var(--accent)] underline decoration-[var(--accent)]/40 hover:decoration-[var(--accent)] underline-offset-2 break-all"
    >
      {label}
    </a>
  );
}

/** Render inline Markdown tokens safely into React nodes. */
function renderInline(text: string, keyPrefix = 'in'): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(`[^`\n]+`)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*|__([^_]+)__)|(~~([^~]+)~~)|(\*([^*\n]+)\*|_([^_\n]+)_)|(https?:\/\/[^\s<>"')\]]+)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (match[1]) {
      nodes.push(
        <code key={key} className="md-inline-code">
          {match[1].slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      nodes.push(renderSafeLink(match[3], match[4], key));
    } else if (match[5]) {
      const inner = match[6] ?? match[7] ?? '';
      nodes.push(<strong key={key}>{renderInline(inner, key)}</strong>);
    } else if (match[8]) {
      nodes.push(<del key={key}>{renderInline(match[9], key)}</del>);
    } else if (match[10]) {
      const inner = match[11] ?? match[12] ?? '';
      nodes.push(<em key={key}>{renderInline(inner, key)}</em>);
    } else if (match[13]) {
      nodes.push(renderSafeLink(match[13], match[13], key));
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="md-code-block my-2 rounded-[var(--radius-sm)] overflow-hidden border border-default">
      <div className="flex items-center justify-between px-3 py-1 text-[11px] border-b border-default bg-[var(--surface-muted)]">
        <span className="font-mono text-tertiary lowercase">{lang || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] text-secondary hover:text-primary transition-colors"
        >
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre className="p-2.5 overflow-x-auto text-[12px] leading-relaxed font-mono m-0">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface MarkdownContentProps {
  content: string;
  isStreaming?: boolean;
}

export default function MarkdownContent({ content, isStreaming }: MarkdownContentProps) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="markdown-body text-[13px] leading-[1.65] break-words">
      {blocks.map((block, idx) => {
        const key = `b-${idx}`;
        switch (block.type) {
          case 'code':
            return <CodeBlock key={key} lang={block.lang} code={block.code} />;
          case 'hr':
            return <hr key={key} className="my-2.5 border-default" />;
          case 'heading': {
            const sizeClass =
              block.level === 1
                ? 'text-base font-bold mt-2.5 mb-1'
                : block.level === 2
                  ? 'text-sm font-semibold mt-2.5 mb-1'
                  : 'text-xs font-semibold mt-2 mb-0.5';
            return (
              <div key={key} className={sizeClass} role="heading" aria-level={block.level}>
                {renderInline(block.text, key)}
              </div>
            );
          }
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="my-1.5 pl-3 border-l-2 border-[var(--accent)] text-secondary space-y-1"
              >
                {block.lines.map((line, li) => (
                  <p key={`${key}-${li}`}>{renderInline(line, `${key}-${li}`)}</p>
                ))}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={key} className="my-1.5 pl-4 list-disc space-y-0.5">
                {block.items.map((item, li) => (
                  <li key={`${key}-${li}`}>{renderInline(item, `${key}-${li}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="my-1.5 pl-4 list-decimal space-y-0.5">
                {block.items.map((item, li) => (
                  <li key={`${key}-${li}`}>{renderInline(item, `${key}-${li}`)}</li>
                ))}
              </ol>
            );
          case 'table':
            return (
              <div key={key} className="my-2 overflow-x-auto rounded-[var(--radius-sm)] border border-default">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[var(--surface-muted)]">
                      {block.headers.map((h, hi) => (
                        <th key={`${key}-h-${hi}`} className="text-left px-2.5 py-1.5 font-semibold border-b border-default">
                          {renderInline(h, `${key}-h-${hi}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, ri) => (
                      <tr key={`${key}-r-${ri}`} className="border-b last:border-b-0 border-default">
                        {block.headers.map((_, ci) => (
                          <td key={`${key}-c-${ri}-${ci}`} className="px-2.5 py-1.5 align-top">
                            {renderInline(row[ci] ?? '', `${key}-c-${ri}-${ci}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'paragraph': {
            const pLines = block.text.split('\n');
            const isLast = idx === blocks.length - 1;
            return (
              <p key={key} className="my-1 first:mt-0 last:mb-0">
                {pLines.map((line, li) => (
                  <Fragment key={`${key}-l-${li}`}>
                    {li > 0 && <br />}
                    {renderInline(line, `${key}-l-${li}`)}
                  </Fragment>
                ))}
                {isLast && isStreaming && (
                  <span
                    className="inline-block w-[2px] h-[1.1em] ml-1 align-middle rounded-sm cursor-blink"
                    style={{ background: 'var(--accent)' }}
                  />
                )}
              </p>
            );
          }
        }
      })}
      {isStreaming && blocks.length > 0 && blocks[blocks.length - 1].type !== 'paragraph' && (
        <span
          className="inline-block w-[2px] h-[1.1em] mt-1 rounded-sm cursor-blink"
          style={{ background: 'var(--accent)' }}
        />
      )}
    </div>
  );
}
