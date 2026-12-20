'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft,
    UserCheck,
    ShieldAlert,
    CheckCircle2,
    Check,
    X,
    Loader2,
    ChevronDown,
    Flag,
    Clock,
    ThumbsUp,
    Scale,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { CATEGORY_LABEL, formatPhotoCredit } from '@/lib/constants';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';
import { ArticleBody } from '@/components/ArticleBody';
import { AiDisclosureBadge, AiDisclosureNotice } from '@/components/AiDisclosureBanner';
import type { AiDisclosure } from '@/lib/constants';

interface VerificationVote {
    verifierId: string;
    verifierName: string;
    decision: 'approve' | 'reject';
    reason?: 'reklame' | 'personhets' | 'hatytring' | 'annet';
    note?: string;
    createdAt: string;
}

interface QueueItem {
    id: string;
    slug: string;
    title: string;
    subtitle?: string;
    content: string;
    category: string;
    image_url?: string;
    imageCaption?: string;
    photographer?: string;
    authorId: string;
    authorName: string;
    createdAt: string;
    aiDisclosure?: AiDisclosure;
    moderation: {
        isClean: boolean;
        flaggedTerms: string[];
        riskScore: number;
    };
    votes: VerificationVote[];
    approveCount: number;
    rejectCount: number;
    myVote: VerificationVote | null;
    isOwnPost: boolean;
    escalatedToAdmin: boolean;
    escalationReason: string | null;
}

interface QueueStats {
    pendingTotal: number;
    readyForReview: number;
    escalatedCount: number;
    myReviewedCount: number;
}

const REJECT_REASONS = [
    { id: 'reklame' as const, label: 'Direkte reklame' },
    { id: 'personhets' as const, label: 'Personhets' },
    { id: 'hatytring' as const, label: 'Hatytring eller trusler' },
    { id: 'annet' as const, label: 'Annet' },
];

