'use client';

import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
    X,
    Copy,
    Check,
    Download,
    FileText,
    Code,
    FileCode2,
    FileJson,
    ShieldCheck,
    Link2,
    Camera,
    SendHorizontal,
    Loader2,
    ExternalLink,
    BadgeCheck,
} from 'lucide-react';
import {
    type EditorialArticle,
    buildByline,
    buildCanonicalTag,
    buildCanonicalUrl,
    buildCreditLine,
    buildHtmlExport,
    buildMarkdownExport,
    buildMetadataJsonExport,
    buildPlainTextExport,
    extractAllMedia,
} from '@/lib/editorial-export';
import { CATEGORY_LABEL } from '@/lib/constants';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';
import { AiDisclosureBadge } from '@/components/AiDisclosureBanner';

type PackTab = 'text' | 'html' | 'markdown' | 'metadata' | 'credit';

function downloadTextFile(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export function LicensingPackModal({
    article,
    defaultPublicationName,
    onClose,
    onUsageRecorded,
    showToast,
}: {
    article: EditorialArticle;
    defaultPublicationName: string;
    onClose: () => void;
    onUsageRecorded: () => void;
    showToast: (msg: string, isError?: boolean) => void;
}) {
    const [tab, setTab] = useState<PackTab>('text');
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Republication log form
    const [pubName, setPubName] = useState(defaultPublicationName);
    const [pubUrl, setPubUrl] = useState('');
    const [pubNote, setPubNote] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const byline = useMemo(() => buildByline(article), [article]);
    const canonicalUrl = useMemo(() => buildCanonicalUrl(article.slug), [article.slug]);
    const canonicalTag = useMemo(() => buildCanonicalTag(article.slug), [article.slug]);
    const creditLine = useMemo(() => buildCreditLine(article), [article]);
    const plainText = useMemo(() => buildPlainTextExport(article), [article]);
    const htmlExport = useMemo(() => buildHtmlExport(article), [article]);
    const markdownExport = useMemo(() => buildMarkdownExport(article), [article]);
    const jsonExport = useMemo(() => buildMetadataJsonExport(article), [article]);
    const mediaItems = useMemo(() => extractAllMedia(article), [article]);

    const wordCount = useMemo(() => countArticleWords(article.content || ''), [article.content]);
    const readingMinutes = estimateReadingMinutes(wordCount) || 1;

    const copyText = async (key: string, value: string, label: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedKey(key);
            showToast(`${label} kopiert til utklippstavlen`);
            setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 2000);
        } catch {
            showToast('Kunne ikke kopiere automatisk. Merk teksten manuelt.', true);
        }
    };

    const handleRecordUsage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (pubName.trim().length < 2) {
            showToast('Skriv inn navn på redaksjon eller publikasjon.', true);
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch('/api/editorial/usage', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    postId: article.id,
                    publicationName: pubName.trim(),
                    publishedUrl: pubUrl.trim(),
                    note: pubNote.trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke registrere viderepublisering.', true);
                return;
            }
            setPubUrl('');
            setPubNote('');
            showToast(
                data.notifiedAuthor
                    ? 'Viderepublisering registrert! Skribenten har fått varsel.'
                    : 'Viderepublisering registrert i loggen.'
            );
            onUsageRecorded();
        } catch {
            showToast('Nettverksfeil. Prøv igjen.', true);
        } finally {
            setSubmitting(false);
        }
    };

    const tabs: Array<{ id: PackTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
        { id: 'text', label: 'Klar tekst', icon: FileText },
        { id: 'html', label: 'HTML (CMS)', icon: Code },
        { id: 'markdown', label: 'Markdown', icon: FileCode2 },
        { id: 'metadata', label: 'Metadata & JSON', icon: FileJson },
        { id: 'credit', label: 'Kreditering og bruk', icon: ShieldCheck },
    ];

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6">
            <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />
            <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                transition={{ duration: 0.16 }}
                className="relative z-10 w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden"
                style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
            >
                {/* Header */}
                <div className="px-5 sm:px-7 pt-5 pb-4 border-b border-sand-dark/25 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                    article.accessType === 'open'
                                        ? 'bg-green-50 text-green-700 border-green-200'
                                        : 'bg-fjord/10 text-fjord-dark border-fjord/30'
                                }`}>
                                    <BadgeCheck className="w-3.5 h-3.5" />
                                    <span>
                                        {article.accessType === 'open' ? 'Åpen medielisens' : 'Godkjent forespørsel'}
                                    </span>
                                </span>
                                <span className="text-xs text-ink-300">
                                    {CATEGORY_LABEL[article.category] || article.category}
                                </span>
                                <AiDisclosureBadge disclosure={article.aiDisclosure} compact />
                                {article.isDemo && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sand text-ink-400 border border-sand-dark/40">
                                        Demoartikkel
                                    </span>
                                )}
                            </div>
                            <h2 className="font-display text-lg sm:text-2xl font-bold text-ink leading-snug">
                                {article.title}
                            </h2>
                            <p className="text-xs sm:text-sm text-ink-400 mt-1">
                                Byline: <strong className="text-ink">{byline}</strong> · {wordCount} ord · ca. {readingMinutes} min
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-full hover:bg-sand text-ink-300 hover:text-ink transition-colors shrink-0"
                            aria-label="Lukk vindu"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Quick copy & download strip */}
                    <div className="flex flex-wrap items-center gap-2 mt-4">
                        <button
                            type="button"
                            onClick={() => copyText('quick-text', plainText, 'Klar tekst')}
                            className="btn-universal inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                        >
                            {copiedKey === 'quick-text' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedKey === 'quick-text' ? 'Kopiert!' : 'Kopier ren tekst'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => copyText('quick-html', htmlExport, 'HTML')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-sand-dark/50 bg-white text-ink hover:bg-sand/60 transition-colors"
                        >
                            {copiedKey === 'quick-html' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Code className="w-3.5 h-3.5 text-ink-400" />}
                            <span>Kopier HTML</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => copyText('quick-credit', creditLine, 'Kreditering')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-sand-dark/50 bg-white text-ink hover:bg-sand/60 transition-colors"
                        >
                            {copiedKey === 'quick-credit' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <ShieldCheck className="w-3.5 h-3.5 text-ink-400" />}
                            <span>Kopier kreditering</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => copyText('quick-canonical', canonicalUrl, 'Kanonisk lenke')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-sand-dark/50 bg-white text-ink hover:bg-sand/60 transition-colors"
                        >
                            {copiedKey === 'quick-canonical' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Link2 className="w-3.5 h-3.5 text-ink-400" />}
                            <span>Kanonisk lenke</span>
                        </button>
                        <div className="flex items-center gap-1.5 sm:ml-auto">
                            <button
                                type="button"
                                onClick={() => downloadTextFile(`${article.slug}.html`, htmlExport, 'text/html;charset=utf-8')}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-semibold border border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/60 transition-colors"
                            >
                                <Download className="w-3 h-3" /> HTML
                            </button>
                            <button
                                type="button"
                                onClick={() => downloadTextFile(`${article.slug}.md`, markdownExport, 'text/markdown;charset=utf-8')}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-semibold border border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/60 transition-colors"
                            >
                                <Download className="w-3 h-3" /> MD
                            </button>
                            <button
                                type="button"
                                onClick={() => downloadTextFile(`${article.slug}.json`, jsonExport, 'application/json;charset=utf-8')}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-semibold border border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/60 transition-colors"
                            >
                                <Download className="w-3 h-3" /> JSON
                            </button>
                        </div>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-sand-dark/25 px-5 sm:px-7 gap-4 sm:gap-6 overflow-x-auto no-scrollbar shrink-0 bg-sand/30">
                    {tabs.map(t => {
                        const Icon = t.icon;
                        const active = tab === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`flex items-center gap-1.5 py-3 text-xs sm:text-sm font-bold whitespace-nowrap relative transition-colors ${
                                    active ? 'text-fjord' : 'text-ink-300 hover:text-ink'
                                }`}
                            >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span>{t.label}</span>
                                {active && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-fjord" />}
                            </button>
                        );
                    })}
                </div>

                {/* Content body */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
                    {tab === 'text' && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <p className="text-xs text-ink-400">
                                    Klar til innliming i redaksjonssystem, e-post eller papirlayout. Inkluderer byline, fotokreditering, kilder og henvisning.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => copyText('tab-text', plainText, 'Klar tekst')}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60 shrink-0"
                                >
                                    {copiedKey === 'tab-text' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                                    <span>{copiedKey === 'tab-text' ? 'Kopiert!' : 'Kopier'}</span>
                                </button>
                            </div>
                            <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-sm leading-relaxed text-ink bg-sand/40 border border-sand-dark/30 rounded-2xl p-4 sm:p-5 max-h-[50vh] overflow-y-auto">
                                {plainText}
                            </pre>
                        </div>
                    )}

                    {tab === 'html' && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs text-ink-400">
                                    Semantisk HTML5 med kanonisk tagg, fotokreditering, kilder og EU AI Act-deklarasjon.
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => copyText('tab-html', htmlExport, 'HTML')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                    >
                                        {copiedKey === 'tab-html' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                                        <span>{copiedKey === 'tab-html' ? 'Kopiert!' : 'Kopier HTML'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => downloadTextFile(`${article.slug}.html`, htmlExport, 'text/html;charset=utf-8')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                    >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>Last ned .html</span>
                                    </button>
                                </div>
                            </div>
                            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] sm:text-xs leading-relaxed text-ink bg-sand/40 border border-sand-dark/30 rounded-2xl p-4 sm:p-5 max-h-[50vh] overflow-y-auto">
                                {htmlExport}
                            </pre>
                        </div>
                    )}

                    {tab === 'markdown' && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs text-ink-400">
                                    Markdown med YAML-frontmatter for direkte import i statiske nettsteder eller headless CMS.
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => copyText('tab-md', markdownExport, 'Markdown')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                    >
                                        {copiedKey === 'tab-md' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                                        <span>{copiedKey === 'tab-md' ? 'Kopiert!' : 'Kopier MD'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => downloadTextFile(`${article.slug}.md`, markdownExport, 'text/markdown;charset=utf-8')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                    >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>Last ned .md</span>
                                    </button>
                                </div>
                            </div>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] sm:text-xs leading-relaxed text-ink bg-sand/40 border border-sand-dark/30 rounded-2xl p-4 sm:p-5 max-h-[50vh] overflow-y-auto">
                                {markdownExport}
                            </pre>
                        </div>
                    )}

                    {tab === 'metadata' && (
                        <div className="space-y-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 space-y-1">
                                    <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">Byline</p>
                                    <p className="font-semibold text-ink">{byline}</p>
                                </div>
                                <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 space-y-1">
                                    <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">Publisert</p>
                                    <p className="font-semibold text-ink">
                                        {new Date(article.createdAt).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })} · {wordCount} ord · ca. {readingMinutes} min
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 space-y-1.5 sm:col-span-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">Kanonisk tagg (SEO)</p>
                                        <button
                                            type="button"
                                            onClick={() => copyText('canon-tag', canonicalTag, 'Kanonisk tagg')}
                                            className="text-fjord font-semibold hover:underline inline-flex items-center gap-1"
                                        >
                                            {copiedKey === 'canon-tag' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                            <span>{copiedKey === 'canon-tag' ? 'Kopiert!' : 'Kopier tagg'}</span>
                                        </button>
                                    </div>
                                    <code className="block text-[11px] font-mono text-ink break-all bg-white/80 rounded-lg px-2.5 py-1.5 border border-sand-dark/30">
                                        {canonicalTag}
                                    </code>
                                </div>
                                {article.regions && article.regions.length > 0 && (
                                    <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 space-y-1">
                                        <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">Regioner</p>
                                        <p className="text-ink font-medium">{article.regions.map(r => r.name).join(', ')}</p>
                                    </div>
                                )}
                                <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 space-y-1">
                                    <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">AI-merking (EU AI Act art. 50)</p>
                                    {article.aiDisclosure && article.aiDisclosure.level !== 'none' ? (
                                        <div className="pt-0.5">
                                            <AiDisclosureBadge disclosure={article.aiDisclosure} />
                                        </div>
                                    ) : (
                                        <p className="text-ink font-medium">Ingen AI brukt / ikke merket</p>
                                    )}
                                </div>
                            </div>

                            {/* Media kit */}
                            <div className="space-y-2.5">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-ink-300 flex items-center gap-1.5">
                                    <Camera className="w-3.5 h-3.5" />
                                    <span>Mediepakke og fotokreditering ({mediaItems.length})</span>
                                </h3>
                                {mediaItems.length === 0 ? (
                                    <p className="text-xs text-ink-300 bg-sand/30 border border-sand-dark/25 rounded-2xl p-3.5">
                                        Ingen bilder er lagt til i denne artikkelen.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {mediaItems.map((item, idx) => (
                                            <div key={idx} className="flex items-center gap-3 p-3 rounded-2xl border border-sand-dark/30 bg-sand/25">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                    src={item.src}
                                                    alt={item.alt || 'Artikkelbilde'}
                                                    className="w-16 h-12 rounded-xl object-cover border border-sand-dark/30 shrink-0"
                                                />
                                                <div className="min-w-0 flex-1 text-xs">
                                                    <p className="font-bold text-ink">
                                                        {item.kind === 'cover' ? 'Forsidebilde' : `Bilde i artikkel #${idx}`}
                                                    </p>
                                                    {item.caption && <p className="text-ink-400 truncate">{item.caption}</p>}
                                                    <p className="text-ink-300 font-medium truncate">{item.credit}</p>
                                                </div>
                                                <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => copyText(`img-credit-${idx}`, item.credit, 'Fotokreditering')}
                                                        className="px-2.5 py-1.5 rounded-lg border border-sand-dark/40 bg-white text-[11px] font-semibold text-ink hover:bg-sand/60"
                                                    >
                                                        Kopier credit
                                                    </button>
                                                    {!item.src.startsWith('data:') && (
                                                        <button
                                                            type="button"
                                                            onClick={() => copyText(`img-url-${idx}`, item.src, 'Bilde-URL')}
                                                            className="px-2.5 py-1.5 rounded-lg border border-sand-dark/40 bg-white text-[11px] font-semibold text-ink hover:bg-sand/60"
                                                        >
                                                            Kopier URL
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Sources */}
                            {article.sources && article.sources.length > 0 && (
                                <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5 text-xs space-y-1.5">
                                    <p className="font-bold uppercase tracking-wider text-ink-300 text-[10px]">Kilder</p>
                                    <ul className="list-disc pl-4 space-y-1 text-ink-500">
                                        {article.sources.map((s, idx) => <li key={idx} className="break-all">{s}</li>)}
                                    </ul>
                                </div>
                            )}

                            {/* Full JSON */}
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold uppercase tracking-wider text-ink-300">Rådata (JSON-pakke)</p>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => copyText('tab-json', jsonExport, 'JSON-pakke')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                        >
                                            {copiedKey === 'tab-json' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                                            <span>{copiedKey === 'tab-json' ? 'Kopiert!' : 'Kopier JSON'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => downloadTextFile(`${article.slug}.json`, jsonExport, 'application/json;charset=utf-8')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>Last ned .json</span>
                                        </button>
                                    </div>
                                </div>
                                <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-ink bg-sand/40 border border-sand-dark/30 rounded-2xl p-4 max-h-64 overflow-y-auto">
                                    {jsonExport}
                                </pre>
                            </div>
                        </div>
                    )}

                    {tab === 'credit' && (
                        <div className="space-y-5">
                            <div className="rounded-2xl border border-sand-dark/35 bg-sand/35 p-4 sm:p-5 space-y-3">
                                <h3 className="font-display font-bold text-ink text-base">Påkrevd kildehenvisning</h3>
                                <p className="text-xs sm:text-sm text-ink leading-relaxed bg-white rounded-xl p-3.5 border border-sand-dark/30">
                                    {creditLine}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={() => copyText('credit-box', creditLine, 'Krediteringstekst')}
                                        className="btn-universal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                                    >
                                        {copiedKey === 'credit-box' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                        <span>{copiedKey === 'credit-box' ? 'Kopiert!' : 'Kopier kreditering'}</span>
                                    </button>
                                    <a
                                        href={`/posts/${article.slug}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-sand-dark/50 bg-white text-xs font-semibold text-ink hover:bg-sand/60"
                                    >
                                        <span>Åpne originalartikkel</span>
                                        <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-sand-dark/35 bg-white p-4 sm:p-5 space-y-2.5 text-xs sm:text-sm text-ink-500">
                                <h3 className="font-display font-bold text-ink text-base">Vilkår for viderepublisering</h3>
                                <ul className="space-y-1.5 list-disc pl-5">
                                    <li>Forfatterbyline og eventuell organisasjonstilknytning skal beholdes uendret.</li>
                                    <li>Opprinnelseslenke til Ytre og anbefalt kanonisk tagg bør inkluderes ved nettpublisering.</li>
                                    <li>Fotografkreditering (<strong className="text-ink">Foto: navn</strong>) skal følge alle bilder.</li>
                                    <li>Meningsinnholdet kan ikke endres uten samtykke fra skribenten.</li>
                                    <li>Eventuell EU AI Act art. 50-merking skal videreføres synlig ved publisering.</li>
                                </ul>
                            </div>

                            {/* Log republication */}
                            <form onSubmit={handleRecordUsage} className="rounded-2xl border border-sand-dark/35 bg-white p-4 sm:p-5 space-y-3.5">
                                <div>
                                    <h3 className="font-display font-bold text-ink text-base">Meld fra om viderepublisering</h3>
                                    <p className="text-xs text-ink-400 mt-0.5">
                                        Registrer hvor artikkelen publiseres slik at skribenten får et varsel og oversikt i sin profil.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-300 mb-1">
                                            Publikasjon / redaksjon
                                        </label>
                                        <input
                                            type="text"
                                            value={pubName}
                                            onChange={e => setPubName(e.target.value)}
                                            required
                                            maxLength={100}
                                            placeholder="F.eks. Lokalavisen"
                                            className="input-nordic w-full text-xs sm:text-sm py-2.5"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-300 mb-1">
                                            Lenke til publisering (valgfritt)
                                        </label>
                                        <input
                                            type="url"
                                            value={pubUrl}
                                            onChange={e => setPubUrl(e.target.value)}
                                            placeholder="https://..."
                                            className="input-nordic w-full text-xs sm:text-sm py-2.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-300 mb-1">
                                        Kort merknad (valgfritt)
                                    </label>
                                    <input
                                        type="text"
                                        value={pubNote}
                                        onChange={e => setPubNote(e.target.value)}
                                        maxLength={300}
                                        placeholder="F.eks. planlagt i lørdagsutgaven / nettutgaven"
                                        className="input-nordic w-full text-xs sm:text-sm py-2.5"
                                    />
                                </div>
                                <div className="flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        className="btn-universal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold disabled:opacity-60"
                                    >
                                        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <SendHorizontal className="w-4 h-4" />}
                                        <span>Registrer og varsle skribent</span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}
                </div>
            </motion.div>
        </div>
    );
}
