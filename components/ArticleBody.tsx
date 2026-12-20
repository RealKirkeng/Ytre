import React from 'react';
import { ArticleInlineImage } from '@/components/ArticleInlineImage';

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
    const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[\s\S]+?\*\*|<u>[\s\S]+?<\/u>|\*[^*\n]+\*)/g;
    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let idx = 0;

    while ((match = tokenRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            nodes.push(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const key = `${keyPrefix}-${idx++}`;

        const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (linkMatch) {
            const [, label, href] = linkMatch;
            if (/^https?:\/\//i.test(href)) {
                nodes.push(
                    <a
                        key={key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-fjord underline underline-offset-2 hover:text-fjord-dark transition-colors break-words"
                    >
                        {renderInlineFormatting(label, `${key}-l`)}
                    </a>
                );
            } else {
                nodes.push(label);
            }
        } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
            nodes.push(
                <strong key={key} className="font-bold text-ink">
                    {renderInlineFormatting(token.slice(2, -2), `${key}-b`)}
                </strong>
            );
        } else if (token.startsWith('<u>') && token.endsWith('</u>') && token.length > 7) {
            nodes.push(
                <u key={key} className="underline underline-offset-2">
                    {renderInlineFormatting(token.slice(3, -4), `${key}-u`)}
                </u>
            );
        } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
            nodes.push(
                <em key={key} className="italic">
                    {renderInlineFormatting(token.slice(1, -1), `${key}-i`)}
                </em>
            );
        } else {
            nodes.push(token);
        }

        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
        nodes.push(text.slice(lastIndex));
    }

    return nodes;
}

function renderWithLineBreaks(text: string, keyPrefix: string): React.ReactNode[] {
    const lines = text.split('\n');
    const out: React.ReactNode[] = [];
    lines.forEach((line, idx) => {
        if (idx > 0) out.push(<br key={`${keyPrefix}-br-${idx}`} />);
        out.push(...renderInlineFormatting(line, `${keyPrefix}-ln-${idx}`));
    });
    return out;
}

export function ArticleBody({ content }: { content: string }) {
    if (!content) return null;

    const blocks = content.replace(/\r\n/g, '\n').split(/\n\n+/).filter(Boolean);

    return (
        <>
            {blocks.map((block, i) => {
                const trimmed = block.trim();
                if (!trimmed) return null;

                if (trimmed.startsWith(':::image:') && trimmed.endsWith(':::')) {
                    try {
                        const data = JSON.parse(trimmed.slice(9, -3));
                        return <ArticleInlineImage key={i} {...data} />;
                    } catch {
                        return null;
                    }
                }

                if (/^---+$/.test(trimmed)) {
                    return <hr key={i} className="my-8 border-t border-sand-dark/50 clear-both" />;
                }

                if (trimmed.startsWith('## ')) {
                    return (
                        <h2 key={i} className="font-display text-2xl font-bold text-ink mt-10 mb-4">
                            {renderInlineFormatting(trimmed.slice(3), `h2-${i}`)}
                        </h2>
                    );
                }

                if (trimmed.startsWith('### ')) {
                    return (
                        <h3 key={i} className="font-display text-xl font-semibold text-ink mt-8 mb-3">
                            {renderInlineFormatting(trimmed.slice(4), `h3-${i}`)}
                        </h3>
                    );
                }

                const lines = trimmed.split('\n').filter(Boolean);

                if (lines.every(line => /^>\s?/.test(line))) {
                    const quoteText = lines.map(line => line.replace(/^>\s?/, '')).join('\n');
                    return (
                        <blockquote key={i} className="border-l-4 border-fjord/40 pl-5 italic text-ink-400 my-6">
                            {renderWithLineBreaks(quoteText, `bq-${i}`)}
                        </blockquote>
                    );
                }

                if (lines.every(line => /^[-*]\s+/.test(line))) {
                    return (
                        <ul key={i} className="list-disc pl-6 space-y-2 mb-6 text-ink-500 text-[1.06rem] leading-[1.8]">
                            {lines.map((line, idx) => (
                                <li key={idx}>{renderInlineFormatting(line.replace(/^[-*]\s+/, ''), `ul-${i}-${idx}`)}</li>
                            ))}
                        </ul>
                    );
                }

                if (lines.every(line => /^\d+\.\s+/.test(line))) {
                    return (
                        <ol key={i} className="list-decimal pl-6 space-y-2 mb-6 text-ink-500 text-[1.06rem] leading-[1.8]">
                            {lines.map((line, idx) => (
                                <li key={idx}>{renderInlineFormatting(line.replace(/^\d+\.\s+/, ''), `ol-${i}-${idx}`)}</li>
                            ))}
                        </ol>
                    );
                }

                return (
                    <p key={i} className="text-ink-500 leading-[1.9] mb-6 text-[1.09rem]">
                        {renderWithLineBreaks(trimmed, `p-${i}`)}
                    </p>
                );
            })}
            <div className="clear-both" />
        </>
    );
}