export default function VerifiseringPage() {
    const { user, loading: authLoading } = useAuth();
    const [items, setItems] = useState<QueueItem[]>([]);
    const [stats, setStats] = useState<QueueStats>({
        pendingTotal: 0,
        readyForReview: 0,
        escalatedCount: 0,
        myReviewedCount: 0,
    });
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<'ready' | 'done'>('ready');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [rejectingId, setRejectingId] = useState<string | null>(null);
    const [rejectReason, setRejectReason] = useState<'reklame' | 'personhets' | 'hatytring' | 'annet'>('reklame');
    const [rejectNote, setRejectNote] = useState('');
    const [submittingId, setSubmittingId] = useState<string | null>(null);
    const [rulesOpen, setRulesOpen] = useState(false);
    const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);

    const showToast = useCallback((msg: string, err = false) => {
        setToast({ msg, err });
        setTimeout(() => setToast(null), 4000);
    }, []);

    const fetchQueue = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/verifiers/queue', { cache: 'no-store' });
            if (!res.ok) {
                setLoading(false);
                return;
            }
            const data = await res.json();
            setItems(Array.isArray(data.items) ? data.items : []);
            if (data.stats) setStats(data.stats);
        } catch {
            showToast('Kunne ikke laste debattvert-køen.', true);
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        if (user && (user.isVerifier || user.isAdmin)) {
            fetchQueue();
        }
    }, [user, fetchQueue]);

    const submitVote = async (
        postId: string,
        decision: 'approve' | 'reject',
        reason?: 'reklame' | 'personhets' | 'hatytring' | 'annet',
        note?: string
    ) => {
        setSubmittingId(postId);
        try {
            const res = await fetch('/api/verifiers/queue', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ postId, decision, reason, note }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke lagre vurderingen.', true);
                return;
            }

            if (data.outcome === 'published') {
                showToast('3 godkjenninger nådd! Artikkelen er publisert.');
            } else if (data.outcome === 'rejected') {
                showToast('2 avvisninger nådd. Artikkelen er avvist.');
            } else if (data.outcome === 'escalated') {
                showToast('Saken er eskalert til redaksjonen for vurdering.');
            } else {
                showToast('Vurderingen din er registrert.');
            }

            setRejectingId(null);
            setRejectNote('');
            setExpandedId(null);
            fetchQueue();
        } catch {
            showToast('Nettverksfeil.', true);
        } finally {
            setSubmittingId(null);
        }
    };

    if (authLoading) {
        return (
            <div className="min-h-screen bg-sand flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
            </div>
        );
    }

    if (!user) {
        return (
            <div className="min-h-screen bg-sand flex flex-col items-center justify-center px-4 text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white border border-sand-dark/40 flex items-center justify-center shadow-sm">
                    <UserCheck className="w-6 h-6 text-ink-400" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">Logg inn for debattvert-køen</h1>
                <p className="text-sm text-ink-400 max-w-md">
                    Godkjente debattverter logger inn her for å gjøre en rask gjennomgang av nye innlegg før publisering.
                </p>
                <Link href="/auth/login" className="btn-universal px-6 py-2.5 rounded-xl text-sm font-semibold">
                    Logg inn
                </Link>
            </div>
        );
    }

    if (!user.isVerifier && !user.isAdmin) {
        return (
            <div className="min-h-screen bg-sand flex flex-col items-center justify-center px-4 text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white border border-sand-dark/40 flex items-center justify-center shadow-sm">
                    <ShieldAlert className="w-6 h-6 text-ink-400" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">Kun for debattverter</h1>
                <p className="text-sm text-ink-400 max-w-md">
                    Kontoen din har ikke debattvert-tilgang ennå. Vil du hjelpe til med å holde debatten åpen og hetsfri?
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                    <Link href="/bli-verifiserer" className="btn-universal px-5 py-2.5 rounded-xl text-sm font-semibold">
                        Søk om å bli debattvert
                    </Link>
                    <Link href="/" className="px-5 py-2.5 rounded-xl border border-sand-dark/50 bg-white text-sm font-semibold text-ink-400 hover:text-ink">
                        Til forsiden
                    </Link>
                </div>
            </div>
        );
    }

    const readyItems = items.filter(i => !i.myVote && !i.isOwnPost && !i.escalatedToAdmin);
    const doneItems = items.filter(i => Boolean(i.myVote) || i.isOwnPost || i.escalatedToAdmin);
    const shown = tab === 'ready' ? readyItems : doneItems;

    return (
        <div className="min-h-screen bg-sand px-4 sm:px-8 pt-20 sm:pt-24 pb-16">
            <div className="max-w-4xl mx-auto">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
                    <div>
                        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink mb-3 transition-colors">
                            <ArrowLeft className="w-4 h-4" /> Forsiden
                        </Link>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">Debattvert-kø</h1>
                            <span
                                className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full text-white"
                                style={{ backgroundColor: 'var(--btn-color)' }}
                            >
                                Debattvert
                            </span>
                        </div>
                        <p className="text-sm text-ink-400 mt-1.5 max-w-xl">
                            Rask sjekk på 1 til 2 minutter: godkjenn alt som ikke bryter de tre røde linjene. 3 godkjenninger publiserer, 2 avvisninger avslår.
                        </p>
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-ink">{stats.readyForReview}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Klar for din vurdering</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-ink">{stats.pendingTotal}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Totalt i køen</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-amber-600">{stats.escalatedCount}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Eskalert til admin</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-fjord">{stats.myReviewedCount}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Vurdert av deg</p>
                    </div>
                </div>

                {/* Collapsible 3 red lines & 3:2 rule reminder */}
                <div className="mb-6 rounded-2xl border border-sand-dark/40 bg-white/80 overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setRulesOpen(o => !o)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs sm:text-sm font-semibold text-ink hover:bg-sand/40 transition-colors"
                    >
                        <span className="inline-flex items-center gap-2">
                            <Scale className="w-4 h-4 text-fjord" />
                            <span>Huskeregel: De 3 røde linjene og 3:2-regelen</span>
                        </span>
                        <ChevronDown className={`w-4 h-4 text-ink-300 transition-transform ${rulesOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                        {rulesOpen && (
                            <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden border-t border-sand-dark/25"
                            >
                                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-ink-500">
                                    <div className="space-y-1">
                                        <p className="font-bold text-ink">Stopp kun dersom teksten bryter:</p>
                                        <p>1. Ingen direkte reklame eller salgspitch</p>
                                        <p>2. Ingen personhets eller sjikane av privatpersoner</p>
                                        <p>3. Ingen hatytringer eller trusler (Straffeloven § 185)</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="font-bold text-ink">3:2-konsensus:</p>
                                        <p>3 godkjenninger (uten risikoflagg) publiserer automatisk.</p>
                                        <p>2 avvisninger avslår innlegget.</p>
                                        <p>Ved uenighet eller risikoflagg eskaleres saken til redaksjonen.</p>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-sand-dark/30 mb-6 gap-6 overflow-x-auto no-scrollbar">
                    {([
                        { id: 'ready', label: 'Klar for vurdering', count: readyItems.length },
                        { id: 'done', label: 'Allerede vurdert / eskalert', count: doneItems.length },
                    ] as const).map(t => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id)}
                            className={`pb-3.5 text-xs sm:text-sm font-bold whitespace-nowrap relative flex items-center gap-1.5 transition-colors ${
                                tab === t.id ? 'text-fjord' : 'text-ink-300 hover:text-ink'
                            }`}
                        >
                            <span>{t.label}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                                tab === t.id ? 'bg-fjord/15 text-fjord' : 'bg-sand-dark/40 text-ink-400'
                            }`}>
                                {t.count}
                            </span>
                            {tab === t.id && <motion.div layoutId="verifier-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-fjord" />}
                        </button>
                    ))}
                </div>

                {loading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
                    </div>
                ) : shown.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-sand-dark/40 p-12 text-center shadow-card">
                        <CheckCircle2 className="w-8 h-8 text-green-600 mx-auto mb-3" />
                        <p className="font-display font-bold text-ink text-lg">
                            {tab === 'ready' ? 'Ingen innlegg venter på deg akkurat nå' : 'Ingen vurderte eller eskalerte saker i køen'}
                        </p>
                        <p className="text-sm text-ink-400 mt-1">
                            {tab === 'ready' ? 'Godt jobbet! Kom tilbake når nye innlegg sendes inn.' : 'Saker du har vurdert vises her til konsensus er nådd.'}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {shown.map(item => {
                            const words = countArticleWords(item.content || '');
                            const mins = estimateReadingMinutes(words) || 1;
                            const isExpanded = expandedId === item.id;
                            const isRejecting = rejectingId === item.id;
                            const coverCredit = formatPhotoCredit(item.photographer);

                            return (
                                <article
                                    key={item.id}
                                    className="bg-white rounded-3xl border border-sand-dark/40 overflow-hidden shadow-card"
                                >
                                    <div className="p-5 sm:p-6 space-y-4">
                                        {/* Top meta */}
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <span className="font-semibold text-ink-400">
                                                {CATEGORY_LABEL[item.category] || item.category}
                                            </span>
                                            <span className="text-ink-200">·</span>
                                            <span className="font-semibold text-ink">{item.authorName}</span>
                                            <span className="text-ink-200">·</span>
                                            <span className="text-ink-300 inline-flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                {new Date(item.createdAt).toLocaleDateString('nb-NO')} · ca. {mins} min
                                            </span>
                                            <AiDisclosureBadge disclosure={item.aiDisclosure} compact />
                                            {item.moderation.isClean ? (
                                                <span className="ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 text-[10px] font-bold">
                                                    <Check className="w-3 h-3" /> Ingen flaggede ord
                                                </span>
                                            ) : (
                                                <span className="ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                                                    <ShieldAlert className="w-3 h-3" /> Risikoflagg {item.moderation.riskScore}%
                                                </span>
                                            )}
                                        </div>

                                        {/* Escalation banner */}
                                        {item.escalatedToAdmin && (
                                            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                                                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                                                <span>
                                                    <strong>Eskalert til redaksjonen:</strong>{' '}
                                                    {item.escalationReason || 'Krever manuell gjennomgang.'}
                                                </span>
                                            </div>
                                        )}

                                        {/* Flagged terms */}
                                        {!item.moderation.isClean && item.moderation.flaggedTerms.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                <span className="text-red-700 font-semibold">Flaggede ord:</span>
                                                {item.moderation.flaggedTerms.map(term => (
                                                    <span key={term} className="px-2 py-0.5 rounded-md bg-red-100 text-red-700 font-bold border border-red-200">
                                                        {term}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {/* Title & subtitle */}
                                        <div>
                                            <h2 className="font-display font-bold text-ink text-xl leading-snug">
                                                {item.title}
                                            </h2>
                                            {item.subtitle && (
                                                <p className="text-sm text-ink-400 mt-1">{item.subtitle}</p>
                                            )}
                                        </div>

                                        {/* Vote progress */}
                                        <div className="flex flex-wrap items-center gap-3 text-xs bg-sand/40 border border-sand-dark/25 rounded-xl px-3.5 py-2">
                                            <span className="inline-flex items-center gap-1 font-semibold text-green-700">
                                                <ThumbsUp className="w-3.5 h-3.5" />
                                                Godkjent {item.approveCount}/3
                                            </span>
                                            <span className="text-sand-dark">·</span>
                                            <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                                <Flag className="w-3.5 h-3.5" />
                                                Avvist {item.rejectCount}/2
                                            </span>
                                            {item.myVote && (
                                                <span className="ml-auto font-bold text-fjord">
                                                    Din stemme: {item.myVote.decision === 'approve' ? 'Godkjent' : 'Avvist'}
                                                </span>
                                            )}
                                            {item.isOwnPost && (
                                                <span className="ml-auto font-bold text-ink-400">Eget innlegg</span>
                                            )}
                                        </div>

                                        {/* Expand full article toggle */}
                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-fjord hover:underline"
                                        >
                                            <span>{isExpanded ? 'Skjul hele teksten' : 'Les hele teksten før vurdering'}</span>
                                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                        </button>

                                        <AnimatePresence initial={false}>
                                            {isExpanded && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0 }}
                                                    animate={{ opacity: 1, height: 'auto' }}
                                                    exit={{ opacity: 0, height: 0 }}
                                                    className="overflow-hidden border-t border-sand-dark/25 pt-4 space-y-4"
                                                >
                                                    {item.image_url && (
                                                        <figure>
                                                            <div className="w-full h-52 rounded-2xl overflow-hidden bg-sand/40">
                                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                <img src={item.image_url} alt={item.imageCaption || item.title} className="w-full h-full object-cover" />
                                                            </div>
                                                            {(item.imageCaption || coverCredit) && (
                                                                <figcaption className="text-xs text-ink-400 mt-1.5 text-center italic">
                                                                    {item.imageCaption && <span>{item.imageCaption}</span>}
                                                                    {item.imageCaption && coverCredit && <span className="mx-1.5 not-italic opacity-50">·</span>}
                                                                    {coverCredit && <span className="not-italic font-medium text-ink-300">{coverCredit}</span>}
                                                                </figcaption>
                                                            )}
                                                        </figure>
                                                    )}
                                                    <AiDisclosureNotice disclosure={item.aiDisclosure} />
                                                    <div className="reading-body text-sm">
                                                        <ArticleBody content={item.content} />
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>

                                        {/* Voting actions */}
                                        {!item.myVote && !item.isOwnPost && !item.escalatedToAdmin && (
                                            <div className="pt-3 border-t border-sand-dark/25 space-y-3">
                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        disabled={submittingId === item.id}
                                                        onClick={() => submitVote(item.id, 'approve')}
                                                        className="btn-universal inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold disabled:opacity-60"
                                                    >
                                                        {submittingId === item.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                                        <span>Godkjenn innlegg</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={submittingId === item.id}
                                                        onClick={() => {
                                                            setRejectingId(isRejecting ? null : item.id);
                                                            setRejectReason('reklame');
                                                            setRejectNote('');
                                                        }}
                                                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-200 bg-white text-xs sm:text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                                                    >
                                                        <X className="w-4 h-4" />
                                                        <span>Bryter rød linje</span>
                                                    </button>
                                                </div>

                                                <AnimatePresence initial={false}>
                                                    {isRejecting && (
                                                        <motion.div
                                                            initial={{ opacity: 0, height: 0 }}
                                                            animate={{ opacity: 1, height: 'auto' }}
                                                            exit={{ opacity: 0, height: 0 }}
                                                            className="overflow-hidden"
                                                        >
                                                            <div className="rounded-2xl bg-red-50/70 border border-red-200 p-4 space-y-3">
                                                                <p className="text-xs font-bold text-red-900">Hvilken rød linje brytes?</p>
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {REJECT_REASONS.map(r => (
                                                                        <button
                                                                            key={r.id}
                                                                            type="button"
                                                                            onClick={() => setRejectReason(r.id)}
                                                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                                                                                rejectReason === r.id
                                                                                    ? 'bg-red-600 text-white border-red-600'
                                                                                    : 'bg-white border-red-200 text-red-700 hover:bg-red-100'
                                                                            }`}
                                                                        >
                                                                            {r.label}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                                <input
                                                                    type="text"
                                                                    value={rejectNote}
                                                                    onChange={e => setRejectNote(e.target.value)}
                                                                    maxLength={300}
                                                                    placeholder="Valgfri kort begrunnelse til redaksjonen…"
                                                                    className="w-full px-3 py-2 rounded-xl bg-white border border-red-200 text-xs text-ink outline-none focus:border-red-400"
                                                                />
                                                                <div className="flex gap-2">
                                                                    <button
                                                                        type="button"
                                                                        disabled={submittingId === item.id}
                                                                        onClick={() => submitVote(item.id, 'reject', rejectReason, rejectNote)}
                                                                        className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
                                                                    >
                                                                        Bekreft avvisning
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setRejectingId(null)}
                                                                        className="px-3 py-2 rounded-xl border border-red-200 bg-white text-xs text-red-700 hover:bg-red-100"
                                                                    >
                                                                        Avbryt
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>

            <AnimatePresence>
                {toast && (
                    <motion.div
                        initial={{ opacity: 0, y: 24 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 12 }}
                        className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[140] px-5 py-3 rounded-2xl text-white text-sm font-medium shadow-xl ${
                            toast.err ? 'bg-red-500' : 'bg-green-600'
                        }`}
                    >
                        {toast.msg}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
