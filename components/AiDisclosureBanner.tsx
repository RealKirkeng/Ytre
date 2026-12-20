import React from 'react';
import { Bot, Sparkles, CheckCircle2, Info } from 'lucide-react';
import { type AiDisclosure, getAiDisclosureMeta } from '@/lib/constants';

export function AiDisclosureBadge({
    disclosure,
    compact = false,
}: {
    disclosure?: AiDisclosure;
    compact?: boolean;
}) {
    if (!disclosure || disclosure.level === 'none') return null;
    const meta = getAiDisclosureMeta(disclosure.level);
    if (!meta) return null;

    const Icon = disclosure.level === 'proofread' ? Sparkles : Bot;

    return (
        <span
            className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${meta.badgeClass} ${
                compact ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'
            }`}
            title={`EU AI Act art. 50: ${meta.label}${disclosure.tool ? ` (${disclosure.tool})` : ''}`}
        >
            <Icon className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
            <span>{meta.shortLabel}</span>
        </span>
    );
}

export function AiDisclosureNotice({ disclosure }: { disclosure?: AiDisclosure }) {
    if (!disclosure || disclosure.level === 'none') return null;
    const meta = getAiDisclosureMeta(disclosure.level);
    if (!meta) return null;

    const Icon = disclosure.level === 'proofread' ? Sparkles : Bot;

    return (
        <aside
            aria-label="AI-deklarasjon i henhold til EUs AI-forordning"
            className="mb-6 rounded-2xl border border-sand-dark/50 bg-white/80 p-4 sm:p-5 shadow-card space-y-2.5"
        >
            <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}>
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>AI-deklarasjon: {meta.label}</span>
                </span>
                {disclosure.humanReviewed && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-green-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Gjennomgått og kvalitetssikret av forfatteren</span>
                    </span>
                )}
            </div>

            <p className="text-xs sm:text-sm text-ink-500 leading-relaxed">{meta.articleNotice}</p>

            {(disclosure.tool || disclosure.note) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-400">
                    {disclosure.tool && (
                        <span>
                            <strong className="text-ink font-semibold">Verktøy:</strong> {disclosure.tool}
                        </span>
                    )}
                    {disclosure.note && (
                        <span>
                            <strong className="text-ink font-semibold">Merknad:</strong> {disclosure.note}
                        </span>
                    )}
                </div>
            )}

            <p className="flex items-start gap-1.5 pt-2 border-t border-sand-dark/25 text-[11px] text-ink-300 leading-snug">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                    Merket i tråd med EUs AI-forordning (AI Act art. 50) om åpenhet ved bruk av kunstig intelligens i samfunnsdebatten.
                </span>
            </p>
        </aside>
    );
}
