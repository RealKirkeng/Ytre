'use client';

import { useState, useRef, useCallback, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
    PenLine, Eye, ArrowLeft, Loader2, ImagePlus, X,
    Bold, Italic, Underline, Heading2, Heading3, Quote,
    List, ListOrdered, Minus, Undo2, Redo2, RemoveFormatting,
    ChevronDown, Map, Users, Tag, BookOpen, Link2, Clock, Check,
    UserPlus, AlignLeft, AlignCenter, AlignRight, Maximize2,
    ImageIcon, CornerDownRight, Camera, Bot, Sparkles,
    SlidersHorizontal, FileText, Info, Save,
} from 'lucide-react';
import { NorwayMap, GeoFeature, GeoMode } from '@/components/NorwayMap';
import { type InlineImageData } from '@/components/ArticleInlineImage';
import { ArticleBody } from '@/components/ArticleBody';
import { AiDisclosureBadge, AiDisclosureNotice } from '@/components/AiDisclosureBanner';
import { compressImageFile } from '@/lib/image-utils';
import { useAuth } from '@/hooks/useAuth';
import {
    CATEGORIES,
    AUDIENCES,
    PERSPECTIVES,
    READING_LEVELS,
    ORGANIZATION_LEVELS,
    AI_DISCLOSURE_OPTIONS,
    type AiDisclosure,
    getAiDisclosureMeta,
    formatPhotoCredit,
} from '@/lib/constants';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';

// ─── Types ────────────────────────────────────────────────────────────────────
interface GeoRegion { level: GeoMode; id: string; name: string; }

interface ActiveFormats {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    h2: boolean;
    h3: boolean;
    blockquote: boolean;
    ul: boolean;
    ol: boolean;
}

const DEFAULT_AI_DISCLOSURE: AiDisclosure = { level: 'none' };

// ─── HTML <-> Markdown helpers (non-destructive) ──────────────────────────────
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value: string): string {
    return escapeHtml(value);
}

function renderInlineMarkdownToHtml(text: string): string {
    const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[\s\S]+?\*\*|<u>[\s\S]+?<\/u>|\*[^*\n]+\*)/g;
    let out = '';
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            out += escapeHtml(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (linkMatch) {
            const [, label, href] = linkMatch;
            if (/^https?:\/\//i.test(href)) {
                out += `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${renderInlineMarkdownToHtml(label)}</a>`;
            } else {
                out += escapeHtml(label);
            }
        } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
            out += `<strong>${renderInlineMarkdownToHtml(token.slice(2, -2))}</strong>`;
        } else if (token.startsWith('<u>') && token.endsWith('</u>') && token.length > 7) {
            out += `<u>${renderInlineMarkdownToHtml(token.slice(3, -4))}</u>`;
        } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
            out += `<em>${renderInlineMarkdownToHtml(token.slice(1, -1))}</em>`;
        } else {
            out += escapeHtml(token);
        }
        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
        out += escapeHtml(text.slice(lastIndex));
    }

    return out;
}

function parseFigureData(fig: Element): InlineImageData | null {
    const encoded = fig.getAttribute('data-image-encoded');
    if (encoded) {
        try {
            return JSON.parse(decodeURIComponent(encoded));
        } catch {
            // fall through
        }
    }
    const raw = fig.getAttribute('data-image');
    if (raw) {
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }
    return null;
}

function renderInlineImageHtml(data: InlineImageData): string {
    let sizeStyle = 'max-width: 520px;';
    if (data.size === 'small') sizeStyle = 'max-width: 280px;';
    else if (data.size === 'large' || data.align === 'full') sizeStyle = 'max-width: 100%; width: 100%;';

    let alignStyle = 'margin: 1.5rem auto; display: block; clear: both;';
    if (data.align === 'left') alignStyle = 'float: left; margin: 0.5rem 1.5rem 1rem 0; clear: left;';
    else if (data.align === 'right') alignStyle = 'float: right; margin: 0.5rem 0 1rem 1.5rem; clear: right;';
    else if (data.align === 'full') alignStyle = 'width: 100%; margin: 1.5rem 0; clear: both;';

    const cleanData: InlineImageData = {
        src: data.src,
        align: data.align || 'center',
        size: data.size || 'medium',
        ...(data.caption?.trim() ? { caption: data.caption.trim() } : {}),
        ...(data.photographer?.trim() ? { photographer: data.photographer.trim() } : {}),
        ...(data.alt?.trim() ? { alt: data.alt.trim() } : {}),
    };

    const encoded = encodeURIComponent(JSON.stringify(cleanData));
    const credit = formatPhotoCredit(cleanData.photographer);
    const captionHtml = (cleanData.caption || credit)
        ? `<figcaption style="font-size: 0.75rem; color: var(--text-muted); text-align: center; margin-top: 0.5rem; padding: 0 0.5rem; line-height: 1.5;">${
            cleanData.caption ? `<span style="font-style: italic;">${escapeHtml(cleanData.caption)}</span>` : ''
        }${
            cleanData.caption && credit ? '<span style="margin: 0 0.375rem; opacity: 0.5;">·</span>' : ''
        }${
            credit ? `<span style="font-weight: 500; color: var(--text-dim);">${escapeHtml(credit)}</span>` : ''
        }</figcaption>`
        : '';

    const altText = cleanData.alt || cleanData.caption || credit || 'Artikkelbilde';

    return `<figure data-image-encoded="${encoded}" contenteditable="false" style="${alignStyle} ${sizeStyle}" class="inline-image-widget not-prose select-none my-4"><div class="relative rounded-2xl sm:rounded-3xl overflow-hidden shadow-md border border-sand-dark/40 bg-sand/40"><img src="${escapeAttr(cleanData.src)}" alt="${escapeAttr(altText)}" style="width: 100%; height: auto; max-height: 480px; object-fit: cover; display: block;" /><div class="inline-image-actions" style="position: absolute; top: 0.6rem; right: 0.6rem; display: flex; gap: 0.35rem;"><button type="button" data-image-action="edit" style="background: rgba(255,255,255,0.92); color: #1A1612; border: 1px solid rgba(26,22,18,0.12); border-radius: 9999px; padding: 0.25rem 0.65rem; font-size: 0.7rem; font-weight: 600; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.12);">Rediger</button><button type="button" data-image-action="delete" style="background: rgba(255,255,255,0.92); color: #b91c1c; border: 1px solid rgba(185,28,28,0.18); border-radius: 9999px; padding: 0.25rem 0.65rem; font-size: 0.7rem; font-weight: 600; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.12);">Fjern</button></div></div>${captionHtml}</figure>`;
}

