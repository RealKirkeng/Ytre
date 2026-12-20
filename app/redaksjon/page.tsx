'use client';

import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft,
    Newspaper,
    Search,
    BadgeCheck,
    Lock,
    Unlock,
    Clock,
    CheckCircle2,
    XCircle,
    Loader2,
    Copy,
    ExternalLink,
    SendHorizontal,
    Inbox,
    Trash2,
    Rss,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { CATEGORIES, CATEGORY_LABEL } from '@/lib/constants';
import { type EditorialArticle, buildCreditLine } from '@/lib/editorial-export';
import { AiDisclosureBadge } from '@/components/AiDisclosureBanner';
import { LicensingPackModal } from '@/components/editorial/LicensingPackModal';
import { RequestLicenseModal } from '@/components/editorial/RequestLicenseModal';

interface LicensingRequestItem {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    authorName: string;
    publicationName: string;
    intendedUse: string;
    message: string;
    contactInfo?: string;
    status: 'pending' | 'approved' | 'rejected';
    authorReply?: string;
    openedPublicly?: boolean;
    createdAt: string;
    updatedAt?: string;
}

interface UsageLogItem {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    publicationName: string;
    publishedUrl?: string;
    note?: string;
    createdAt: string;
}

interface PortalStats {
    availableCount: number;
    openCount: number;
    approvedCount: number;
    requestableCount: number;
    pendingRequests: number;
    usageCount: number;
}

type PortalTab = 'available' | 'request' | 'requests';