function contentToHtml(content: string): string {
    if (!content) return '';
    return content.replace(/\r\n/g, '\n').split(/\n\n+/).filter(Boolean).map(block => {
        const trimmed = block.trim();
        if (!trimmed) return '';
        if (trimmed.startsWith(':::image:') && trimmed.endsWith(':::')) {
            try {
                const data = JSON.parse(trimmed.slice(9, -3));
                return renderInlineImageHtml(data);
            } catch {
                return `<p>${escapeHtml(trimmed)}</p>`;
            }
        }
        if (/^---+$/.test(trimmed)) {
            return '<hr />';
        }
        if (trimmed.startsWith('## ')) {
            return `<h2>${renderInlineMarkdownToHtml(trimmed.slice(3))}</h2>`;
        }
        if (trimmed.startsWith('### ')) {
            return `<h3>${renderInlineMarkdownToHtml(trimmed.slice(4))}</h3>`;
        }
        const lines = trimmed.split('\n').filter(Boolean);
        if (lines.every(line => /^>\s?/.test(line))) {
            const quoteBody = lines.map(line => renderInlineMarkdownToHtml(line.replace(/^>\s?/, ''))).join('<br/>');
            return `<blockquote>${quoteBody}</blockquote>`;
        }
        if (lines.every(line => /^[-*]\s+/.test(line))) {
            return `<ul>${lines.map(line => `<li>${renderInlineMarkdownToHtml(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
        }
        if (lines.every(line => /^\d+\.\s+/.test(line))) {
            return `<ol>${lines.map(line => `<li>${renderInlineMarkdownToHtml(line.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>`;
        }
        return `<p>${lines.map(line => renderInlineMarkdownToHtml(line)).join('<br/>')}</p>`;
    }).join('');
}

function serializeInlineNode(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
        return (node.textContent || '').replace(/\u00a0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';
    if (tag === 'figure' && (el.hasAttribute('data-image-encoded') || el.hasAttribute('data-image'))) {
        return '';
    }

    const inner = Array.from(el.childNodes).map(serializeInlineNode).join('');
    if (!inner) return '';

    if (tag === 'strong' || tag === 'b') {
        const leading = inner.match(/^\s*/)?.[0] || '';
        const trailing = inner.match(/\s*$/)?.[0] || '';
        const core = inner.trim();
        return core ? `${leading}**${core}**${trailing}` : inner;
    }
    if (tag === 'em' || tag === 'i') {
        const leading = inner.match(/^\s*/)?.[0] || '';
        const trailing = inner.match(/\s*$/)?.[0] || '';
        const core = inner.trim();
        return core ? `${leading}*${core}*${trailing}` : inner;
    }
    if (tag === 'u') {
        const leading = inner.match(/^\s*/)?.[0] || '';
        const trailing = inner.match(/\s*$/)?.[0] || '';
        const core = inner.trim();
        return core ? `${leading}<u>${core}</u>${trailing}` : inner;
    }
    if (tag === 'a') {
        const href = el.getAttribute('href')?.trim() || '';
        if (/^https?:\/\//i.test(href)) {
            const label = inner.trim() || href;
            return `[${label}](${href})`;
        }
        return inner;
    }
    return inner;
}

function serializeBlockNodes(parent: Node, blocks: string[]): void {
    parent.childNodes.forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = (node.textContent || '').replace(/\u00a0/g, ' ').trim();
            if (text) blocks.push(text);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        if (tag === 'figure' && (el.hasAttribute('data-image-encoded') || el.hasAttribute('data-image'))) {
            const data = parseFigureData(el);
            if (data) blocks.push(`:::image:${JSON.stringify(data)}:::`);
            return;
        }

        if (tag === 'hr') {
            blocks.push('---');
            return;
        }

        // For div containers that wrap other block elements, recurse in DOM order first
        if (tag === 'div' && Array.from(el.children).some(c => /^(p|div|h2|h3|blockquote|ul|ol|hr|figure)$/i.test(c.tagName))) {
            serializeBlockNodes(el, blocks);
            return;
        }

        // Check if an inline wrapper/paragraph contains embedded figure widgets without mutating the live DOM
        const nestedFigures = Array.from(el.querySelectorAll('figure[data-image-encoded], figure[data-image]'));
        if (nestedFigures.length > 0 && tag !== 'figure') {
            nestedFigures.forEach(fig => {
                const data = parseFigureData(fig);
                if (data) blocks.push(`:::image:${JSON.stringify(data)}:::`);
            });
            const textWithoutFigures = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
            if (textWithoutFigures) blocks.push(textWithoutFigures);
            return;
        }

        if (tag === 'h2') {
            const text = Array.from(el.childNodes).map(serializeInlineNode).join('').replace(/\n+/g, ' ').trim();
            if (text) blocks.push(`## ${text}`);
            return;
        }
        if (tag === 'h3') {
            const text = Array.from(el.childNodes).map(serializeInlineNode).join('').replace(/\n+/g, ' ').trim();
            if (text) blocks.push(`### ${text}`);
            return;
        }
        if (tag === 'blockquote') {
            const text = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
            if (text) {
                const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
                if (lines.length) blocks.push(lines.map(l => `> ${l}`).join('\n'));
            }
            return;
        }
        if (tag === 'ul') {
            const items = Array.from(el.children)
                .filter(c => c.tagName.toLowerCase() === 'li')
                .map(li => Array.from(li.childNodes).map(serializeInlineNode).join('').replace(/\n+/g, ' ').trim())
                .filter(Boolean);
            if (items.length) blocks.push(items.map(item => `- ${item}`).join('\n'));
            return;
        }
        if (tag === 'ol') {
            const items = Array.from(el.children)
                .filter(c => c.tagName.toLowerCase() === 'li')
                .map(li => Array.from(li.childNodes).map(serializeInlineNode).join('').replace(/\n+/g, ' ').trim())
                .filter(Boolean);
            if (items.length) blocks.push(items.map((item, idx) => `${idx + 1}. ${item}`).join('\n'));
            return;
        }

        const text = Array.from(el.childNodes).map(serializeInlineNode).join('').replace(/\n{3,}/g, '\n\n').trim();
        if (text) blocks.push(text);
    });
}

function htmlToContent(container: HTMLElement): string {
    const blocks: string[] = [];
    serializeBlockNodes(container, blocks);
    return blocks.join('\n\n');
}

function normalizeUrl(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        return parsed.toString();
    } catch {
        return null;
    }
}

// ─── Toast ────────────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error';
function Toast({ message, type, onClose }: { message: string; type: ToastType; onClose: () => void }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl shadow-xl text-sm font-medium ${type === 'success' ? 'bg-green-600' : 'bg-red-500'} text-white`}
        >
            {type === 'success' ? '✅' : '❌'} {message}
            <button onClick={onClose} className="opacity-70 hover:opacity-100 ml-1"><X className="w-4 h-4" /></button>
        </motion.div>
    );
}

// ─── Dropdown Panel ────────────────────────────────────────────────────────────
function DropdownPanel({
    icon: Icon, label, badge, highlight = false, children,
}: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    badge?: string | number;
    highlight?: boolean;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium border transition-all ${
                    open || badge || highlight
                        ? 'border-fjord/50 bg-fjord/10 text-ink'
                        : 'border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/30 bg-white'
                }`}
            >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[160px] truncate">{label}</span>
                {badge ? (
                    <span className="bg-fjord text-white text-xs rounded-full px-1.5 py-0.5 leading-none font-bold">{badge}</span>
                ) : (
                    <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                )}
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.12 }}
                        className="absolute top-full mt-1.5 left-0 z-50 min-w-[270px] sm:min-w-[300px] max-w-[calc(100vw-2.5rem)] rounded-2xl border shadow-2xl overflow-hidden"
                        style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
                    >
                        {children}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

// ─── AI Disclosure Dropdown (EU AI Act art. 50) ───────────────────────────────
function AiDisclosureDropdown({
    disclosure,
    setDisclosure,
}: {
    disclosure: AiDisclosure;
    setDisclosure: React.Dispatch<React.SetStateAction<AiDisclosure>>;
}) {
    const activeMeta = getAiDisclosureMeta(disclosure.level);
    const hasAi = disclosure.level !== 'none';
    const Icon = disclosure.level === 'proofread' ? Sparkles : Bot;

    return (
        <DropdownPanel
            icon={Icon}
            label={hasAi && activeMeta ? activeMeta.shortLabel : 'AI-merking'}
            badge={hasAi ? 'EU' : undefined}
            highlight={hasAi}
        >
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-fjord" />
                    <span>AI-deklarasjon (EU AI Act art. 50)</span>
                </p>
                <p className="text-[11px] text-ink-300 mt-0.5 leading-snug">
                    Oppgi ærlig om kunstig intelligens er brukt i arbeidet med artikkelen.
                </p>
            </div>
            <div className="p-2 flex flex-col gap-1 max-h-[340px] overflow-y-auto">
                {AI_DISCLOSURE_OPTIONS.map(opt => {
                    const selected = disclosure.level === opt.id;
                    return (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                                setDisclosure(prev => ({
                                    level: opt.id,
                                    tool: opt.id === 'none' ? undefined : prev.tool,
                                    note: opt.id === 'none' ? undefined : prev.note,
                                    humanReviewed: opt.id === 'none' ? false : prev.humanReviewed,
                                }))
                            }
                            className={`px-3 py-2.5 rounded-xl text-left border transition-all ${
                                selected
                                    ? 'bg-fjord/10 border-fjord/50 text-ink'
                                    : 'border-transparent text-ink-500 hover:bg-sand/70'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-ink">{opt.label}</span>
                                {selected && <Check className="w-3.5 h-3.5 text-fjord shrink-0" />}
                            </div>
                            <p className="text-[11px] text-ink-300 mt-0.5 leading-snug">{opt.description}</p>
                        </button>
                    );
                })}

                {hasAi && (
                    <div className="mt-1 pt-2.5 px-2 pb-1 border-t border-sand-dark/20 space-y-2.5">
                        <div>
                            <label className="block text-[10px] font-bold text-ink-300 uppercase tracking-wider mb-1">
                                AI-verktøy (valgfritt)
                            </label>
                            <input
                                type="text"
                                value={disclosure.tool || ''}
                                onChange={e => setDisclosure(prev => ({ ...prev, tool: e.target.value }))}
                                maxLength={80}
                                placeholder="F.eks. ChatGPT, Claude, Gemini…"
                                className="w-full text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink"
                            />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-ink-300 uppercase tracking-wider mb-1">
                                Hvordan ble AI brukt? (valgfritt)
                            </label>
                            <input
                                type="text"
                                value={disclosure.note || ''}
                                onChange={e => setDisclosure(prev => ({ ...prev, note: e.target.value }))}
                                maxLength={200}
                                placeholder="F.eks. rettskriving, disposisjon, oversettelse…"
                                className="w-full text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink"
                            />
                        </div>
                        <label className="flex items-start gap-2 cursor-pointer pt-0.5">
                            <input
                                type="checkbox"
                                checked={Boolean(disclosure.humanReviewed)}
                                onChange={e => setDisclosure(prev => ({ ...prev, humanReviewed: e.target.checked }))}
                                className="mt-0.5 accent-fjord"
                            />
                            <span className="text-[11px] text-ink-400 leading-snug">
                                Jeg har gjennomgått, faktasjekket og står ansvarlig for teksten (EU AI Act art. 50).
                            </span>
                        </label>
                        <p className="flex items-start gap-1.5 text-[10px] text-ink-300 leading-snug pt-1">
                            <Info className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>Merkingen vises tydelig øverst i den publiserte artikkelen for leserne.</span>
                        </p>
                    </div>
                )}
            </div>
        </DropdownPanel>
    );
}

// ─── Map Dropdown ──────────────────────────────────────────────────────────────
function MapDropdown({ regions, setRegions }: {
    regions: GeoRegion[];
    setRegions: React.Dispatch<React.SetStateAction<GeoRegion[]>>;
}) {
    const [geoMode, setGeoMode] = useState<GeoMode>('fylke');
    const selectedIds = regions.filter(r => r.level === geoMode).map(r => r.id);

    const handleSelect = useCallback((f: GeoFeature) => {
        setRegions(prev => {
            const exists = prev.find(r => r.level === geoMode && r.id === f.id);
            return exists
                ? prev.filter(r => !(r.level === geoMode && r.id === f.id))
                : [...prev, { level: geoMode, id: f.id, name: f.name }];
        });
    }, [geoMode, setRegions]);

    return (
        <DropdownPanel icon={Map} label="Sted" badge={regions.length || undefined}>
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink mb-2">📍 Geografisk rekkevidde</p>
                <p className="text-xs text-ink-300">Klikk på kartet for å velge område</p>
            </div>
            <div className="flex gap-2 px-3 pt-2.5">
                {(['fylke', 'kommune'] as GeoMode[]).map(m => (
                    <button key={m} type="button" onClick={() => setGeoMode(m)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${geoMode === m ? 'btn-universal' : 'bg-sand text-ink-400 hover:text-ink'}`}>
                        {m === 'fylke' ? 'Fylke' : 'Kommune'}
                    </button>
                ))}
            </div>
            <div className="px-3 pb-1 pt-2 max-h-80 overflow-auto">
                <NorwayMap mode={geoMode} selected={selectedIds} onSelect={handleSelect} />
            </div>
            {regions.length > 0 && (
                <div className="px-3 py-2 border-t border-sand-dark/20 flex flex-wrap gap-1.5">
                    {regions.map(r => (
                        <span key={`${r.level}-${r.id}`}
                            className="inline-flex items-center gap-1 bg-fjord/10 text-fjord-dark text-xs font-medium px-2.5 py-1 rounded-full">
                            {r.name}
                            <button type="button" onClick={() => setRegions(p => p.filter(x => !(x.level === r.level && x.id === r.id)))}
                                className="hover:text-red-400 transition-colors"><X className="w-2.5 h-2.5" /></button>
                        </span>
                    ))}
                    <button type="button" onClick={() => setRegions([])} className="text-xs text-ink-300 hover:text-red-400 underline transition-colors ml-auto">Fjern alle</button>
                </div>
            )}
        </DropdownPanel>
    );
}

// ─── Audience Dropdown ────────────────────────────────────────────────────────
function AudienceDropdown({ audience, setAudience }: { audience: string[]; setAudience: (v: string[]) => void }) {
    const toggle = (id: string) =>
        setAudience(audience.includes(id) ? audience.filter(a => a !== id) : [...audience, id]);
    return (
        <DropdownPanel icon={Users} label="Målgruppe" badge={audience.length || undefined}>
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink">👥 Hvem skriver du for?</p>
                <p className="text-xs text-ink-300 mt-0.5">Velg én eller flere målgrupper</p>
            </div>
            <div className="p-2 flex flex-col gap-0.5">
                {AUDIENCES.map(a => (
                    <button key={a.id} type="button" onClick={() => toggle(a.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-left transition-all ${audience.includes(a.id) ? 'bg-fjord/10 text-ink font-semibold' : 'text-ink-500 hover:bg-sand'
                            }`}>
                        <span className={`w-3.5 h-3.5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-all ${audience.includes(a.id) ? 'bg-fjord border-fjord' : 'border-sand-dark/60'
                            }`}>
                            {audience.includes(a.id) && <span className="text-white text-[8px] font-bold">✓</span>}
                        </span>
                        {a.label}
                    </button>
                ))}
            </div>
        </DropdownPanel>
    );
}

// ─── Angle Dropdown ───────────────────────────────────────────────────────────
function AngleDropdown({ angle, setAngle }: { angle: string; setAngle: (v: string) => void }) {
    return (
        <DropdownPanel icon={Tag} label={angle || 'Vinkel'} badge={angle ? '1' : undefined}>
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink">🎯 Artikkelvinkel</p>
                <p className="text-xs text-ink-300 mt-0.5">Hva er din tilnærming til temaet?</p>
            </div>
            <div className="p-2 flex flex-col gap-0.5">
                {PERSPECTIVES.map(p => (
                    <button key={p} type="button" onClick={() => setAngle(angle === p ? '' : p)}
                        className={`px-3 py-2 rounded-xl text-sm text-left transition-all ${angle === p ? 'bg-fjord/10 text-ink font-semibold' : 'text-ink-500 hover:bg-sand'
                            }`}>{p}</button>
                ))}
            </div>
        </DropdownPanel>
    );
}

// ─── Reading Level Dropdown ───────────────────────────────────────────────────
function ReadingLevelDropdown({ level, setLevel }: { level: string; setLevel: (v: string) => void }) {
    return (
        <DropdownPanel icon={BookOpen} label={READING_LEVELS.find(r => r.id === level)?.label || 'Nivå'} badge={level ? '✓' : undefined}>
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink">📖 Lesernivå</p>
                <p className="text-xs text-ink-300 mt-0.5">Tilpass teksten din til målgruppen</p>
            </div>
            <div className="p-2 flex flex-col gap-0.5">
                {READING_LEVELS.map(r => (
                    <button key={r.id} type="button" onClick={() => setLevel(level === r.id ? '' : r.id)}
                        className={`px-3 py-2 rounded-xl text-sm text-left transition-all ${level === r.id ? 'bg-fjord/10 text-ink font-semibold' : 'text-ink-500 hover:bg-sand'
                            }`}>{r.label}</button>
                ))}
            </div>
        </DropdownPanel>
    );
}

// ─── Sources Dropdown ─────────────────────────────────────────────────────────
function SourcesDropdown({ sources, setSources }: { sources: string[]; setSources: (v: string[]) => void }) {
    const [input, setInput] = useState('');
    const add = () => {
        const v = input.trim();
        if (!v || sources.includes(v)) return;
        setSources([...sources, v]);
        setInput('');
    };
    return (
        <DropdownPanel icon={Link2} label="Kilder" badge={sources.length || undefined}>
            <div className="p-3 border-b border-sand-dark/20">
                <p className="text-xs font-semibold text-ink">🔗 Kilder & referanser</p>
                <p className="text-xs text-ink-300 mt-0.5">Legg til lenker eller navnene på kildene dine</p>
            </div>
            <div className="p-3 flex flex-col gap-2">
                <div className="flex gap-2">
                    <input
                        value={input} onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())}
                        placeholder="URL eller kildenavn…"
                        className="flex-1 text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink"
                    />
                    <button type="button" onClick={add}
                        className="btn-universal px-3 py-2 rounded-lg text-xs font-semibold">
                        + Legg til
                    </button>
                </div>
                {sources.length > 0 && (
                    <div className="flex flex-col gap-1 max-h-32 overflow-auto">
                        {sources.map((s, i) => (
                            <div key={i} className="flex items-center gap-2 text-xs text-ink-400 bg-sand px-2.5 py-1.5 rounded-lg">
                                <span className="flex-1 truncate">{s}</span>
                                <button type="button" onClick={() => setSources(sources.filter((_, j) => j !== i))}
                                    className="hover:text-red-400 transition-colors flex-shrink-0"><X className="w-3 h-3" /></button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </DropdownPanel>
    );
}

// ─── Organization Dropdown ───────────────────────────────────────────────────
function OrganizationDropdown({ organization, setOrganization, position, setPosition, orgLevel, setOrgLevel }: {
    organization: string; setOrganization: (v: string) => void;
    position: string; setPosition: (v: string) => void;
    orgLevel: string; setOrgLevel: (v: string) => void;
}) {
    return (
        <DropdownPanel icon={Users} label={organization || 'Organisasjon'} badge={organization ? '✓' : undefined}>
            <div className="p-3 border-b border-sand-dark/20 text-ink">
                <p className="text-xs font-semibold">🏢 Organisasjonstilknytning</p>
                <p className="text-xs text-ink-300 mt-0.5">Skriver du på vegne av en organisasjon?</p>
            </div>
            <div className="p-4 space-y-4">
                <div>
                    <label className="block text-[10px] font-bold text-ink-300 uppercase tracking-widest mb-1.5">Organisasjon</label>
                    <input
                        type="text"
                        value={organization}
                        onChange={e => setOrganization(e.target.value)}
                        placeholder="f.eks. Unge Høyre, LO Elev…"
                        className="w-full text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink"
                    />
                </div>
                <div>
                    <label className="block text-[10px] font-bold text-ink-300 uppercase tracking-widest mb-1.5">Din stilling / rolle</label>
                    <input
                        type="text"
                        value={position}
                        onChange={e => setPosition(e.target.value)}
                        placeholder="f.eks. Nestleder, Medlem…"
                        className="w-full text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink"
                    />
                </div>
                <div>
                    <label className="block text-[10px] font-bold text-ink-300 uppercase tracking-widest mb-1.5">Type organisasjon</label>
                    <select
                        value={orgLevel}
                        onChange={e => setOrgLevel(e.target.value)}
                        className="w-full text-xs px-3 py-2 rounded-lg bg-sand border border-sand-dark/40 outline-none focus:border-fjord/50 text-ink appearance-none cursor-pointer"
                    >
                        <option value="">Ingen valgt (eller privatperson)</option>
                        {ORGANIZATION_LEVELS.map(ol => (
                            <option key={ol.id} value={ol.id}>{ol.label}</option>
                        ))}
                    </select>
                </div>
            </div>
        </DropdownPanel>
    );
}

// ─── Co-Authors Dropdown ───────────────────────────────────────────────────────
function CoAuthorsDropdown({ coAuthors, setCoAuthors }: { coAuthors: string[]; setCoAuthors: React.Dispatch<React.SetStateAction<string[]>> }) {
    const [name, setName] = useState('');
    const add = () => {
        const v = name.trim();
        if (!v || coAuthors.includes(v)) return;
        setCoAuthors(prev => [...prev, v]);
        setName('');
    };
    return (
        <DropdownPanel icon={UserPlus} label="Samarbeidspartnere" badge={coAuthors.length || undefined}>
            <div className="p-3 border-b border-sand-dark/20 text-ink">
                <p className="text-xs font-semibold">🤝 Samarbeidspartnere</p>
                <p className="text-xs text-ink-300 mt-0.5">Legg til medforfattere på innlegget</p>
            </div>
            <div className="p-3 space-y-3">
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())}
                        placeholder="Navn på medforfatter…"
                        className="flex-1 px-3 py-1.5 rounded-xl border border-sand-dark/50 text-xs bg-white text-ink placeholder-ink-300 outline-none focus:border-fjord"
                    />
                    <button
                        type="button"
                        onClick={add}
                        className="btn-universal px-3 py-1.5 rounded-xl text-xs font-semibold"
                    >
                        Legg til
                    </button>
                </div>

                {coAuthors.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {coAuthors.map((author, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-sand/60 border border-sand-dark/30 text-xs text-ink">
                                <span className="font-medium truncate">{author}</span>
                                <button
                                    type="button"
                                    onClick={() => setCoAuthors(prev => prev.filter((_, idx) => idx !== i))}
                                    className="text-ink-300 hover:text-red-500 transition-colors p-0.5"
                                    title="Fjern medforfatter"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <p className="text-[11px] text-ink-400 italic">
                    {coAuthors.length > 0
                        ? `Vises som «Ditt Navn +${coAuthors.length}» i feeden, og «Av Ditt Navn og ${coAuthors.join(', ')}» i artikkelen.`
                        : 'Medforfattere krediteres i feeden og øverst i artikkelen.'}
                </p>
            </div>
        </DropdownPanel>
    );
}

// ─── Inline Image Insertion / Edit Modal ──────────────────────────────────────
function InlineImageModal({
    open,
    initialData,
    onClose,
    onSave,
}: {
    open: boolean;
    initialData?: InlineImageData | null;
    onClose: () => void;
    onSave: (data: InlineImageData) => void;
}) {
    const [filePreview, setFilePreview] = useState<string | null>(null);
    const [urlInput, setUrlInput] = useState('');
    const [align, setAlign] = useState<'full' | 'left' | 'center' | 'right'>('center');
    const [size, setSize] = useState<'small' | 'medium' | 'large'>('medium');
    const [caption, setCaption] = useState('');
    const [photographer, setPhotographer] = useState('');
    const [alt, setAlt] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        if (initialData) {
            if (initialData.src.startsWith('data:')) {
                setFilePreview(initialData.src);
                setUrlInput('');
            } else {
                setFilePreview(null);
                setUrlInput(initialData.src);
            }
            setAlign(initialData.align || 'center');
            setSize(initialData.size || 'medium');
            setCaption(initialData.caption || '');
            setPhotographer(initialData.photographer || '');
            setAlt(initialData.alt || '');
        } else {
            setFilePreview(null);
            setUrlInput('');
            setAlign('center');
            setSize('medium');
            setCaption('');
            setPhotographer('');
            setAlt('');
        }
    }, [open, initialData]);

    const activeSrc = filePreview || urlInput.trim();
    const creditPreview = formatPhotoCredit(photographer);

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const compressed = await compressImageFile(file, 1600, 1600, 0.82);
            if (compressed) {
                setFilePreview(compressed);
                setUrlInput('');
            }
        } catch {
            const reader = new FileReader();
            reader.onload = ev => {
                setFilePreview(ev.target?.result as string);
                setUrlInput('');
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSave = () => {
        if (!activeSrc) return;
        onSave({
            src: activeSrc,
            align,
            size,
            caption: caption.trim() || undefined,
            photographer: photographer.trim() || undefined,
            alt: alt.trim() || undefined,
        });
        onClose();
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />
            <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="relative rounded-3xl border shadow-2xl p-5 sm:p-7 max-w-lg w-full max-h-[90vh] overflow-y-auto z-10 space-y-5"
                style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
            >
                <div className="flex items-center justify-between border-b border-sand-dark/20 pb-3">
                    <div className="flex items-center gap-2">
                        <ImageIcon className="w-5 h-5 text-fjord" />
                        <h3 className="font-display text-lg font-bold text-ink">
                            {initialData ? 'Rediger bilde i artikkelen' : 'Sett inn bilde i artikkelen'}
                        </h3>
                    </div>
                    <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-sand text-ink-300 hover:text-ink">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Upload or URL */}
                <div className="space-y-3">
                    <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider">Velg bilde</label>
                    {activeSrc ? (
                        <div className="relative rounded-2xl overflow-hidden border border-sand-dark/40 max-h-48 bg-sand/30 flex items-center justify-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={activeSrc} alt="Forhåndsvisning" className="w-full h-auto max-h-48 object-cover rounded-2xl" />
                            <button
                                type="button"
                                onClick={() => { setFilePreview(null); setUrlInput(''); if (fileRef.current) fileRef.current.value = ''; }}
                                className="absolute top-2 right-2 bg-white/90 hover:bg-white p-1.5 rounded-full shadow-sm text-ink transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <button
                                type="button"
                                onClick={() => fileRef.current?.click()}
                                className="w-full py-6 rounded-2xl border-2 border-dashed border-sand-dark/60 flex flex-col items-center justify-center gap-1.5 text-ink-400 hover:text-fjord hover:border-fjord/40 hover:bg-sand/30 transition-all"
                            >
                                <ImagePlus className="w-6 h-6 text-fjord" />
                                <span className="text-sm font-semibold text-ink">Last opp bilde fra enheten</span>
                                <span className="text-xs text-ink-300">JPG, PNG, WebP (maks 5 MB)</span>
                            </button>
                            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />

                            <div className="flex items-center gap-3 my-2 text-[11px] uppercase tracking-widest text-ink-300">
                                <span className="h-px flex-1 bg-sand-dark/40" />
                                <span>eller bilde-lenke</span>
                                <span className="h-px flex-1 bg-sand-dark/40" />
                            </div>

                            <input
                                type="url"
                                value={urlInput}
                                onChange={e => { setUrlInput(e.target.value); setFilePreview(null); }}
                                placeholder="Lim inn bilde-URL (https://...)"
                                className="w-full px-3.5 py-2 rounded-xl border border-sand-dark/50 text-xs text-ink bg-sand/30 outline-none focus:border-fjord"
                            />
                        </div>
                    )}
                </div>

                {/* Justering */}
                <div>
                    <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider mb-2">Posisjonering</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                            { id: 'full' as const, label: 'Kant-til-kant', icon: Maximize2 },
                            { id: 'left' as const, label: 'Venstre', icon: AlignLeft },
                            { id: 'center' as const, label: 'Midtstilt', icon: AlignCenter },
                            { id: 'right' as const, label: 'Høyre', icon: AlignRight },
                        ].map(item => {
                            const Icon = item.icon;
                            const isSel = align === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setAlign(item.id)}
                                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-xs font-medium transition-all ${isSel
                                        ? 'bg-fjord/10 border-fjord text-ink font-bold'
                                        : 'border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/40'}`}
                                >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Størrelse */}
                <div>
                    <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider mb-2">Størrelse</label>
                    <div className="grid grid-cols-3 gap-2">
                        {[
                            { id: 'small' as const, label: 'Liten (ca 260px)' },
                            { id: 'medium' as const, label: 'Medium (ca 480px)' },
                            { id: 'large' as const, label: 'Stor (Full bredde)' },
                        ].map(item => {
                            const isSel = size === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setSize(item.id)}
                                    className={`py-2 px-2 rounded-xl border text-xs font-medium text-center transition-all ${isSel
                                        ? 'bg-fjord/10 border-fjord text-ink font-bold'
                                        : 'border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/40'}`}
                                >
                                    {item.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Bildetekst & Fotograf */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider mb-1.5">
                            Bildetekst (valgfritt)
                        </label>
                        <input
                            type="text"
                            value={caption}
                            onChange={e => setCaption(e.target.value)}
                            placeholder="Kort tekst under bildet…"
                            className="w-full px-3.5 py-2 rounded-xl border border-sand-dark/50 text-xs text-ink bg-sand/30 outline-none focus:border-fjord"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                            <Camera className="w-3 h-3" />
                            <span>Fotograf / kreditering</span>
                        </label>
                        <input
                            type="text"
                            value={photographer}
                            onChange={e => setPhotographer(e.target.value)}
                            placeholder="F.eks. Ola Nordmann eller NTB"
                            className="w-full px-3.5 py-2 rounded-xl border border-sand-dark/50 text-xs text-ink bg-sand/30 outline-none focus:border-fjord"
                        />
                        {creditPreview && (
                            <p className="text-[11px] text-ink-300 mt-1">Vises som: <strong className="text-ink-400">{creditPreview}</strong></p>
                        )}
                    </div>
                </div>

                {/* Alt-tekst */}
                <div>
                    <label className="block text-xs font-bold text-ink-400 uppercase tracking-wider mb-1.5">
                        Alt-tekst hvis bildet ikke laster (valgfritt)
                    </label>
                    <input
                        type="text"
                        value={alt}
                        onChange={e => setAlt(e.target.value)}
                        placeholder="Kort beskrivelse for tilgjengelighet…"
                        className="w-full px-3.5 py-2 rounded-xl border border-sand-dark/50 text-xs text-ink bg-sand/30 outline-none focus:border-fjord"
                    />
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-sand-dark/20">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-xs font-semibold text-ink-400 hover:text-ink border border-sand-dark/40 hover:bg-sand/50 transition-colors"
                    >
                        Avbryt
                    </button>
                    <button
                        type="button"
                        disabled={!activeSrc}
                        onClick={handleSave}
                        className="btn-universal px-5 py-2 rounded-xl text-xs font-semibold active:scale-95 disabled:opacity-50"
                    >
                        {initialData ? 'Oppdater bilde' : 'Sett inn bilde'}
                    </button>
                </div>
            </motion.div>
        </div>
    );
}

function formatAuthors(author: string, coAuthors?: string[]): string {
    if (!coAuthors || coAuthors.length === 0) return author;
    const all = [author, ...coAuthors.filter(Boolean)];
    if (all.length === 1) return all[0];
    if (all.length === 2) return `Av ${all[0]} og ${all[1]}`;
    return `Av ${all.slice(0, -1).join(', ')} og ${all[all.length - 1]}`;
}

type ReplyStance = 'motinnlegg' | 'tilsvar' | 'stotte';
interface ReplyTarget {
    postId: string;
    slug: string;
    title: string;
    authorName: string;
    category?: string;
}

// ─── Main Page ────────────────────────────────────────────────────────────────
function SkrivPageContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const svarSlug = searchParams.get('svar');
    const redigerId = searchParams.get('rediger');
    const draftKey = redigerId
        ? `ytre_draft_edit_${redigerId}`
        : svarSlug
        ? `ytre_draft_reply_${svarSlug}`
        : 'ytre_draft_v1';
    const { user } = useAuth();
    const editorRef = useRef<HTMLDivElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const draftLoadedRef = useRef(false);
    const savedRangeRef = useRef<Range | null>(null);
    const editingFigureRef = useRef<HTMLElement | null>(null);
    const wasPreviewRef = useRef(false);
    const pendingHydrateRef = useRef<string | null>(null);
    const loadedPostIdRef = useRef<string | null>(null);

    const [editingPostId, setEditingPostId] = useState<string | null>(null);
    const [editingPostStatus, setEditingPostStatus] = useState<string | null>(null);
    const [loadingPost, setLoadingPost] = useState(Boolean(redigerId));
    const [loadError, setLoadError] = useState<string | null>(null);
    const [savingDraft, setSavingDraft] = useState(false);
    const [cloudSavedAt, setCloudSavedAt] = useState<string | null>(null);

    const [title, setTitle] = useState('');
    const [subtitle, setSubtitle] = useState('');
    const [content, setContent] = useState('');
    const [category, setCategory] = useState('');
    const [categoryOpen, setCategoryOpen] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);

    const [regions, setRegions] = useState<GeoRegion[]>([]);
    const [audience, setAudience] = useState<string[]>([]);
    const [angle, setAngle] = useState('');
    const [readingLevel, setReadingLevel] = useState('');
    const [sources, setSources] = useState<string[]>([]);
    const [organization, setOrganization] = useState('');
    const [position, setPosition] = useState('');
    const [orgLevel, setOrgLevel] = useState('');
    const [coAuthors, setCoAuthors] = useState<string[]>([]);
    const [aiDisclosure, setAiDisclosure] = useState<AiDisclosure>(DEFAULT_AI_DISCLOSURE);

    const [inlineImageModalOpen, setInlineImageModalOpen] = useState(false);
    const [editingImageData, setEditingImageData] = useState<InlineImageData | null>(null);

    const [linkBarOpen, setLinkBarOpen] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');
    const [linkText, setLinkText] = useState('');

    const [activeFormats, setActiveFormats] = useState<ActiveFormats>({
        bold: false, italic: false, underline: false,
        h2: false, h3: false, blockquote: false,
        ul: false, ol: false,
    });

    const [preview, setPreview] = useState(false);
    const [loading, setLoading] = useState(false);
    const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageCaption, setImageCaption] = useState('');
    const [photographer, setPhotographer] = useState('');
    const [imageAgreed, setImageAgreed] = useState(false);
    const [showImageRightsError, setShowImageRightsError] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [agreed, setAgreed] = useState(false);
    const [allowLicensing, setAllowLicensing] = useState(false);
    const [showModal, setShowModal] = useState(false);

    // Rebuttal / tilsvar state
    const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
    const [replyStance, setReplyStance] = useState<ReplyStance>('tilsvar');

    // Draft autosave indicator
    const [draftRestored, setDraftRestored] = useState(false);
    const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

    const showToast = (msg: string, type: ToastType) => {
        setToast({ message: msg, type });
        setTimeout(() => setToast(null), 4000);
    };

    const saveSelection = () => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
    };

    const restoreSelection = () => {
        const range = savedRangeRef.current;
        if (!range || !editorRef.current) return false;
        editorRef.current.focus();
        const sel = window.getSelection();
        if (!sel) return false;
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
    };

    const refreshActiveFormats = useCallback(() => {
        if (!editorRef.current) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !editorRef.current.contains(sel.anchorNode)) return;
        try {
            let blockTag = '';
            let node: Node | null = sel.anchorNode;
            while (node && node !== editorRef.current) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const tag = (node as HTMLElement).tagName.toLowerCase();
                    if (tag === 'h2' || tag === 'h3' || tag === 'blockquote') {
                        blockTag = tag;
                        break;
                    }
                }
                node = node.parentNode;
            }
            setActiveFormats({
                bold: document.queryCommandState('bold'),
                italic: document.queryCommandState('italic'),
                underline: document.queryCommandState('underline'),
                h2: blockTag === 'h2',
                h3: blockTag === 'h3',
                blockquote: blockTag === 'blockquote',
                ul: document.queryCommandState('insertUnorderedList'),
                ol: document.queryCommandState('insertOrderedList'),
            });
        } catch {
            // ignore unsupported queryCommandState errors
        }
    }, []);

    useEffect(() => {
        document.addEventListener('selectionchange', refreshActiveFormats);
        return () => document.removeEventListener('selectionchange', refreshActiveFormats);
    }, [refreshActiveFormats]);

    // Fetch rebuttal target if ?svar=<slug> is present
    useEffect(() => {
        if (!svarSlug) return;
        let active = true;
        fetch(`/api/posts/lookup?slug=${encodeURIComponent(svarSlug)}`)
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (!active || !data?.slug) return;
                setReplyTarget({
                    postId: data.id,
                    slug: data.slug,
                    title: data.title,
                    authorName: data.authorName || 'Anonym',
                    category: data.category,
                });
                setCategory(prev => prev || data.category || '');
            })
            .catch(() => {});
        return () => { active = false; };
    }, [svarSlug]);

    // Fetch existing post/draft when ?rediger=<id> is present
    useEffect(() => {
        if (!redigerId) {
            loadedPostIdRef.current = null;
            setLoadingPost(false);
            setLoadError(null);
            return;
        }
        if (loadedPostIdRef.current === redigerId) {
            setLoadingPost(false);
            setLoadError(null);
            return;
        }
        let active = true;
        setLoadingPost(true);
        setLoadError(null);
        fetch(`/api/posts/${encodeURIComponent(redigerId)}`)
            .then(async res => {
                const data = await res.json().catch(() => null);
                if (!res.ok) {
                    throw new Error(data?.error || 'Kunne ikke laste innlegget.');
                }
                return data;
            })
            .then(post => {
                if (!active || !post?.id) return;
                loadedPostIdRef.current = post.id;
                setEditingPostId(post.id);
                setEditingPostStatus(post.status || 'draft');
                setTitle(post.status === 'draft' && post.title === 'Uten tittel' ? '' : (post.title || ''));
                setSubtitle(post.subtitle || '');
                const loadedContent = typeof post.content === 'string' ? post.content : '';
                setContent(loadedContent);
                pendingHydrateRef.current = loadedContent;
                setCategory(post.category || '');
                setImagePreview(post.image_url || null);
                setImageCaption(post.imageCaption || '');
                setPhotographer(post.photographer || '');
                setImageAgreed(Boolean(post.image_url));
                setRegions(Array.isArray(post.regions) ? post.regions : []);
                setAudience(Array.isArray(post.audience) ? post.audience : []);
                setAngle(post.angle || '');
                setReadingLevel(post.readingLevel || '');
                setSources(Array.isArray(post.sources) ? post.sources : []);
                setOrganization(post.organization || '');
                setPosition(post.position || '');
                setOrgLevel(post.orgLevel || '');
                setCoAuthors(Array.isArray(post.coAuthors) ? post.coAuthors : []);
                setAllowLicensing(Boolean(post.allowLicensing));
                if (post.aiDisclosure && typeof post.aiDisclosure.level === 'string') {
                    setAiDisclosure({
                        level: post.aiDisclosure.level,
                        tool: typeof post.aiDisclosure.tool === 'string' ? post.aiDisclosure.tool : undefined,
                        note: typeof post.aiDisclosure.note === 'string' ? post.aiDisclosure.note : undefined,
                        humanReviewed: Boolean(post.aiDisclosure.humanReviewed),
                    });
                } else {
                    setAiDisclosure(DEFAULT_AI_DISCLOSURE);
                }
                if (post.replyTo && post.replyTo.slug) {
                    setReplyTarget({
                        postId: post.replyTo.postId || '',
                        slug: post.replyTo.slug,
                        title: post.replyTo.title || '',
                        authorName: post.replyTo.authorName || 'Anonym',
                    });
                    if (
                        post.replyTo.stance === 'motinnlegg' ||
                        post.replyTo.stance === 'tilsvar' ||
                        post.replyTo.stance === 'stotte'
                    ) {
                        setReplyStance(post.replyTo.stance);
                    }
                }
                setDraftRestored(false);
                draftLoadedRef.current = true;
            })
            .catch((err: any) => {
                if (!active) return;
                const msg = err?.message || 'Kunne ikke laste innlegget for redigering.';
                setLoadError(msg);
                showToast(msg, 'error');
            })
            .finally(() => {
                if (active) setLoadingPost(false);
            });
        return () => { active = false; };
    }, [redigerId]);

    // Restore saved draft from localStorage once on mount (only for new articles/replies)
    useEffect(() => {
        if (redigerId) return;
        if (draftLoadedRef.current) return;
        draftLoadedRef.current = true;
        try {
            const raw = localStorage.getItem(draftKey);
            if (!raw) return;
            const saved = JSON.parse(raw);
            const hasContent = Boolean(saved?.title || saved?.subtitle || saved?.content);
            if (!hasContent) return;
            if (typeof saved.title === 'string') setTitle(saved.title);
            if (typeof saved.subtitle === 'string') setSubtitle(saved.subtitle);
            if (typeof saved.content === 'string') {
                setContent(saved.content);
                if (editorRef.current) {
                    editorRef.current.innerHTML = contentToHtml(saved.content);
                }
            }
            if (typeof saved.category === 'string') setCategory(saved.category);
            if (Array.isArray(saved.regions)) setRegions(saved.regions);
            if (Array.isArray(saved.audience)) setAudience(saved.audience);
            if (typeof saved.angle === 'string') setAngle(saved.angle);
            if (typeof saved.readingLevel === 'string') setReadingLevel(saved.readingLevel);
            if (Array.isArray(saved.sources)) setSources(saved.sources);
            if (typeof saved.organization === 'string') setOrganization(saved.organization);
            if (typeof saved.position === 'string') setPosition(saved.position);
            if (typeof saved.orgLevel === 'string') setOrgLevel(saved.orgLevel);
            if (Array.isArray(saved.coAuthors)) setCoAuthors(saved.coAuthors);
            if (typeof saved.allowLicensing === 'boolean') setAllowLicensing(saved.allowLicensing);
            if (saved.aiDisclosure && typeof saved.aiDisclosure.level === 'string') {
                setAiDisclosure({
                    level: saved.aiDisclosure.level,
                    tool: typeof saved.aiDisclosure.tool === 'string' ? saved.aiDisclosure.tool : undefined,
                    note: typeof saved.aiDisclosure.note === 'string' ? saved.aiDisclosure.note : undefined,
                    humanReviewed: Boolean(saved.aiDisclosure.humanReviewed),
                });
            }
            if (saved.replyStance === 'motinnlegg' || saved.replyStance === 'tilsvar' || saved.replyStance === 'stotte') {
                setReplyStance(saved.replyStance);
            }
            setDraftRestored(true);
        } catch {
            // ignore corrupted draft
        }
    }, [draftKey, redigerId]);

    // Hydrate editor DOM once after server post loads (and editor mounts)
    useEffect(() => {
        if (loadingPost || preview || submitted) return;
        if (pendingHydrateRef.current !== null && editorRef.current) {
            editorRef.current.innerHTML = contentToHtml(pendingHydrateRef.current);
            pendingHydrateRef.current = null;
        }
    }, [loadingPost, preview, submitted]);

    // Re-hydrate editor HTML only when returning from preview mode (never during live typing)
    useEffect(() => {
        if (preview) {
            wasPreviewRef.current = true;
            return;
        }
        if (wasPreviewRef.current && editorRef.current && !submitted) {
            editorRef.current.innerHTML = contentToHtml(content);
            wasPreviewRef.current = false;
        }
    }, [preview, submitted, content]);

    // Debounced auto-save to localStorage (only when not editing a server-saved post)
    useEffect(() => {
        if (!draftLoadedRef.current || submitted || redigerId || editingPostId || loadingPost) return;
        const hasAnything = Boolean(title.trim() || subtitle.trim() || content.trim());
        if (!hasAnything) return;
        const timer = setTimeout(() => {
            try {
                localStorage.setItem(draftKey, JSON.stringify({
                    title, subtitle, content, category, regions, audience,
                    angle, readingLevel, sources, organization, position,
                    orgLevel, coAuthors, allowLicensing, aiDisclosure, replyStance,
                    savedAt: new Date().toISOString(),
                }));
                const now = new Date();
                setDraftSavedAt(now.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }));
            } catch {
                // ignore storage quota errors
            }
        }, 600);
        return () => clearTimeout(timer);
    }, [
        draftKey, submitted, redigerId, editingPostId, loadingPost, title, subtitle, content, category, regions, audience,
        angle, readingLevel, sources, organization, position, orgLevel, coAuthors,
        allowLicensing, aiDisclosure, replyStance,
    ]);

    const clearDraft = () => {
        try { localStorage.removeItem(draftKey); } catch {}
        setTitle('');
        setSubtitle('');
        setContent('');
        if (editorRef.current) editorRef.current.innerHTML = '';
        setCategory('');
        setRegions([]);
        setAudience([]);
        setAngle('');
        setReadingLevel('');
        setSources([]);
        setOrganization('');
        setPosition('');
        setOrgLevel('');
        setCoAuthors([]);
        setAllowLicensing(false);
        setAiDisclosure(DEFAULT_AI_DISCLOSURE);
        setDraftRestored(false);
        setDraftSavedAt(null);
        showToast('Utkastet er tømt', 'success');
    };

    const syncFromEditor = () => {
        if (!editorRef.current) return;
        setContent(htmlToContent(editorRef.current));
    };

    const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) { showToast('Bildet må være under 20 MB', 'error'); return; }
        try {
            const compressed = await compressImageFile(file, 1600, 1600, 0.82);
            if (compressed) setImagePreview(compressed);
        } catch {
            const reader = new FileReader();
            reader.onload = ev => setImagePreview(ev.target?.result as string);
            reader.readAsDataURL(file);
        }
    };

    const applyFormat = (
        type: 'bold' | 'italic' | 'underline' | 'h2' | 'h3' | 'quote' | 'ul' | 'ol' | 'hr' | 'undo' | 'redo' | 'clear'
    ) => {
        const ed = editorRef.current;
        if (!ed) return;
        ed.focus();
        try {
            if (type === 'bold') document.execCommand('bold', false);
            else if (type === 'italic') document.execCommand('italic', false);
            else if (type === 'underline') document.execCommand('underline', false);
            else if (type === 'h2') document.execCommand('formatBlock', false, activeFormats.h2 ? '<p>' : '<h2>');
            else if (type === 'h3') document.execCommand('formatBlock', false, activeFormats.h3 ? '<p>' : '<h3>');
            else if (type === 'quote') document.execCommand('formatBlock', false, activeFormats.blockquote ? '<p>' : '<blockquote>');
            else if (type === 'ul') document.execCommand('insertUnorderedList', false);
            else if (type === 'ol') document.execCommand('insertOrderedList', false);
            else if (type === 'hr') document.execCommand('insertHTML', false, '<hr/><p><br/></p>');
            else if (type === 'undo') document.execCommand('undo', false);
            else if (type === 'redo') document.execCommand('redo', false);
            else if (type === 'clear') {
                document.execCommand('removeFormat', false);
                document.execCommand('formatBlock', false, '<p>');
            }
        } catch {
            // ignore unsupported execCommand actions
        }
        syncFromEditor();
        refreshActiveFormats();
    };

    const openLinkBar = () => {
        saveSelection();
        const sel = window.getSelection();
        const selectedText = sel && editorRef.current?.contains(sel.anchorNode) ? sel.toString().trim() : '';
        setLinkText(selectedText);
        setLinkUrl('');
        setLinkBarOpen(o => !o);
    };

    const insertLink = () => {
        const normalized = normalizeUrl(linkUrl);
        if (!normalized) {
            showToast('Skriv inn en gyldig lenke (f.eks. https://nrk.no)', 'error');
            return;
        }
        if (!editorRef.current) return;
        const label = linkText.trim() || normalized.replace(/^https?:\/\//i, '');
        const restored = restoreSelection();
        const anchorHtml = `<a href="${escapeAttr(normalized)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
        if (restored) {
            document.execCommand('insertHTML', false, anchorHtml);
        } else {
            editorRef.current.insertAdjacentHTML('beforeend', `<p>${anchorHtml}</p>`);
        }
        syncFromEditor();
        setLinkBarOpen(false);
        setLinkUrl('');
        setLinkText('');
        showToast('Lenke satt inn', 'success');
    };

    const openNewInlineImageModal = () => {
        saveSelection();
        editingFigureRef.current = null;
        setEditingImageData(null);
        setInlineImageModalOpen(true);
    };

    const handleSaveInlineImage = (data: InlineImageData) => {
        const ed = editorRef.current;
        if (!ed) return;
        const imageHtml = renderInlineImageHtml(data);

        if (editingFigureRef.current && ed.contains(editingFigureRef.current)) {
            const temp = document.createElement('div');
            temp.innerHTML = imageHtml;
            const newFigure = temp.firstElementChild;
            if (newFigure) {
                editingFigureRef.current.replaceWith(newFigure);
            }
            editingFigureRef.current = null;
            setEditingImageData(null);
            syncFromEditor();
            showToast('Bildet er oppdatert', 'success');
            return;
        }

        const htmlWithSpacer = `${imageHtml}<p><br/></p>`;
        if (restoreSelection()) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && ed.contains(sel.anchorNode)) {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = htmlWithSpacer;
                const frag = document.createDocumentFragment();
                let node: ChildNode | null;
                while ((node = tempDiv.firstChild)) {
                    frag.appendChild(node);
                }
                range.insertNode(frag);
            } else {
                ed.insertAdjacentHTML('beforeend', htmlWithSpacer);
            }
        } else {
            ed.insertAdjacentHTML('beforeend', htmlWithSpacer);
        }
        syncFromEditor();
        showToast('Bilde satt inn i teksten', 'success');
    };

    const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        const actionBtn = target.closest('[data-image-action]') as HTMLElement | null;
        if (!actionBtn) return;

        e.preventDefault();
        e.stopPropagation();
        const figure = actionBtn.closest('figure[data-image-encoded], figure[data-image]') as HTMLElement | null;
        if (!figure) return;

        const action = actionBtn.getAttribute('data-image-action');
        if (action === 'delete') {
            figure.remove();
            syncFromEditor();
            showToast('Bilde fjernet', 'success');
        } else if (action === 'edit') {
            const data = parseFigureData(figure);
            if (!data) return;
            editingFigureRef.current = figure;
            setEditingImageData(data);
            setInlineImageModalOpen(true);
        }
    };

    const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain');
        if (!plain) return;
        document.execCommand('insertText', false, plain);
        syncFromEditor();
    };

    const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            openLinkBar();
        }
    };

    const isEditingExisting = Boolean(editingPostId && editingPostStatus && editingPostStatus !== 'draft');

    const buildPostPayload = (forPatch: boolean) => ({
        title: title.trim(),
        subtitle: subtitle.trim(),
        content: content.trim(),
        category,
        image_url: forPatch ? (imagePreview || '') : (imagePreview || undefined),
        imageCaption: forPatch ? (imageCaption.trim() || '') : (imageCaption.trim() || undefined),
        photographer: forPatch ? (photographer.trim() || '') : (photographer.trim() || undefined),
        regions: regions.length ? regions : (forPatch ? [] : undefined),
        audience: audience.length ? audience : (forPatch ? [] : undefined),
        angle: angle || (forPatch ? '' : undefined),
        readingLevel: readingLevel || (forPatch ? '' : undefined),
        sources: sources.length ? sources : (forPatch ? [] : undefined),
        organization: organization.trim() || (forPatch ? '' : undefined),
        position: position.trim() || (forPatch ? '' : undefined),
        orgLevel: orgLevel || (forPatch ? '' : undefined),
        coAuthors: coAuthors.length ? coAuthors : (forPatch ? [] : undefined),
        allowLicensing,
        aiDisclosure,
        replyTo: replyTarget
            ? {
                  postId: replyTarget.postId,
                  slug: replyTarget.slug,
                  title: replyTarget.title,
                  authorName: replyTarget.authorName,
                  stance: replyStance,
              }
            : (forPatch ? null : undefined),
    });

    const handleSaveCloudDraft = async () => {
        if (!user) {
            showToast('Logg inn for å lagre utkast på kontoen din', 'error');
            return;
        }
        if (!title.trim() && !content.trim()) {
            showToast('Skriv en tittel eller litt tekst før du lagrer utkastet', 'error');
            return;
        }
        setSavingDraft(true);
        try {
            const isUpdating = Boolean(editingPostId);
            const res = await fetch('/api/posts', {
                method: isUpdating ? 'PATCH' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                    isUpdating
                        ? { id: editingPostId, status: editingPostStatus || 'draft', ...buildPostPayload(true) }
                        : { status: 'draft', ...buildPostPayload(false) }
                ),
            });

            let json: any = null;
            try {
                const text = await res.text();
                json = text ? JSON.parse(text) : null;
            } catch {
                json = null;
            }

            if (!res.ok) {
                if (res.status === 413) {
                    throw new Error('Innlegget eller bildene er for store (maks ca. 4.5 MB).');
                }
                throw new Error(json?.error || `Kunne ikke lagre utkast (status ${res.status}).`);
            }

            if (!isUpdating && json?.id) {
                loadedPostIdRef.current = json.id;
                setEditingPostId(json.id);
                setEditingPostStatus('draft');
                try { localStorage.removeItem(draftKey); } catch {}
                if (typeof window !== 'undefined') {
                    window.history.replaceState(null, '', `/skriv?rediger=${encodeURIComponent(json.id)}`);
                }
            }
            const now = new Date();
            setCloudSavedAt(now.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }));
            setDraftRestored(false);
            showToast('Utkast lagret på kontoen din!', 'success');
        } catch (err: any) {
            showToast(err?.message || 'Kunne ikke lagre utkastet.', 'error');
        } finally {
            setSavingDraft(false);
        }
    };

    const handleSaveExistingEdits = async () => {
        if (!editingPostId) return;
        setLoading(true);
        try {
            const res = await fetch('/api/posts', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: editingPostId,
                    ...buildPostPayload(true),
                }),
            });

            let json: any = null;
            try {
                const text = await res.text();
                json = text ? JSON.parse(text) : null;
            } catch {
                json = null;
            }

            if (!res.ok) {
                if (res.status === 413) {
                    throw new Error('Innlegget eller bildene er for store (maks ca. 4.5 MB).');
                }
                throw new Error(json?.error || `Feil ved lagring av endringer (status ${res.status}).`);
            }

            const now = new Date();
            setCloudSavedAt(now.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }));
            showToast('Endringene er lagret!', 'success');
        } catch (err: any) {
            showToast(err?.message || 'Noe gikk galt ved lagring av endringer', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async () => {
        if (!title.trim()) { showToast('Legg til en tittel', 'error'); return; }
        const textLength = content.replace(/:::image:\{[\s\S]*?\}:::/g, '').trim().length;
        if (textLength < 50) { showToast('Artikkelen er for kort (min. 50 tegn)', 'error'); return; }
        if (imagePreview && !imageAgreed) {
            setShowImageRightsError(true);
            showToast('Du må bekrefte bruksrett til bildet', 'error');
            return;
        }
        if (!category) {
            setCategoryOpen(true);
            showToast('Velg en kategori', 'error');
            return;
        }
        if (isEditingExisting) {
            await handleSaveExistingEdits();
            return;
        }
        setShowModal(true);
    };

    const handleFinalSubmit = async () => {
        if (!agreed) return;
        setLoading(true);
        setShowModal(false);
        try {
            const isUpdatingDraft = Boolean(editingPostId);
            const res = await fetch('/api/posts', {
                method: isUpdatingDraft ? 'PATCH' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                    isUpdatingDraft
                        ? { id: editingPostId, status: 'pending', ...buildPostPayload(true) }
                        : { status: 'pending', ...buildPostPayload(false) }
                ),
            });

            let json: any = null;
            try {
                const text = await res.text();
                json = text ? JSON.parse(text) : null;
            } catch {
                json = null;
            }

            if (!res.ok) {
                if (res.status === 413) {
                    throw new Error('Innlegget eller bildene er for store (maks ca. 4.5 MB). Vennligst bruk færre eller mindre bilder.');
                }
                throw new Error(json?.error || `Feil under publisering (status ${res.status}). Vennligst prøv igjen.`);
            }

            try { localStorage.removeItem(draftKey); } catch {}
            setDraftSavedAt(null);
            setDraftRestored(false);
            setSubmitted(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err: any) {
            showToast(err.message || 'Noe gikk galt under publisering', 'error');
        } finally {
            setLoading(false);
        }
    };

    const wordCount = countArticleWords(content);
    const readingMinutes = estimateReadingMinutes(wordCount);
    const charCount = content.replace(/:::image:\{[\s\S]*?\}:::/g, '').trim().length;
    const selectedCategoryLabel = CATEGORIES.find(c => c.id === category)?.label;
    const coverCredit = formatPhotoCredit(photographer);
    const activeAiMeta = getAiDisclosureMeta(aiDisclosure.level);

    const detailCount =
        (aiDisclosure.level !== 'none' ? 1 : 0) +
        (regions.length > 0 ? 1 : 0) +
        (audience.length > 0 ? 1 : 0) +
        (angle ? 1 : 0) +
        (readingLevel ? 1 : 0) +
        (organization.trim() ? 1 : 0) +
        (coAuthors.length > 0 ? 1 : 0) +
        (sources.length > 0 ? 1 : 0);

    const toolbarGroups = [
        [
            { icon: Bold, label: 'Fet (Ctrl+B)', active: activeFormats.bold, action: () => applyFormat('bold') },
            { icon: Italic, label: 'Kursiv (Ctrl+I)', active: activeFormats.italic, action: () => applyFormat('italic') },
            { icon: Underline, label: 'Understreket (Ctrl+U)', active: activeFormats.underline, action: () => applyFormat('underline') },
        ],
        [
            { icon: Heading2, label: 'Overskrift', active: activeFormats.h2, action: () => applyFormat('h2') },
            { icon: Heading3, label: 'Underoverskrift', active: activeFormats.h3, action: () => applyFormat('h3') },
            { icon: Quote, label: 'Sitat', active: activeFormats.blockquote, action: () => applyFormat('quote') },
        ],
        [
            { icon: List, label: 'Punktliste', active: activeFormats.ul, action: () => applyFormat('ul') },
            { icon: ListOrdered, label: 'Nummerert liste', active: activeFormats.ol, action: () => applyFormat('ol') },
            { icon: Minus, label: 'Skillelinje', active: false, action: () => applyFormat('hr') },
        ],
    ];

    return (
        <div className="min-h-screen bg-sand">
            {/* Sticky top bar extending cleanly behind the floating navbar */}
            <div
                className="sticky top-0 z-40 border-b border-sand-dark/40 px-4 sm:px-8 pt-[68px] pb-3"
                style={{
                    backgroundColor: 'color-mix(in srgb, var(--bg-sand) 92%, transparent)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                }}
            >
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                        <button onClick={() => router.back()}
                            className="flex items-center gap-1.5 text-sm text-ink-400 hover:text-ink transition-colors shrink-0">
                            <ArrowLeft className="w-4 h-4" /> Tilbake
                        </button>
                        {!submitted && (cloudSavedAt || draftSavedAt) && (
                            <span className="hidden md:inline text-xs text-ink-300 truncate">
                                {cloudSavedAt
                                    ? `Lagret på konto kl. ${cloudSavedAt}`
                                    : `Utkast lagret kl. ${draftSavedAt}`}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2">
                        {!isEditingExisting && !submitted && !loadingPost && !loadError && (
                            <button
                                type="button"
                                onClick={handleSaveCloudDraft}
                                disabled={savingDraft || loading}
                                className="flex items-center gap-1.5 text-xs sm:text-sm px-3 sm:px-3.5 py-2 rounded-xl border border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/40 bg-white/75 transition-all disabled:opacity-50"
                                title="Lagre utkast på kontoen din slik at du kan fortsette senere"
                            >
                                {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                                <span className="hidden sm:inline">Lagre utkast</span>
                                <span className="sm:hidden">Utkast</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setPreview(!preview)}
                            disabled={loadingPost || Boolean(loadError)}
                            className={`flex items-center gap-1.5 text-xs sm:text-sm px-3 sm:px-4 py-2 rounded-xl border transition-all disabled:opacity-50 ${
                                preview
                                    ? 'bg-sand-dark/40 border-sand-dark/60 text-ink font-medium'
                                    : 'border-sand-dark/40 text-ink-400 hover:text-ink bg-white/60'
                            }`}
                        >
                            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            <span>{preview ? 'Skriv' : 'Forhåndsvis'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={loading || savingDraft || loadingPost || Boolean(loadError)}
                            className="btn-universal flex items-center gap-1.5 text-xs sm:text-sm px-3.5 sm:px-5 py-2 rounded-xl font-semibold active:scale-95 disabled:opacity-60"
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-3.5 h-3.5" />}
                            <span>{isEditingExisting ? 'Lagre endringer' : 'Publiser'}</span>
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
                {submitted ? (
                    <SuccessScreen />
                ) : loadingPost ? (
                    <div className="bg-white rounded-3xl border border-sand-dark/40 p-12 sm:p-16 text-center shadow-card">
                        <Loader2 className="w-7 h-7 animate-spin text-fjord mx-auto mb-3" />
                        <p className="text-sm text-ink-400">Laster innlegget ditt…</p>
                    </div>
                ) : loadError ? (
                    <div className="bg-white rounded-3xl border border-red-200 p-10 sm:p-14 text-center shadow-card space-y-4">
                        <p className="text-base font-bold text-ink">Kunne ikke åpne innlegget</p>
                        <p className="text-sm text-ink-400 max-w-md mx-auto">{loadError}</p>
                        <div className="flex flex-wrap justify-center gap-3 pt-2">
                            <Link
                                href="/profil"
                                className="px-5 py-2.5 rounded-xl border border-sand-dark/60 bg-white text-sm font-semibold text-ink hover:bg-sand transition-colors"
                            >
                                Tilbake til profil
                            </Link>
                            <Link
                                href="/skriv"
                                className="btn-universal px-5 py-2.5 rounded-xl text-sm font-semibold"
                            >
                                Skriv nytt innlegg
                            </Link>
                        </div>
                    </div>
                ) : !preview ? (
                    <div className="space-y-6">
                        {editingPostId && (
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white border border-fjord/30 text-xs text-ink-400 shadow-sm">
                                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                                    <Save className="w-3.5 h-3.5 text-fjord shrink-0" />
                                    {editingPostStatus === 'draft'
                                        ? 'Redigerer utkast lagret på kontoen din'
                                        : 'Redigerer eksisterende innlegg'}
                                </span>
                                <Link
                                    href="/profil"
                                    className="font-semibold text-fjord hover:underline shrink-0"
                                >
                                    Til profil
                                </Link>
                            </div>
                        )}

                        {draftRestored && !editingPostId && (
                            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white border border-sand-dark/40 text-xs text-ink-400 shadow-sm">
                                <span>Utkastet ditt ble automatisk gjenopprettet.</span>
                                <button
                                    type="button"
                                    onClick={clearDraft}
                                    className="font-semibold text-red-600 hover:underline shrink-0"
                                >
                                    Tøm utkast
                                </button>
                            </div>
                        )}

                        {replyTarget && (
                            <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-card space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-300 flex items-center gap-1.5">
                                            <CornerDownRight className="w-3.5 h-3.5" />
                                            Svarer på artikkel
                                        </p>
                                        <p className="text-sm sm:text-base font-bold text-ink mt-1 truncate">
                                            «{replyTarget.title}»
                                        </p>
                                        <p className="text-xs text-ink-300">av {replyTarget.authorName}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setReplyTarget(null)}
                                        className="text-xs font-medium text-ink-300 hover:text-ink transition-colors shrink-0"
                                    >
                                        Fjern kobling
                                    </button>
                                </div>
                                <div className="flex flex-wrap gap-2 pt-1">
                                    {([
                                        { id: 'motinnlegg', label: 'Motinnlegg' },
                                        { id: 'tilsvar', label: 'Tilsvar' },
                                        { id: 'stotte', label: 'Støttende' },
                                    ] as const).map(opt => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setReplyStance(opt.id)}
                                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                                                replyStance === opt.id
                                                    ? 'btn-universal border-transparent shadow-sm'
                                                    : 'bg-sand/60 border-sand-dark/40 text-ink-400 hover:text-ink'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Cover image upload */}
                        <div className="space-y-4">
                            {imagePreview ? (
                                <div className="space-y-4">
                                    <div className="relative w-full h-52 rounded-2xl overflow-hidden group">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={imagePreview} alt="" className="w-full h-full object-cover" />
                                        <button
                                            type="button"
                                            onClick={() => { setImagePreview(null); if (fileRef.current) fileRef.current.value = ''; }}
                                            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/85 backdrop-blur flex items-center justify-center text-ink hover:bg-white transition-colors opacity-0 group-hover:opacity-100"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-semibold text-ink-300 uppercase tracking-wider mb-2">Bildetekst</label>
                                            <input type="text" value={imageCaption} onChange={e => setImageCaption(e.target.value)}
                                                placeholder="Beskriv bildet…" className="input-nordic w-full text-sm" />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-ink-300 uppercase tracking-wider mb-2">Fotograf</label>
                                            <input type="text" value={photographer} onChange={e => setPhotographer(e.target.value)}
                                                placeholder="Hvem tok bildet? (vises som Foto: ...)" className="input-nordic w-full text-sm" />
                                        </div>
                                    </div>

                                    <div className={`p-4 rounded-2xl border transition-all ${showImageRightsError && !imageAgreed ? 'bg-red-50 border-red-200' : 'bg-white border-sand-dark/40'}`}>
                                        <label className="flex gap-3 cursor-pointer group">
                                            <input type="checkbox" checked={imageAgreed} onChange={e => { setImageAgreed(e.target.checked); setShowImageRightsError(false); }} className="hidden" />
                                            <div className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${imageAgreed ? 'bg-fjord border-fjord' : 'border-sand-dark/60 bg-white group-hover:border-fjord/40'}`}>
                                                {imageAgreed && <Check className="w-3 h-3 text-white font-bold" />}
                                            </div>
                                            <div className="text-xs text-ink-400 leading-relaxed select-none">
                                                Jeg bekrefter at jeg har bruksrettigheter til bildet. Ved ulovlig bruk tar jeg fullt ansvar for konsekvensene av dette.
                                            </div>
                                        </label>
                                    </div>
                                </div>
                            ) : (
                                <button type="button" onClick={() => fileRef.current?.click()}
                                    className="w-full h-32 rounded-2xl border-2 border-dashed border-sand-dark/60 flex flex-col items-center justify-center gap-2 text-ink-300 hover:text-ink-400 hover:border-fjord/40 transition-all group">
                                    <ImagePlus className="w-7 h-7 group-hover:scale-110 transition-transform" />
                                    <span className="text-sm font-medium">Legg til forsidebilde</span>
                                    <span className="text-xs">JPG, PNG (maks 5 MB)</span>
                                </button>
                            )}
                            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
                        </div>

                        {/* Title */}
                        <textarea value={title} onChange={e => setTitle(e.target.value)}
                            placeholder="Tittel på artikkelen din…"
                            rows={2} maxLength={120}
                            className="w-full font-display text-2xl sm:text-4xl font-bold text-ink placeholder-ink-200 bg-transparent border-none outline-none resize-none leading-tight" />

                        {/* Subtitle */}
                        <textarea value={subtitle} onChange={e => setSubtitle(e.target.value)}
                            placeholder="Ingress: kort oppsummering (valgfritt)"
                            rows={2} maxLength={200}
                            className="w-full text-base sm:text-lg text-ink-400 placeholder-ink-200 bg-transparent border-none outline-none resize-none leading-snug" />

                        {/* Compact controls row: Expandable Kategori + Collapsible Artikkeldetaljer */}
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setCategoryOpen(o => !o)}
                                    aria-expanded={categoryOpen}
                                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border text-sm font-semibold transition-all shadow-2xs ${
                                        category
                                            ? 'bg-white border-fjord/50 text-ink'
                                            : 'bg-white border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/40'
                                    }`}
                                >
                                    <Tag className="w-4 h-4 text-fjord shrink-0" />
                                    <span>{selectedCategoryLabel || 'Velg kategori'}</span>
                                    {!category && (
                                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-sand text-ink-300">
                                            Påkrevd
                                        </span>
                                    )}
                                    <ChevronDown className={`w-4 h-4 text-ink-300 transition-transform ${categoryOpen ? 'rotate-180' : ''}`} />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setDetailsOpen(o => !o)}
                                    aria-expanded={detailsOpen}
                                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border text-sm font-semibold transition-all shadow-2xs ${
                                        detailsOpen || detailCount > 0
                                            ? 'bg-white border-fjord/40 text-ink'
                                            : 'bg-white border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/40'
                                    }`}
                                >
                                    <SlidersHorizontal className="w-4 h-4 text-fjord shrink-0" />
                                    <span>Artikkeldetaljer</span>
                                    {detailCount > 0 && (
                                        <span className="bg-fjord text-white text-[11px] rounded-full px-1.5 py-0.5 leading-none font-bold">
                                            {detailCount}
                                        </span>
                                    )}
                                    <ChevronDown className={`w-4 h-4 text-ink-300 transition-transform ${detailsOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {aiDisclosure.level !== 'none' && (
                                    <AiDisclosureBadge disclosure={aiDisclosure} compact />
                                )}
                            </div>

                            {/* Expandable Kategori panel */}
                            <AnimatePresence initial={false}>
                                {categoryOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -6 }}
                                        transition={{ duration: 0.14 }}
                                        className="rounded-2xl border border-sand-dark/40 bg-white p-3.5 shadow-card"
                                    >
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-300 mb-2.5 px-1">
                                            Velg kategori for innlegget
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            {CATEGORIES.map(cat => (
                                                <button
                                                    key={cat.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setCategory(cat.id);
                                                        setCategoryOpen(false);
                                                    }}
                                                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all border ${
                                                        category === cat.id
                                                            ? 'btn-universal border-transparent shadow-sm'
                                                            : 'border-sand-dark/60 text-ink-400 hover:text-ink hover:border-fjord/40 bg-sand/30'
                                                    }`}
                                                >
                                                    {cat.label}
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Collapsible Artikkeldetaljer panel (no overflow-hidden so dropdown popovers are never clipped) */}
                            <AnimatePresence initial={false}>
                                {detailsOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -6 }}
                                        transition={{ duration: 0.14 }}
                                        className="border border-sand-dark/35 rounded-2xl bg-white/80 p-3.5 shadow-card space-y-2.5"
                                    >
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-300 px-1">
                                            Valgfrie detaljer og AI-merking
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            <AiDisclosureDropdown disclosure={aiDisclosure} setDisclosure={setAiDisclosure} />
                                            <MapDropdown regions={regions} setRegions={setRegions} />
                                            <AudienceDropdown audience={audience} setAudience={setAudience} />
                                            <AngleDropdown angle={angle} setAngle={setAngle} />
                                            <ReadingLevelDropdown level={readingLevel} setLevel={setReadingLevel} />
                                            <OrganizationDropdown
                                                organization={organization} setOrganization={setOrganization}
                                                position={position} setPosition={setPosition}
                                                orgLevel={orgLevel} setOrgLevel={setOrgLevel}
                                            />
                                            <CoAuthorsDropdown coAuthors={coAuthors} setCoAuthors={setCoAuthors} />
                                            <SourcesDropdown sources={sources} setSources={setSources} />
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Separate word count and estimated reading time section */}
                        <section
                            aria-label="Tekststatistikk"
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/75 border border-sand-dark/30 text-xs sm:text-sm text-ink-400"
                        >
                            <div className="flex flex-wrap items-center gap-4">
                                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                                    <FileText className="w-4 h-4 text-fjord shrink-0" />
                                    <span>{wordCount} ord</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <Clock className="w-4 h-4 text-ink-300 shrink-0" />
                                    <span>
                                        Estimert lesetid: {wordCount === 0 ? 'Under 1 min' : `ca. ${readingMinutes} min`}
                                    </span>
                                </span>
                            </div>
                            <span className="text-xs text-ink-300">
                                {charCount} tegn{charCount < 50 ? ' (min. 50 tegn)' : ''}
                            </span>
                        </section>

                        {/* Elevated formatted writing studio card */}
                        <div className="bg-white rounded-3xl border border-sand-dark/35 shadow-card">
                            {/* Formatting toolbar */}
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-sand-dark/25">
                                <div className="flex flex-wrap items-center gap-1">
                                    {toolbarGroups.map((group, groupIdx) => (
                                        <div key={groupIdx} className="flex items-center gap-0.5">
                                            {groupIdx > 0 && <span className="w-px h-5 bg-sand-dark/40 mx-1.5" aria-hidden="true" />}
                                            {group.map(({ icon: Icon, label, active, action }) => (
                                                <button
                                                    key={label}
                                                    type="button"
                                                    onMouseDown={e => e.preventDefault()}
                                                    onClick={action}
                                                    title={label}
                                                    aria-label={label}
                                                    className={`p-2 rounded-lg border transition-all ${
                                                        active
                                                            ? 'bg-fjord/15 border-fjord/40 text-ink'
                                                            : 'text-ink-400 hover:text-ink hover:bg-sand/60 border-transparent'
                                                    }`}
                                                >
                                                    <Icon className="w-4 h-4" />
                                                </button>
                                            ))}
                                        </div>
                                    ))}

                                    <span className="w-px h-5 bg-sand-dark/40 mx-1.5" aria-hidden="true" />

                                    <button
                                        type="button"
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={openLinkBar}
                                        title="Sett inn lenke (Ctrl+K)"
                                        aria-label="Sett inn lenke"
                                        className={`p-2 rounded-lg border transition-all ${
                                            linkBarOpen
                                                ? 'bg-fjord/15 border-fjord/40 text-ink'
                                                : 'text-ink-400 hover:text-ink hover:bg-sand/60 border-transparent'
                                        }`}
                                    >
                                        <Link2 className="w-4 h-4" />
                                    </button>

                                    <button
                                        type="button"
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={openNewInlineImageModal}
                                        title="Sett inn bilde i artikkelen"
                                        className="flex items-center gap-1.5 px-2.5 py-1.5 ml-1 rounded-lg text-xs font-semibold text-fjord hover:text-fjord-dark hover:bg-sand/60 border border-sand-dark/40 transition-all"
                                    >
                                        <ImageIcon className="w-4 h-4 text-fjord" />
                                        <span className="hidden sm:inline">Bilde</span>
                                    </button>
                                </div>

                                <div className="flex items-center gap-0.5 ml-auto">
                                    <button
                                        type="button"
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={() => applyFormat('undo')}
                                        title="Angre (Ctrl+Z)"
                                        aria-label="Angre"
                                        className="p-2 rounded-lg text-ink-400 hover:text-ink hover:bg-sand/60 transition-all"
                                    >
                                        <Undo2 className="w-4 h-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={() => applyFormat('redo')}
                                        title="Gjør om (Ctrl+Y)"
                                        aria-label="Gjør om"
                                        className="p-2 rounded-lg text-ink-400 hover:text-ink hover:bg-sand/60 transition-all"
                                    >
                                        <Redo2 className="w-4 h-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={() => applyFormat('clear')}
                                        title="Fjern formatering"
                                        aria-label="Fjern formatering"
                                        className="p-2 rounded-lg text-ink-400 hover:text-ink hover:bg-sand/60 transition-all"
                                    >
                                        <RemoveFormatting className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {/* Inline link insertion bar */}
                            <AnimatePresence initial={false}>
                                {linkBarOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="overflow-hidden border-b border-sand-dark/25 bg-sand/35"
                                    >
                                        <div className="p-3 sm:px-5 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                                            <input
                                                type="url"
                                                value={linkUrl}
                                                onChange={e => setLinkUrl(e.target.value)}
                                                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), insertLink())}
                                                placeholder="https://eksempel.no"
                                                className="flex-1 text-xs px-3 py-2 rounded-xl bg-white border border-sand-dark/50 text-ink outline-none focus:border-fjord"
                                                autoFocus
                                            />
                                            <input
                                                type="text"
                                                value={linkText}
                                                onChange={e => setLinkText(e.target.value)}
                                                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), insertLink())}
                                                placeholder="Lenketekst (valgfritt)"
                                                className="flex-1 text-xs px-3 py-2 rounded-xl bg-white border border-sand-dark/50 text-ink outline-none focus:border-fjord"
                                            />
                                            <div className="flex gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={insertLink}
                                                    className="btn-universal px-3.5 py-2 rounded-xl text-xs font-semibold"
                                                >
                                                    Sett inn
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setLinkBarOpen(false)}
                                                    className="px-3 py-2 rounded-xl border border-sand-dark/50 bg-white text-xs text-ink-400 hover:text-ink"
                                                >
                                                    Avbryt
                                                </button>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Formatted visual writing canvas */}
                            <div className="px-5 sm:px-8 py-6">
                                <div
                                    ref={editorRef}
                                    contentEditable
                                    suppressContentEditableWarning
                                    onInput={syncFromEditor}
                                    onClick={handleEditorClick}
                                    onPaste={handleEditorPaste}
                                    onKeyDown={handleEditorKeyDown}
                                    onKeyUp={refreshActiveFormats}
                                    onMouseUp={refreshActiveFormats}
                                    data-placeholder="Begynn å skrive her… Del din mening, din analyse eller din historie. Marker tekst for å formatere, eller sett inn lenker, lister og bilder med fotografkreditering."
                                    className="writer-canvas w-full bg-transparent border-none outline-none font-sans"
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="bg-white rounded-3xl border border-sand-dark/40 p-5 sm:p-8 md:p-12">
                        {imagePreview && (
                            <figure className="mb-8">
                                <div className="relative w-full h-52 sm:h-64 rounded-2xl overflow-hidden">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={imagePreview} alt={imageCaption || title} className="w-full h-full object-cover" />
                                </div>
                                {(imageCaption || coverCredit) && (
                                    <figcaption className="text-xs text-ink-400 mt-2.5 text-center italic px-2 leading-relaxed">
                                        {imageCaption && <span>{imageCaption}</span>}
                                        {imageCaption && coverCredit && <span className="mx-1.5 not-italic opacity-50">·</span>}
                                        {coverCredit && <span className="not-italic font-medium text-ink-300">{coverCredit}</span>}
                                    </figcaption>
                                )}
                            </figure>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mb-4">
                            {category && (
                                <span
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold select-none bg-white/80 text-ink border border-sand-dark/30 shadow-2xs"
                                >
                                    <span className="leading-none">{selectedCategoryLabel}</span>
                                </span>
                            )}
                            {angle && <span className="text-xs bg-sand px-3 py-1 rounded-full text-ink-400">{angle}</span>}
                            <AiDisclosureBadge disclosure={aiDisclosure} />
                            {organization && (
                                <span className="text-xs font-bold text-fjord italic">
                                    · {position && `${position}, `}{organization}
                                </span>
                            )}
                        </div>
                        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight mb-3 mt-2">
                            {title || 'Din tittel vil vises her…'}
                        </h1>
                        {subtitle && <p className="text-lg text-ink-400 mb-3">{subtitle}</p>}
                        <p className="text-xs text-ink-400 font-semibold mb-6 flex items-center gap-2">
                            <span>✍️ {formatAuthors(user?.name || 'Deg', coAuthors)}</span>
                            <span className="text-sand-dark">·</span>
                            <span className="font-normal text-ink-300">{wordCount} ord · ca. {readingMinutes || 1} min lesing</span>
                        </p>
                        {regions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-6">
                                {regions.map(r => (
                                    <span key={`${r.level}-${r.id}`} className="text-xs bg-fjord/10 text-fjord-dark px-2.5 py-1 rounded-full font-medium">📍 {r.name}</span>
                                ))}
                            </div>
                        )}
                        <AiDisclosureNotice disclosure={aiDisclosure} />
                        <div className="mt-6 reading-body">
                            <ArticleBody content={content || 'Innholdet ditt vil vises her…'} />
                        </div>
                        {sources.length > 0 && (
                            <div className="mt-8 pt-6 border-t border-sand-dark/30">
                                <p className="text-sm font-semibold text-ink mb-2">🔗 Kilder</p>
                                {sources.map((s, i) => <p key={i} className="text-xs text-ink-400">{s}</p>)}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <AnimatePresence>
                {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
            </AnimatePresence>

            <AnimatePresence>
                {showModal && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowModal(false)}
                            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            className="relative w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border"
                            style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
                        >
                            <div className="p-8 sm:p-10 text-center">
                                <div className="w-16 h-16 bg-fjord/10 rounded-full flex items-center justify-center mx-auto mb-6">
                                    <PenLine className="w-8 h-8 text-fjord" />
                                </div>
                                <h3 className="font-display text-2xl font-bold text-ink mb-4">
                                    Er du sikker på at du vil sende inn til redaksjonen?
                                </h3>

                                <div className="text-left bg-sand/50 p-5 rounded-2xl border border-sand-dark/40 mb-8 space-y-4">
                                    <p className="text-xs text-ink-400 flex gap-2">
                                        <Check className="w-3 h-3 text-green-600 shrink-0 mt-0.5" />
                                        <span>Du bekrefter at du publiserer under ditt eget navn, og ikke et falskt navn eller imiterer andre.</span>
                                    </p>

                                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/80 border border-sand-dark/30 text-xs">
                                        <span className="text-ink-400 font-medium">AI-merking (EU AI Act art. 50):</span>
                                        <span className="font-bold text-ink">{activeAiMeta?.label || 'Ingen AI brukt'}</span>
                                    </div>

                                    <label className="flex gap-4 cursor-pointer group pb-4 border-b border-sand-dark/20">
                                        <input
                                            type="checkbox"
                                            checked={allowLicensing}
                                            onChange={e => setAllowLicensing(e.target.checked)}
                                            className="hidden"
                                        />
                                        <div className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${allowLicensing ? 'bg-amber border-amber' : 'border-sand-dark/60 bg-white group-hover:border-amber/40'}`}>
                                            {allowLicensing && <Check className="w-4 h-4 text-white font-bold" />}
                                        </div>
                                        <div className="text-sm text-ink-400 leading-relaxed select-none">
                                            <span className="font-bold text-ink">Tillat medielisensiering (Valgfritt)</span><br />
                                            Jeg gir Ytre tillatelse til å formidle min artikkel til andre mediehus for videresending. Jeg beholder mine rettigheter, men åpner for større spredning.
                                        </div>
                                    </label>

                                    <label className="flex gap-4 cursor-pointer group">
                                        <input
                                            type="checkbox"
                                            checked={agreed}
                                            onChange={e => setAgreed(e.target.checked)}
                                            className="hidden"
                                        />
                                        <div className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${agreed ? 'bg-fjord border-fjord' : 'border-sand-dark/60 bg-white group-hover:border-fjord/40'}`}>
                                            {agreed && <Check className="w-4 h-4 text-white font-bold" />}
                                        </div>
                                        <div className="text-sm text-ink-400 leading-relaxed select-none">
                                            {aiDisclosure.level !== 'none'
                                                ? 'Jeg bekrefter at AI-bruken er oppgitt ærlig, og at jeg står ansvarlig for innholdet. Jeg er innforstått med at redaksjonen går gjennom alle artikler for ulovlig innhold, hatefulle ytringer eller personangrep.'
                                                : 'Jeg godkjenner at dette er mitt eget arbeid, og samtykker til at redaksjonen mottar artikkelen. Jeg er innforstått med at vi går gjennom alle artikler for ulovlig innhold, hatefulle ytringer eller personangrep.'}
                                        </div>
                                    </label>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowModal(false)}
                                        className="flex-1 px-6 py-3.5 rounded-2xl bg-white border border-sand-dark/60 text-ink font-semibold hover:bg-sand transition-all"
                                    >
                                        Avbryt
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleFinalSubmit}
                                        disabled={!agreed}
                                        className="btn-universal flex-1 px-6 py-3.5 rounded-2xl font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Send inn artikkel
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <InlineImageModal
                open={inlineImageModalOpen}
                initialData={editingImageData}
                onClose={() => {
                    setInlineImageModalOpen(false);
                    setEditingImageData(null);
                    editingFigureRef.current = null;
                }}
                onSave={handleSaveInlineImage}
            />
        </div>
    );
}

export default function SkrivPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-sand flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
                </div>
            }
        >
            <SkrivPageContent />
        </Suspense>
    );
}

function SuccessScreen() {
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl border border-sand-dark/40 p-10 sm:p-16 text-center shadow-xl"
        >
            <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6">
                <Check className="w-10 h-10 text-green-500" />
            </div>
            <h1 className="font-display text-4xl font-bold text-ink mb-4">Takk for ditt bidrag!</h1>
            <p className="text-xl text-ink-400 mb-8 max-w-md mx-auto leading-relaxed">
                Innlegget ditt er nå sendt til redaksjonen for godkjenning. Du får beskjed så snart det er publisert.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Link href="/profil"
                    className="px-8 py-3.5 rounded-2xl bg-white border border-sand-dark/60 text-ink font-semibold hover:bg-sand transition-all">
                    Se mine innlegg
                </Link>
                <Link href="/"
                    className="btn-universal px-8 py-3.5 rounded-2xl font-bold">
                    Tilbake til forsiden
                </Link>
            </div>
        </motion.div>
    );
}