function RedaksjonPageContent() {
    const { user, loading: authLoading } = useAuth();
    const searchParams = useSearchParams();
    const initialTab = searchParams.get('tab');

    const [tab, setTab] = useState<PortalTab>(
        initialTab === 'requests' ? 'requests' : initialTab === 'request' ? 'request' : 'available'
    );
    const [articles, setArticles] = useState<EditorialArticle[]>([]);
    const [requests, setRequests] = useState<LicensingRequestItem[]>([]);
    const [usageLogs, setUsageLogs] = useState<UsageLogItem[]>([]);
    const [stats, setStats] = useState<PortalStats>({
        availableCount: 0,
        openCount: 0,
        approvedCount: 0,
        requestableCount: 0,
        pendingRequests: 0,
        usageCount: 0,
    });
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [aiFilter, setAiFilter] = useState<'all' | 'no_ai' | 'with_ai'>('all');

    const [packArticle, setPackArticle] = useState<EditorialArticle | null>(null);
    const [requestArticle, setRequestArticle] = useState<EditorialArticle | null>(null);
    const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

    const showToast = useCallback((msg: string, isError = false) => {
        setToast({ msg, err: isError });
        setTimeout(() => setToast(null), 3500);
    }, []);

    useEffect(() => {
        if (initialTab === 'requests' || initialTab === 'request' || initialTab === 'available') {
            setTab(initialTab);
        }
    }, [initialTab]);

    const fetchPortalData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/editorial/posts', { cache: 'no-store' });
            if (!res.ok) {
                setLoading(false);
                return;
            }
            const data = await res.json();
            setArticles(Array.isArray(data.articles) ? data.articles : []);
            setRequests(Array.isArray(data.requests) ? data.requests : []);
            setUsageLogs(Array.isArray(data.usageLogs) ? data.usageLogs : []);
            if (data.stats) setStats(data.stats);
        } catch {
            showToast('Kunne ikke laste redaksjonsportalen.', true);
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        if (user && (user.isEditorial || user.isAdmin)) {
            fetchPortalData();
        }
    }, [user, fetchPortalData]);

    const requestByPostId = useMemo(() => {
        const map = new Map<string, LicensingRequestItem>();
        for (const r of requests) {
            if (!map.has(r.postId)) map.set(r.postId, r);
        }
        return map;
    }, [requests]);

    const matchesFilters = useCallback(
        (article: EditorialArticle, includeAiFilter: boolean) => {
            if (categoryFilter && article.category !== categoryFilter) return false;
            if (search.trim()) {
                const q = search.trim().toLowerCase();
                const hay = [
                    article.title,
                    article.subtitle || '',
                    article.authorName,
                    article.organization || '',
                    article.excerpt || '',
                ].join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            if (includeAiFilter) {
                const hasAi = Boolean(article.aiDisclosure && article.aiDisclosure.level !== 'none');
                if (aiFilter === 'no_ai' && hasAi) return false;
                if (aiFilter === 'with_ai' && !hasAi) return false;
            }
            return true;
        },
        [categoryFilter, search, aiFilter]
    );

    const availableArticles = useMemo(
        () =>
            articles
                .filter(a => a.accessType === 'open' || a.accessType === 'approved_request')
                .filter(a => matchesFilters(a, true)),
        [articles, matchesFilters]
    );

    const requestableArticles = useMemo(
        () =>
            articles
                .filter(a => a.accessType === 'request_required')
                .filter(a => matchesFilters(a, false)),
        [articles, matchesFilters]
    );

    const handleQuickCreditCopy = async (article: EditorialArticle) => {
        try {
            await navigator.clipboard.writeText(buildCreditLine(article));
            showToast('Kildehenvisning kopiert!');
        } catch {
            showToast('Kunne ikke kopiere automatisk.', true);
        }
    };

    const handleWithdraw = async (id: string) => {
        setWithdrawingId(id);
        try {
            const res = await fetch(`/api/licensing/requests?id=${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                showToast(data?.error || 'Kunne ikke trekke tilbake forespørselen.', true);
                return;
            }
            showToast('Forespørselen er trukket tilbake.');
            fetchPortalData();
        } catch {
            showToast('Nettverksfeil.', true);
        } finally {
            setWithdrawingId(null);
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
                    <Newspaper className="w-6 h-6 text-ink-400" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">Logg inn for Redaksjonsportalen</h1>
                <p className="text-sm text-ink-400 max-w-md">
                    Denne portalen er for samarbeidende redaksjoner og mediehus som ønsker tilgang til lisensierbare tekster fra Ytre.
                </p>
                <Link href="/auth/login" className="btn-universal px-6 py-2.5 rounded-xl text-sm font-semibold">
                    Logg inn
                </Link>
            </div>
        );
    }

    if (!user.isEditorial && !user.isAdmin) {
        return (
            <div className="min-h-screen bg-sand flex flex-col items-center justify-center px-4 text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white border border-sand-dark/40 flex items-center justify-center shadow-sm">
                    <Lock className="w-6 h-6 text-ink-400" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">Ingen tilgang til Redaksjonsportalen</h1>
                <p className="text-sm text-ink-400 max-w-md">
                    Denne siden er reservert for godkjente redaksjonskontoer og administratorer. Representerer du et mediehus?
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                    <Link href="/medielisensiering" className="btn-universal px-5 py-2.5 rounded-xl text-sm font-semibold">
                        Les om medielisensiering
                    </Link>
                    <Link href="/" className="px-5 py-2.5 rounded-xl border border-sand-dark/50 bg-white text-sm font-semibold text-ink-400 hover:text-ink">
                        Til forsiden
                    </Link>
                </div>
            </div>
        );
    }

    const defaultPubName = user.organization || user.name || 'Testredaksjonen';

    return (
        <div className="min-h-screen bg-sand px-4 sm:px-8 pt-20 sm:pt-24 pb-16">
            <div className="max-w-5xl mx-auto">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
                    <div>
                        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink mb-3 transition-colors">
                            <ArrowLeft className="w-4 h-4" /> Forsiden
                        </Link>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">Redaksjonsportal</h1>
                            <span
                                className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full text-white"
                                style={{ backgroundColor: 'var(--btn-color)' }}
                            >
                                Redaksjon
                            </span>
                        </div>
                        <p className="text-sm text-ink-400 mt-1.5 max-w-2xl">
                            Finn tekster med aktivert medielisensiering, kopier med korrekt kildehenvisning og metadata, eller send forespørsel direkte til skribenter.
                        </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="bg-white rounded-2xl border border-sand-dark/40 px-4 py-2.5 flex items-center gap-3 shadow-card">
                            <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-bold shrink-0"
                                style={{ backgroundColor: 'var(--btn-color)' }}
                            >
                                {defaultPubName.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-ink truncate">{defaultPubName}</p>
                                <p className="text-[11px] text-ink-300 truncate">{user.email}</p>
                            </div>
                        </div>
                        <a
                            href="/feed.xml?lisens=1"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-400 hover:text-fjord transition-colors px-2 py-1"
                        >
                            <Rss className="w-3.5 h-3.5" />
                            <span>RSS (lisensierbare)</span>
                        </a>
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-7">
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-ink">{stats.availableCount}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Klare til publisering</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-ink">{stats.requestableCount}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Krever forespørsel</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-fjord">{stats.pendingRequests}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Ventende forespørsler</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card">
                        <p className="text-2xl font-black text-ink">{stats.usageCount}</p>
                        <p className="text-xs text-ink-300 mt-0.5">Registrerte publiseringer</p>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-sand-dark/30 mb-6 gap-5 sm:gap-8 overflow-x-auto no-scrollbar">
                    {([
                        { id: 'available', label: 'Tilgjengelig for publisering', count: stats.availableCount },
                        { id: 'request', label: 'Be om lisensiering', count: stats.requestableCount },
                        { id: 'requests', label: 'Forespørsler og bruk', count: requests.length + usageLogs.length },
                    ] as const).map(t => {
                        const active = tab === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`pb-3.5 text-xs sm:text-sm font-bold whitespace-nowrap relative flex items-center gap-1.5 transition-colors shrink-0 ${
                                    active ? 'text-fjord' : 'text-ink-300 hover:text-ink'
                                }`}
                            >
                                <span>{t.label}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                                    active ? 'bg-fjord/15 text-fjord' : 'bg-sand-dark/40 text-ink-400'
                                }`}>
                                    {t.count}
                                </span>
                                {active && <motion.div layoutId="editorial-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-fjord" />}
                            </button>
                        );
                    })}
                </div>

                {/* Search & filters (tabs 1 & 2) */}
                {tab !== 'requests' && (
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-3.5 mb-6 flex flex-col sm:flex-row gap-3 shadow-card">
                        <div className="relative flex-1 min-w-0">
                            <Search className="w-4 h-4 text-ink-300 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="search"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Søk i tittel, skribent, organisasjon eller utdrag…"
                                className="w-full pl-9 pr-3 py-2 rounded-xl bg-sand/50 border border-sand-dark/40 text-xs sm:text-sm text-ink outline-none focus:border-fjord"
                            />
                        </div>
                        <select
                            value={categoryFilter}
                            onChange={e => setCategoryFilter(e.target.value)}
                            className="px-3 py-2 rounded-xl bg-sand/50 border border-sand-dark/40 text-xs sm:text-sm text-ink outline-none focus:border-fjord"
                        >
                            <option value="">Alle kategorier</option>
                            {CATEGORIES.map(c => (
                                <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                        </select>
                        {tab === 'available' && (
                            <select
                                value={aiFilter}
                                onChange={e => setAiFilter(e.target.value as 'all' | 'no_ai' | 'with_ai')}
                                className="px-3 py-2 rounded-xl bg-sand/50 border border-sand-dark/40 text-xs sm:text-sm text-ink outline-none focus:border-fjord"
                            >
                                <option value="all">Alle (AI-filter)</option>
                                <option value="no_ai">Kun uten AI-merking</option>
                                <option value="with_ai">Kun AI-merket</option>
                            </select>
                        )}
                    </div>
                )}

                {loading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
                    </div>
                ) : tab === 'available' ? (
                    availableArticles.length === 0 ? (
                        <div className="bg-white rounded-3xl border border-sand-dark/40 p-12 text-center shadow-card">
                            <Inbox className="w-8 h-8 text-ink-300 mx-auto mb-3" />
                            <p className="font-display font-bold text-ink text-lg">Ingen treff i lisensierbare tekster</p>
                            <p className="text-sm text-ink-400 mt-1">
                                Prøv å fjerne søkefiltre, eller send en forespørsel under fanen «Be om lisensiering».
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {availableArticles.map(article => (
                                <article
                                    key={article.id}
                                    className="bg-white rounded-3xl border border-sand-dark/40 overflow-hidden shadow-card flex flex-col"
                                >
                                    {article.image_url && (
                                        <div className="relative h-40 w-full bg-sand/40 overflow-hidden">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={article.image_url} alt={article.title} className="w-full h-full object-cover" />
                                        </div>
                                    )}
                                    <div className="p-5 flex-1 flex flex-col">
                                        <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                article.accessType === 'open'
                                                    ? 'bg-green-50 text-green-700 border-green-200'
                                                    : 'bg-fjord/10 text-fjord-dark border-fjord/30'
                                            }`}>
                                                <Unlock className="w-3 h-3" />
                                                <span>{article.accessType === 'open' ? 'Åpen lisens' : 'Godkjent'}</span>
                                            </span>
                                            <span className="text-[11px] font-medium text-ink-300">
                                                {CATEGORY_LABEL[article.category] || article.category}
                                            </span>
                                            <AiDisclosureBadge disclosure={article.aiDisclosure} compact />
                                            {article.isDemo && (
                                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sand text-ink-300 font-semibold">Demo</span>
                                            )}
                                        </div>

                                        <h2 className="font-display font-bold text-ink text-lg leading-snug mb-1.5">
                                            {article.title}
                                        </h2>
                                        <p className="text-xs text-ink-400 line-clamp-3 leading-relaxed mb-4 flex-1">
                                            {article.subtitle || article.excerpt}
                                        </p>

                                        <div className="text-xs text-ink-300 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className="font-semibold text-ink">{article.authorName}</span>
                                            <span>·</span>
                                            <span>{new Date(article.createdAt).toLocaleDateString('nb-NO')}</span>
                                            {article.regions && article.regions.length > 0 && (
                                                <>
                                                    <span>·</span>
                                                    <span>{article.regions.map(r => r.name).join(', ')}</span>
                                                </>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-sand-dark/25">
                                            <button
                                                type="button"
                                                onClick={() => setPackArticle(article)}
                                                className="btn-universal flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                                            >
                                                <BadgeCheck className="w-3.5 h-3.5" />
                                                <span>Åpne publiseringspakke</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleQuickCreditCopy(article)}
                                                title="Kopier ferdig kildehenvisning"
                                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-sand-dark/50 bg-sand/30 text-xs font-semibold text-ink hover:bg-sand/70 transition-colors"
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                                <span>Kreditering</span>
                                            </button>
                                            <Link
                                                href={`/posts/${article.slug}`}
                                                target="_blank"
                                                className="p-2 rounded-xl border border-sand-dark/40 text-ink-400 hover:text-ink hover:bg-sand/60 transition-colors"
                                                title="Les originalartikkel"
                                            >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                            </Link>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )
                ) : tab === 'request' ? (
                    requestableArticles.length === 0 ? (
                        <div className="bg-white rounded-3xl border border-sand-dark/40 p-12 text-center shadow-card">
                            <CheckCircle2 className="w-8 h-8 text-green-600 mx-auto mb-3" />
                            <p className="font-display font-bold text-ink text-lg">Ingen låste artikler matcher søket</p>
                            <p className="text-sm text-ink-400 mt-1">Alle treff er allerede åpne for medielisensiering.</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {requestableArticles.map(article => {
                                const existing = requestByPostId.get(article.id);
                                return (
                                    <div
                                        key={article.id}
                                        className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center gap-4"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sand text-ink-400 border border-sand-dark/40 text-[10px] font-bold">
                                                    <Lock className="w-3 h-3" />
                                                    <span>Krever samtykke</span>
                                                </span>
                                                <span className="text-xs text-ink-300">
                                                    {CATEGORY_LABEL[article.category] || article.category}
                                                </span>
                                                <span className="text-xs text-ink-300">·</span>
                                                <span className="text-xs font-semibold text-ink">{article.authorName}</span>
                                                <span className="text-xs text-ink-300">
                                                    · {new Date(article.createdAt).toLocaleDateString('nb-NO')}
                                                </span>
                                                {article.isDemo && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sand text-ink-300 font-semibold">Demo</span>
                                                )}
                                            </div>
                                            <Link href={`/posts/${article.slug}`} target="_blank" className="font-display font-bold text-ink text-base sm:text-lg hover:text-fjord transition-colors">
                                                {article.title}
                                            </Link>
                                            <p className="text-xs text-ink-400 mt-1 line-clamp-2 leading-relaxed">{article.excerpt}</p>
                                        </div>

                                        <div className="shrink-0 flex items-center gap-2">
                                            {existing?.status === 'pending' ? (
                                                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                                                    <Clock className="w-3.5 h-3.5" />
                                                    <span>Forespørsel sendt</span>
                                                </span>
                                            ) : existing?.status === 'rejected' ? (
                                                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-bold">
                                                    <XCircle className="w-3.5 h-3.5" />
                                                    <span>Avslått</span>
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setRequestArticle(article)}
                                                    className="btn-universal inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap"
                                                >
                                                    <SendHorizontal className="w-3.5 h-3.5" />
                                                    <span>Be om lisensiering</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                ) : (
                    <div className="space-y-8">
                        {/* Sent requests */}
                        <section className="space-y-3">
                            <h2 className="font-display font-bold text-ink text-lg">Sendte forespørsler ({requests.length})</h2>
                            {requests.length === 0 ? (
                                <p className="text-sm text-ink-300 bg-white rounded-2xl border border-sand-dark/40 p-6 text-center">
                                    Du har ikke sendt noen lisensforespørsler ennå.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {requests.map(r => (
                                        <div key={r.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-card space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                        r.status === 'approved'
                                                            ? 'bg-green-50 text-green-700 border-green-200'
                                                            : r.status === 'rejected'
                                                            ? 'bg-red-50 text-red-700 border-red-200'
                                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`}>
                                                        {r.status === 'approved' ? <CheckCircle2 className="w-3 h-3" /> : r.status === 'rejected' ? <XCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                                        <span>
                                                            {r.status === 'approved' ? 'Godkjent' : r.status === 'rejected' ? 'Avslått' : 'Venter på svar'}
                                                        </span>
                                                    </span>
                                                    <span className="text-xs text-ink-300">
                                                        {r.publicationName} · {r.intendedUse} · {new Date(r.createdAt).toLocaleDateString('nb-NO')}
                                                    </span>
                                                </div>
                                                {r.status === 'pending' && (
                                                    <button
                                                        type="button"
                                                        disabled={withdrawingId === r.id}
                                                        onClick={() => handleWithdraw(r.id)}
                                                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-300 hover:text-red-600 transition-colors"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                        <span>Trekk tilbake</span>
                                                    </button>
                                                )}
                                            </div>
                                            <div>
                                                <Link href={`/posts/${r.postSlug}`} target="_blank" className="font-display font-bold text-ink text-base hover:text-fjord transition-colors">
                                                    {r.postTitle}
                                                </Link>
                                                <p className="text-xs text-ink-400">Skribent: {r.authorName}</p>
                                            </div>
                                            <p className="text-xs text-ink-500 bg-sand/40 rounded-xl p-3 border border-sand-dark/25 italic">
                                                «{r.message}»
                                            </p>
                                            {r.authorReply && (
                                                <p className="text-xs text-ink bg-fjord/5 rounded-xl p-3 border border-fjord/20">
                                                    <strong>Svar fra skribent:</strong> {r.authorReply}
                                                </p>
                                            )}
                                            {r.status === 'approved' && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const found = articles.find(a => a.id === r.postId);
                                                        if (found) setPackArticle(found);
                                                    }}
                                                    className="btn-universal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                                                >
                                                    <BadgeCheck className="w-3.5 h-3.5" />
                                                    <span>Åpne publiseringspakke</span>
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Usage log */}
                        <section className="space-y-3">
                            <h2 className="font-display font-bold text-ink text-lg">Registrerte viderepubliseringer ({usageLogs.length})</h2>
                            {usageLogs.length === 0 ? (
                                <p className="text-sm text-ink-300 bg-white rounded-2xl border border-sand-dark/40 p-6 text-center">
                                    Ingen registrerte viderepubliseringer ennå. Du kan melde fra inne i hver artikkels publiseringspakke.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {usageLogs.map(log => (
                                        <div key={log.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="font-bold text-ink text-sm truncate">{log.postTitle}</p>
                                                <p className="text-xs text-ink-400">
                                                    {log.publicationName} · {new Date(log.createdAt).toLocaleDateString('nb-NO')}
                                                    {log.note ? ` · ${log.note}` : ''}
                                                </p>
                                            </div>
                                            {log.publishedUrl && (
                                                <a
                                                    href={log.publishedUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-xs font-semibold text-fjord hover:underline shrink-0"
                                                >
                                                    <span>Se publisering</span>
                                                    <ExternalLink className="w-3 h-3" />
                                                </a>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                )}
            </div>

            <AnimatePresence>
                {packArticle && (
                    <LicensingPackModal
                        article={packArticle}
                        defaultPublicationName={defaultPubName}
                        onClose={() => setPackArticle(null)}
                        onUsageRecorded={fetchPortalData}
                        showToast={showToast}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {requestArticle && (
                    <RequestLicenseModal
                        article={requestArticle}
                        defaultPublicationName={defaultPubName}
                        defaultContact={user.email}
                        onClose={() => setRequestArticle(null)}
                        onSubmitted={() => {
                            fetchPortalData();
                            setTab('requests');
                        }}
                        showToast={showToast}
                    />
                )}
            </AnimatePresence>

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

export default function RedaksjonPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-sand flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
                </div>
            }
        >
            <RedaksjonPageContent />
        </Suspense>
    );
}
