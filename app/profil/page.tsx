'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, PenLine, Check, X, Loader2, Clock, Menu, MessageCircle, User, ExternalLink, Newspaper, UserCheck, Bookmark, Trash2, UserMinus } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { CropModal } from '@/components/CropModal';
import { ReadingStatsSection } from '@/components/profile/ReadingStatsSection';
import type { ReadLogItem } from '@/lib/reading-stats';

interface BookmarkItem {
    postId: string;
    slug: string;
    title: string;
    subtitle?: string;
    category: string;
    authorId: string;
    authorName: string;
    image_url?: string;
    readTimeMinutes: number;
    savedAt: string;
}

interface FollowItem {
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    followedAt: string;
}

interface Post {
    id: string;
    title: string;
    slug: string;
    subtitle?: string;
    content: string;
    category: string;
    image_url?: string;
    status: 'pending' | 'published' | 'rejected' | 'draft' | 'unlisted';
    createdAt: string;
    updatedAt?: string;
    view_count: number;
    authorName: string;
    allowLicensing?: boolean;
}

interface LicensingRequestItem {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    publicationName: string;
    intendedUse: string;
    message: string;
    contactInfo?: string;
    status: 'pending' | 'approved' | 'rejected';
    authorReply?: string;
    openedPublicly?: boolean;
    createdAt: string;
}

interface LicensingUsageLogItem {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    publicationName: string;
    publishedUrl?: string;
    note?: string;
    createdAt: string;
}

interface Comment {
    id: string;
    postId: string;
    postSlug?: string;
    postTitle?: string;
    content: string;
    createdAt: string;
    authorName: string;
}

const CATEGORY_LABELS: Record<string, string> = {
    school: '📚 Skole', politics: '🗳️ Politikk', mental_health: '🧠 Psykisk helse',
    society: '🌍 Samfunn', environment: '🌱 Miljø', technology: '💻 Teknologi',
    infrastructure: '🏗️ Infrastruktur', culture: '🎭 Kultur', economy: '💰 Økonomi', rights: '⚖️ Rettigheter',
};

const STATUS_CONFIG = {
    pending: { label: 'Venter godkjenning', icon: Clock, color: 'text-amber-600  bg-amber-50  border-amber-200' },
    published: { label: 'Publisert', icon: Check, color: 'text-green-600  bg-green-50  border-green-200' },
    unlisted: { label: 'Avpublisert', icon: Clock, color: 'text-slate-600 bg-slate-100 border-slate-200' },
    rejected: { label: 'Avvist', icon: X, color: 'text-red-500    bg-red-50    border-red-200' },
    draft: { label: 'Utkast', icon: PenLine, color: 'text-ink-300    bg-sand      border-sand-dark/40' },
};

const THEMES = [
    { id: 'original', label: 'Nordisk Lys', color: 'bg-[#FDFBFA]' },
    { id: 'dark', label: 'Midnattsblå', color: 'bg-[#1A1612]' },
    { id: 'blue', label: 'Fjord Blå', color: 'bg-gradient-to-br from-[#5B89A8] to-[#8FA9BB]' },
    { id: 'purple', label: 'Lyng Lilla', color: 'bg-gradient-to-br from-[#A87B8E] to-[#C99FB1]' },
    { id: 'rose', label: 'Solnedgang', color: 'bg-gradient-to-br from-[#E8A598] to-[#F2D1C1]' },
    { id: 'pride', label: 'Stolt', color: 'bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500' },
];

type ProfileTab = 'posts' | 'reading' | 'comments' | 'licensing' | 'public' | 'settings';

function ProfilePageContent() {
    const { user, loading: authLoading, refreshUser } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryTab = searchParams.get('tab');
    const [posts, setPosts] = useState<Post[]>([]);
    const [myComments, setMyComments] = useState<Comment[]>([]);
    const [licensingRequests, setLicensingRequests] = useState<LicensingRequestItem[]>([]);
    const [licensingUsageLogs, setLicensingUsageLogs] = useState<LicensingUsageLogItem[]>([]);
    const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
    const [following, setFollowing] = useState<FollowItem[]>([]);
    const [readHistory, setReadHistory] = useState<ReadLogItem[]>([]);
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
    const [handlingReqId, setHandlingReqId] = useState<string | null>(null);
    const [togglingPostId, setTogglingPostId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<ProfileTab>(
        queryTab === 'settings'
            ? 'settings'
            : queryTab === 'reading'
            ? 'reading'
            : queryTab === 'comments'
            ? 'comments'
            : queryTab === 'licensing'
            ? 'licensing'
            : queryTab === 'public'
            ? 'public'
            : 'posts'
    );

    const [publicForm, setPublicForm] = useState({
        headline: '',
        bio: '',
        location: '',
        organization: '',
        website: '',
    });

    useEffect(() => {
        if (user) {
            setPublicForm({
                headline: user.headline || '',
                bio: user.bio || '',
                location: user.location || '',
                organization: user.organization || '',
                website: user.website || '',
            });
        }
    }, [user]);

    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab === 'settings' || tab === 'reading' || tab === 'comments' || tab === 'licensing' || tab === 'posts' || tab === 'public') {
            setActiveTab(tab);
        }
    }, [searchParams]);
    const [saving, setSaving] = useState(false);
    const [confirm, setConfirm] = useState<string | null>(null);
    const [toast, setToast] = useState('');
    const [toastErr, setToastErr] = useState(false);
    const [croppingImage, setCroppingImage] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const showToast = (msg: string, err = false) => {
        setToast(msg); setToastErr(err);
        setTimeout(() => setToast(''), 3500);
    };

    const fetchData = useCallback(async () => {
        if (!user) return;
        setLoading(true);
        try {
            const [pRes, cRes, lRes, eRes] = await Promise.all([
                fetch(`/api/posts?authorId=${user.id}`),
                fetch(`/api/comments?authorId=${user.id}`),
                fetch('/api/licensing/requests', { cache: 'no-store' }),
                fetch('/api/engagement', { cache: 'no-store' }),
            ]);
            if (pRes.ok) setPosts(await pRes.json());
            if (cRes.ok) setMyComments(await cRes.json());
            if (lRes.ok) {
                const lData = await lRes.json();
                setLicensingRequests(Array.isArray(lData.requests) ? lData.requests : []);
                setLicensingUsageLogs(Array.isArray(lData.usageLogs) ? lData.usageLogs : []);
            }
            if (eRes.ok) {
                const eData = await eRes.json();
                setBookmarks(Array.isArray(eData.bookmarks) ? eData.bookmarks : []);
                setFollowing(Array.isArray(eData.following) ? eData.following : []);
                setReadHistory(Array.isArray(eData.readHistory) ? eData.readHistory : []);
            }
        } catch (e) {
            console.error(e);
        }
        setLoading(false);
    }, [user]);

    const handleLicensingAction = async (
        id: string,
        action: 'approve' | 'approve_and_open' | 'reject'
    ) => {
        setHandlingReqId(id);
        try {
            const res = await fetch('/api/licensing/requests', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id,
                    action,
                    authorReply: (replyDrafts[id] || '').trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke oppdatere forespørselen.', true);
                return;
            }
            setReplyDrafts(prev => {
                const next = { ...prev };
                delete next[id];
                return next;
            });
            showToast(
                action === 'reject'
                    ? 'Forespørselen ble avslått. Redaksjonen er varslet.'
                    : action === 'approve_and_open'
                    ? 'Godkjent og åpnet for alle redaksjoner!'
                    : 'Forespørselen er godkjent! Redaksjonen er varslet.'
            );
            fetchData();
        } catch {
            showToast('Nettverksfeil.', true);
        } finally {
            setHandlingReqId(null);
        }
    };

    const togglePostLicensing = async (p: Post) => {
        setTogglingPostId(p.id);
        try {
            const res = await fetch('/api/posts', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: p.id, allowLicensing: !p.allowLicensing }),
            });
            if (!res.ok) {
                showToast('Kunne ikke oppdatere lisensstatus.', true);
                return;
            }
            setPosts(prev =>
                prev.map(x => (x.id === p.id ? { ...x, allowLicensing: !p.allowLicensing } : x))
            );
            showToast(
                !p.allowLicensing
                    ? 'Medielisensiering er nå aktivert for artikkelen.'
                    : 'Medielisensiering er nå slått av for artikkelen.'
            );
        } catch {
            showToast('Nettverksfeil.', true);
        } finally {
            setTogglingPostId(null);
        }
    };

    useEffect(() => { if (user) fetchData(); }, [user, fetchData]);

    const handleStatusChange = async (id: string, status: 'unlisted' | 'pending') => {
        setSaving(true);
        const res = await fetch('/api/posts', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, status }),
        });
        setSaving(false);
        if (res.ok) {
            showToast(status === 'unlisted' ? 'Innlegget er avpublisert (de-listet).' : 'Innlegget er sendt til godkjenning.');
            fetchData();
        } else {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || 'Feil ved statusendring.', true);
        }
    };

    const handleDelete = async (id: string) => {
        const res = await fetch('/api/posts', {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
        });
        if (res.ok) { showToast('Innlegget er slettet.'); setConfirm(null); fetchData(); }
        else showToast('Feil ved sletting.', true);
    };

    const handleRemoveBookmark = async (postId: string, slug: string) => {
        try {
            const res = await fetch('/api/engagement/bookmarks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ postId, slug }),
            });
            if (res.ok) {
                setBookmarks(prev => prev.filter(b => b.postId !== postId && b.slug !== slug));
                showToast('Fjernet fra leselisten.');
            } else {
                showToast('Kunne ikke fjerne bokmerket.', true);
            }
        } catch {
            showToast('Nettverksfeil.', true);
        }
    };

    const handleUnfollow = async (authorId: string) => {
        try {
            const res = await fetch('/api/engagement/follow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ authorId }),
            });
            if (res.ok) {
                setFollowing(prev => prev.filter(f => f.authorId !== authorId));
                showToast('Du følger ikke lenger denne skribenten.');
            } else {
                showToast('Kunne ikke oppdatere.', true);
            }
        } catch {
            showToast('Nettverksfeil.', true);
        }
    };

    const handleDeleteComment = async (id: string) => {
        try {
            const res = await fetch('/api/comments', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            if (res.ok) {
                setMyComments(prev => prev.filter(c => c.id !== id));
                showToast('Kommentaren er slettet.');
            } else {
                const err = await res.json().catch(() => ({}));
                showToast(err.error || 'Kunne ikke slette kommentaren.', true);
            }
        } catch {
            showToast('Nettverksfeil.', true);
        }
    };

    const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
            setCroppingImage(ev.target?.result as string);
        };
        reader.readAsDataURL(file);
    };

    const handleCropComplete = async (croppedBase64: string) => {
        setCroppingImage(null);
        setSaving(true);
        const res = await fetch('/api/auth/profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ avatarUrl: croppedBase64 }),
        });
        setSaving(false);
        if (res.ok) {
            showToast('Profilbilde oppdatert!');
            window.location.reload();
        } else showToast('Feil ved lagring.', true);
    };

    const updateSettings = async (data: any) => {
        setSaving(true);
        const res = await fetch('/api/auth/profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        setSaving(false);
        if (res.ok) {
            showToast('Innstillinger lagret!');
            window.location.reload();
        } else showToast('Feil ved lagring.', true);
    };

    const savePublicProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await fetch('/api/auth/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(publicForm),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                showToast('Offentlig profil oppdatert!');
                refreshUser();
            } else {
                showToast(data.error || 'Feil ved lagring.', true);
            }
        } catch {
            showToast('Nettverksfeil ved lagring.', true);
        } finally {
            setSaving(false);
        }
    };

    if (authLoading) return (
        <div className="min-h-screen flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-ink-300" />
        </div>
    );

    if (!user) return (
        <div className="min-h-[80vh] flex flex-col items-center justify-center gap-4 text-center px-4">
            <p className="text-5xl">🔒</p>
            <h1 className="font-display text-2xl font-bold text-ink">Logg inn for å se profilen din</h1>
            <Link href="/auth/login" className="mt-2 text-fjord text-sm hover:underline">Logg inn →</Link>
        </div>
    );

    const published = posts.filter(p => p.status === 'published').length;
    const pending = posts.filter(p => p.status === 'pending').length;
    const draftsCount = posts.filter(p => p.status === 'draft').length;
    const pendingLicensingCount = licensingRequests.filter(r => r.status === 'pending').length;

    return (
        <div className="min-h-screen bg-sand">
            <div className="max-w-3xl mx-auto px-4 sm:px-8 pt-20 sm:pt-24 pb-12">
                {/* Back */}
                <button onClick={() => router.back()} className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink mb-8 transition-colors">
                    <ArrowLeft className="w-4 h-4" /> Tilbake
                </button>

                {/* Profile header */}
                <div className="bg-white rounded-3xl border border-sand-dark/40 p-5 sm:p-6 mb-8"
                    style={{ boxShadow: '0 2px 20px rgba(26,22,18,0.07)' }}>

                    <div className="flex items-center gap-4 sm:gap-5">
                        <div className="relative group shrink-0">
                            {user.avatarUrl ? (
                                <img src={user.avatarUrl} alt={user.name}
                                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-sand-dark/40" />
                            ) : (
                                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-white text-xl sm:text-2xl font-black shadow-sm"
                                    style={{ backgroundColor: 'var(--btn-color)' }}>
                                    {user.name[0].toUpperCase()}
                                </div>
                            )}
                            <button onClick={() => fileRef.current?.click()}
                                className="absolute -bottom-1 -right-1 p-1.5 rounded-lg bg-white border border-sand-dark/50 shadow-sm text-ink-400 hover:text-fjord transition-colors">
                                <PenLine className="w-3.5 h-3.5" />
                            </button>
                            <input type="file" ref={fileRef} className="hidden" accept="image/*" onChange={handleAvatarFile} />
                        </div>

                        <div className="flex-1 min-w-0">
                            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink truncate">{user.name}</h1>
                            <p className="text-xs sm:text-sm text-ink-400 mt-0.5 truncate">{user.email}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                {user.isAdmin && (
                                    <span className="inline-block text-[10px] sm:text-xs bg-red-500 text-white px-2 py-0.5 rounded-full font-semibold">ADMIN</span>
                                )}
                                {user.isVerifier && (
                                    <span className="inline-block text-[10px] sm:text-xs bg-green-600 text-white px-2 py-0.5 rounded-full font-semibold">DEBATTVERT</span>
                                )}
                                {user.isEditorial && (
                                    <span
                                        className="inline-block text-[10px] sm:text-xs text-white px-2 py-0.5 rounded-full font-semibold"
                                        style={{ backgroundColor: 'var(--btn-color)' }}
                                    >
                                        REDAKSJON
                                    </span>
                                )}
                                {(user.isVerifier || user.isAdmin) && (
                                    <Link
                                        href="/verifisering"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-fjord hover:underline"
                                    >
                                        <UserCheck className="w-3 h-3" /> Åpne debattvert-køen
                                    </Link>
                                )}
                                {(user.isEditorial || user.isAdmin) && (
                                    <Link
                                        href="/redaksjon"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-fjord hover:underline"
                                    >
                                        <Newspaper className="w-3 h-3" /> Åpne Redaksjonsportalen
                                    </Link>
                                )}
                                <Link
                                    href={`/skribent/${encodeURIComponent(user.id)}`}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-fjord hover:underline"
                                >
                                    Se offentlig profil <ExternalLink className="w-3 h-3" />
                                </Link>
                            </div>
                        </div>

                        {/* Desktop Stats */}
                        <div className="hidden sm:flex gap-6 text-center shrink-0">
                            <div>
                                <p className="text-2xl font-black text-ink">{published}</p>
                                <p className="text-xs text-ink-300 mt-0.5">Publisert</p>
                            </div>
                            <div>
                                <p className="text-2xl font-black text-amber-500">{pending}</p>
                                <p className="text-xs text-ink-300 mt-0.5">Venter</p>
                            </div>
                            <div>
                                <p className="text-2xl font-black text-ink">{posts.reduce((s, p) => s + (p.view_count || 0), 0)}</p>
                                <p className="text-xs text-ink-300 mt-0.5">Visninger</p>
                            </div>
                        </div>
                    </div>

                    {/* Mobile Stats Row */}
                    <div className="flex sm:hidden justify-around pt-3.5 border-t border-sand-dark/20 mt-4 text-center">
                        <div>
                            <p className="text-lg font-black text-ink">{published}</p>
                            <p className="text-[10px] text-ink-300">Publisert</p>
                        </div>
                        <div>
                            <p className="text-lg font-black text-amber-500">{pending}</p>
                            <p className="text-[10px] text-ink-300">Venter</p>
                        </div>
                        <div>
                            <p className="text-lg font-black text-ink">{posts.reduce((s, p) => s + (p.view_count || 0), 0)}</p>
                            <p className="text-[10px] text-ink-300">Visninger</p>
                        </div>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-sand-dark/30 mb-8 gap-4 sm:gap-7 overflow-x-auto no-scrollbar">
                    {(['posts', 'reading', 'comments', 'licensing', 'public', 'settings'] as const).map(t => (
                        <button key={t} onClick={() => setActiveTab(t)}
                            className={`pb-3 sm:pb-4 text-xs sm:text-sm font-bold transition-all relative shrink-0 inline-flex items-center gap-1.5 ${activeTab === t ? 'text-fjord' : 'text-ink-300 hover:text-ink-500'}`}>
                            <span>
                                {t === 'posts'
                                    ? 'Mine innlegg'
                                    : t === 'reading'
                                    ? 'Leseliste & lesing'
                                    : t === 'comments'
                                    ? 'Mine kommentarer'
                                    : t === 'licensing'
                                    ? 'Lisensiering'
                                    : t === 'public'
                                    ? 'Offentlig profil'
                                    : 'Innstillinger'}
                            </span>
                            {t === 'reading' && bookmarks.length > 0 && (
                                <span className="bg-fjord/15 text-fjord text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                                    {bookmarks.length}
                                </span>
                            )}
                            {t === 'licensing' && pendingLicensingCount > 0 && (
                                <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                                    {pendingLicensingCount}
                                </span>
                            )}
                            {activeTab === t && <motion.div layoutId="tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-fjord" />}
                        </button>
                    ))}
                </div>

                {activeTab === 'reading' && (
                    <div className="space-y-8">
                        <ReadingStatsSection readHistory={readHistory} />

                        {/* Lagrede artikler (bokmerker) */}
                        <section className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h2 className="font-display font-bold text-ink text-lg flex items-center gap-2">
                                        <Bookmark className="w-5 h-5 text-fjord shrink-0" />
                                        <span>Lagrede artikler</span>
                                    </h2>
                                    <p className="text-xs text-ink-300 mt-0.5">
                                        Artikler du har lagret for å lese senere.
                                    </p>
                                </div>
                                <span className="text-xs font-semibold text-ink-300">{bookmarks.length} lagret</span>
                            </div>

                            {bookmarks.length === 0 ? (
                                <div className="text-center py-12 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                                    <Bookmark className="w-8 h-8 mx-auto mb-2 opacity-25" />
                                    <p className="text-sm font-medium">Leselisten din er tom ennå.</p>
                                    <p className="text-xs mt-1">Trykk på «Lagre» inne på en artikkel for å samle den her.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {bookmarks.map(b => (
                                        <div
                                            key={`${b.postId}-${b.slug}`}
                                            className="bg-white rounded-2xl border border-sand-dark/30 p-4 shadow-sm flex items-center justify-between gap-4"
                                        >
                                            <Link href={`/posts/${b.slug}`} className="flex items-center gap-3.5 min-w-0 flex-1 group">
                                                <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-sand-dark/30 bg-sand/60">
                                                    {b.image_url ? (
                                                        <img src={b.image_url} alt="" className="w-full h-full object-cover" />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center text-fjord font-bold text-base bg-fjord/10">
                                                            {(b.title || 'Y')[0].toUpperCase()}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-ink-300 mb-0.5">
                                                        <span className="font-semibold text-ink-400">{CATEGORY_LABELS[b.category] || b.category}</span>
                                                        <span>·</span>
                                                        <span>ca. {b.readTimeMinutes} min</span>
                                                    </div>
                                                    <h3 className="font-bold text-ink text-sm sm:text-base truncate group-hover:text-fjord transition-colors">
                                                        {b.title}
                                                    </h3>
                                                    <p className="text-xs text-ink-300 truncate">av {b.authorName}</p>
                                                </div>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveBookmark(b.postId, b.slug)}
                                                className="p-2 rounded-lg text-ink-300 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                                                title="Fjern fra leselisten"
                                            >
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Skribenter du følger */}
                        <section className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h2 className="font-display font-bold text-ink text-lg flex items-center gap-2">
                                        <UserCheck className="w-5 h-5 text-fjord shrink-0" />
                                        <span>Skribenter du følger</span>
                                    </h2>
                                    <p className="text-xs text-ink-300 mt-0.5">
                                        Du får varsel i bjella når disse skribentene publiserer noe nytt.
                                    </p>
                                </div>
                                <span className="text-xs font-semibold text-ink-300">{following.length} følger</span>
                            </div>

                            {following.length === 0 ? (
                                <div className="text-center py-12 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                                    <UserCheck className="w-8 h-8 mx-auto mb-2 opacity-25" />
                                    <p className="text-sm font-medium">Du følger ingen skribenter ennå.</p>
                                    <p className="text-xs mt-1">Klikk «Følg» på en artikkel eller inne på en skribentprofil.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {following.map(f => (
                                        <div
                                            key={f.authorId}
                                            className="bg-white rounded-2xl border border-sand-dark/30 p-4 shadow-sm flex items-center justify-between gap-3"
                                        >
                                            <Link
                                                href={`/skribent/${encodeURIComponent(f.authorId)}`}
                                                className="flex items-center gap-3 min-w-0 flex-1 group"
                                            >
                                                {f.authorAvatar ? (
                                                    <img
                                                        src={f.authorAvatar}
                                                        alt=""
                                                        className="w-10 h-10 rounded-full object-cover border border-sand-dark/40 shrink-0"
                                                    />
                                                ) : (
                                                    <div
                                                        className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
                                                        style={{ backgroundColor: 'var(--btn-color)' }}
                                                    >
                                                        {(f.authorName || 'S')[0].toUpperCase()}
                                                    </div>
                                                )}
                                                <div className="min-w-0">
                                                    <p className="font-bold text-ink text-sm truncate group-hover:text-fjord transition-colors">
                                                        {f.authorName}
                                                    </p>
                                                    <p className="text-[11px] text-ink-300">
                                                        Fulgte {new Date(f.followedAt).toLocaleDateString('nb-NO')}
                                                    </p>
                                                </div>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => handleUnfollow(f.authorId)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sand-dark/50 text-[11px] font-semibold text-ink-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors shrink-0"
                                                title="Slutt å følge"
                                            >
                                                <UserMinus className="w-3.5 h-3.5" />
                                                <span>Slutt</span>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                )}

                {activeTab === 'posts' && (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between mb-2">
                            <h2 className="font-display font-bold text-ink text-lg">Publiseringer</h2>
                            <Link href="/skriv"
                                className="btn-universal flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold shadow-sm active:scale-95">
                                <PenLine className="w-4 h-4" /> Nytt innlegg
                            </Link>
                        </div>

                        {pending > 0 && (
                            <div className="px-4 py-3 rounded-2xl border border-amber-200 bg-amber-50 text-sm text-amber-700 flex items-center gap-2">
                                <Clock className="w-4 h-4 shrink-0" />
                                <span>Du har <strong>{pending}</strong> innlegg som venter på vurdering.</span>
                            </div>
                        )}

                        {draftsCount > 0 && (
                            <div className="px-4 py-3 rounded-2xl border border-fjord/25 bg-fjord/5 text-sm text-ink-400 flex items-center gap-2">
                                <PenLine className="w-4 h-4 text-fjord shrink-0" />
                                <span>
                                    Du har <strong>{draftsCount}</strong> {draftsCount === 1 ? 'utkast' : 'utkast'} lagret på kontoen din som du kan fortsette på fra hvilken som helst enhet.
                                </span>
                            </div>
                        )}

                        {loading ? (
                            <div className="flex justify-center py-20 text-ink-200"><Loader2 className="w-6 h-6 animate-spin" /></div>
                        ) : posts.length === 0 ? (
                            <div className="text-center py-20 bg-white/50 rounded-3xl border border-dashed border-sand-dark/60">
                                <p className="text-4xl mb-4">✍️</p>
                                <p className="text-sm font-medium text-ink-400">Du har ikke skrevet noe ennå.</p>
                                <Link href="/skriv" className="text-fjord text-sm mt-2 inline-block font-semibold hover:underline">Skriv ditt første innlegg →</Link>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {posts.map(p => {
                                    const sc = STATUS_CONFIG[p.status] ?? STATUS_CONFIG.draft;
                                    const StatusIcon = sc.icon;
                                    return (
                                        <motion.div key={p.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                            className="bg-white rounded-2xl border border-sand-dark/30 overflow-hidden shadow-sm">
                                            <div className="p-4 flex items-center justify-between gap-4">
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 border border-sand-dark/30 bg-sand/60">
                                                        {p.image_url ? (
                                                            <img
                                                                src={p.image_url}
                                                                alt=""
                                                                className="w-full h-full object-cover"
                                                            />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center text-fjord font-bold text-lg bg-fjord/10">
                                                                {user.name ? user.name[0].toUpperCase() : 'Y'}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${sc.color}`}>
                                                                <StatusIcon className="w-2.5 h-2.5" /> {sc.label}
                                                            </span>
                                                            <span className="text-[10px] text-ink-300">{new Date(p.createdAt).toLocaleDateString('nb-NO')}</span>
                                                        </div>
                                                        <h3 className="font-bold text-ink text-sm sm:text-base truncate">{p.title}</h3>
                                                        {p.subtitle && (
                                                            <p className="text-xs text-ink-300 truncate hidden sm:block mt-0.5">{p.subtitle}</p>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    {p.status === 'published' && (
                                                        <button
                                                            onClick={() => handleStatusChange(p.id, 'unlisted')}
                                                            disabled={saving}
                                                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-[11px] font-semibold transition-colors disabled:opacity-50"
                                                            title="Skjul innlegget fra forsiden"
                                                        >
                                                            Avpubliser
                                                        </button>
                                                    )}
                                                    {(p.status === 'unlisted' || p.status === 'draft') && (
                                                        <button
                                                            onClick={() => handleStatusChange(p.id, 'pending')}
                                                            disabled={saving}
                                                            className="px-2.5 py-1.5 rounded-lg border border-fjord/30 text-fjord hover:bg-fjord/10 text-[11px] font-semibold transition-colors disabled:opacity-50"
                                                            title="Send til redaksjonell godkjenning"
                                                        >
                                                            Send til godkjenning
                                                        </button>
                                                    )}
                                                    {p.status === 'draft' ? (
                                                        <Link
                                                            href={`/skriv?rediger=${encodeURIComponent(p.id)}`}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fjord/10 text-fjord hover:bg-fjord/20 text-[11px] font-semibold transition-colors"
                                                            title="Fortsett i skriveverktøy"
                                                        >
                                                            <PenLine className="w-3.5 h-3.5" />
                                                            <span>Fortsett</span>
                                                        </Link>
                                                    ) : (
                                                        <Link
                                                            href={`/skriv?rediger=${encodeURIComponent(p.id)}`}
                                                            className="p-2 rounded-lg hover:bg-sand transition-colors"
                                                            title="Rediger i skriveverktøy"
                                                        >
                                                            <PenLine className="w-4 h-4 text-ink-300" />
                                                        </Link>
                                                    )}
                                                    <button onClick={() => setConfirm(p.id)} className="p-2 rounded-lg hover:bg-red-50 group transition-colors" title="Slett"><X className="w-4 h-4 text-ink-300 group-hover:text-red-500" /></button>
                                                </div>
                                            </div>
                                            <AnimatePresence>
                                                {confirm === p.id && (
                                                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                                        className="border-t border-red-100 bg-red-50 px-4 py-3 flex items-center justify-between gap-2">
                                                        <p className="text-xs sm:text-sm text-red-700 font-medium">Slette dette innlegget permanent?</p>
                                                        <div className="flex gap-2 shrink-0">
                                                            <button onClick={() => handleDelete(p.id)} className="px-3 py-1.5 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600">Slett</button>
                                                            <button onClick={() => setConfirm(null)} className="px-3 py-1.5 rounded-lg border border-red-200 text-red-500 text-xs hover:bg-red-100">Avbryt</button>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'comments' && (
                    <div className="space-y-4">
                        <h2 className="font-display font-bold text-ink text-lg mb-4">Mine kommentarer</h2>
                        {myComments.length === 0 ? (
                            <div className="text-center py-20 bg-white/50 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                                <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-20" />
                                <p className="text-sm">Du har ikke kommentert på noen innlegg ennå.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {myComments.map(c => (
                                    <div key={c.id} className="bg-white rounded-2xl border border-sand-dark/30 p-4 shadow-sm">
                                        {c.postTitle && (
                                            <p className="text-xs font-semibold text-ink mb-1 truncate">
                                                På «{c.postTitle}»
                                            </p>
                                        )}
                                        <p className="text-sm text-ink-500 mb-2 leading-relaxed italic">"{c.content}"</p>
                                        <div className="flex items-center justify-between text-[10px] text-ink-300 font-bold uppercase tracking-widest gap-3">
                                            <span>Kommentert {new Date(c.createdAt).toLocaleDateString('nb-NO')}</span>
                                            <div className="flex items-center gap-3">
                                                <Link href={`/posts/${c.postSlug || c.postId}`} className="text-fjord hover:underline">Se i tråd →</Link>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteComment(c.id)}
                                                    className="inline-flex items-center gap-1 text-ink-300 hover:text-red-600 transition-colors"
                                                    title="Slett kommentar"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    <span>Slett</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'licensing' && (
                    <div className="space-y-8">
                        {/* Incoming licensing requests */}
                        <section className="space-y-3">
                            <div>
                                <h2 className="font-display font-bold text-ink text-lg">Forespørsler fra redaksjoner</h2>
                                <p className="text-xs sm:text-sm text-ink-400 mt-0.5">
                                    Her ser du redaksjoner som ber om tillatelse til å viderepublisere artiklene dine med full byline og henvisning til Ytre.
                                </p>
                            </div>
                            {licensingRequests.length === 0 ? (
                                <div className="text-center py-12 bg-white rounded-3xl border border-sand-dark/30 text-ink-300">
                                    <Newspaper className="w-8 h-8 mx-auto mb-3 opacity-30" />
                                    <p className="text-sm">Ingen lisensforespørsler ennå.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {licensingRequests.map(reqItem => (
                                        <div key={reqItem.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-sm space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                        reqItem.status === 'approved'
                                                            ? 'bg-green-50 text-green-700 border-green-200'
                                                            : reqItem.status === 'rejected'
                                                            ? 'bg-red-50 text-red-700 border-red-200'
                                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`}>
                                                        {reqItem.status === 'approved' ? 'Godkjent' : reqItem.status === 'rejected' ? 'Avslått' : 'Venter på svar'}
                                                    </span>
                                                    <span className="text-xs font-bold text-ink">{reqItem.publicationName}</span>
                                                    <span className="text-xs text-ink-300">· {reqItem.intendedUse}</span>
                                                </div>
                                                <span className="text-[11px] text-ink-300">
                                                    {new Date(reqItem.createdAt).toLocaleDateString('nb-NO')}
                                                </span>
                                            </div>

                                            <div>
                                                <Link href={`/posts/${reqItem.postSlug}`} className="font-display font-bold text-ink text-base hover:text-fjord transition-colors">
                                                    «{reqItem.postTitle}»
                                                </Link>
                                                {reqItem.contactInfo && (
                                                    <p className="text-[11px] text-ink-300 mt-0.5">Kontakt: {reqItem.contactInfo}</p>
                                                )}
                                            </div>

                                            <p className="text-xs sm:text-sm text-ink-500 bg-sand/40 rounded-xl p-3 border border-sand-dark/25 italic leading-relaxed">
                                                «{reqItem.message}»
                                            </p>

                                            {reqItem.status === 'pending' ? (
                                                <div className="space-y-2.5 pt-1">
                                                    <input
                                                        type="text"
                                                        value={replyDrafts[reqItem.id] || ''}
                                                        onChange={e => setReplyDrafts(prev => ({ ...prev, [reqItem.id]: e.target.value }))}
                                                        maxLength={400}
                                                        placeholder="Valgfritt svar til redaksjonen…"
                                                        className="input-nordic w-full text-xs sm:text-sm py-2"
                                                    />
                                                    <div className="flex flex-wrap gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={handlingReqId === reqItem.id}
                                                            onClick={() => handleLicensingAction(reqItem.id, 'approve')}
                                                            className="btn-universal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60"
                                                        >
                                                            {handlingReqId === reqItem.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                                            <span>Godkjenn for denne redaksjonen</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={handlingReqId === reqItem.id}
                                                            onClick={() => handleLicensingAction(reqItem.id, 'approve_and_open')}
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sand-dark/50 bg-sand/40 text-xs font-semibold text-ink hover:bg-sand/80 disabled:opacity-60"
                                                        >
                                                            <span>Godkjenn og åpne for alle</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={handlingReqId === reqItem.id}
                                                            onClick={() => handleLicensingAction(reqItem.id, 'reject')}
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-white text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                                                        >
                                                            <X className="w-3.5 h-3.5" />
                                                            <span>Avslå</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : reqItem.authorReply ? (
                                                <p className="text-xs text-ink-400">
                                                    <strong className="text-ink">Ditt svar:</strong> {reqItem.authorReply}
                                                </p>
                                            ) : null}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Toggle licensing on published articles */}
                        <section className="space-y-3">
                            <div>
                                <h2 className="font-display font-bold text-ink text-lg">Medielisensiering på dine publiserte artikler</h2>
                                <p className="text-xs sm:text-sm text-ink-400 mt-0.5">
                                    Når medielisensiering er aktivert, kan samarbeidende redaksjoner hente artikkelen med kildehenvisning i Redaksjonsportalen.
                                </p>
                            </div>
                            {posts.filter(p => p.status === 'published').length === 0 ? (
                                <p className="text-sm text-ink-300 bg-white rounded-2xl border border-sand-dark/30 p-5 text-center">
                                    Du har ingen publiserte artikler ennå.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {posts.filter(p => p.status === 'published').map(p => (
                                        <div key={p.id} className="bg-white rounded-2xl border border-sand-dark/30 p-4 shadow-sm flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <Link href={`/posts/${p.slug}`} className="font-semibold text-ink text-sm hover:text-fjord truncate block">
                                                    {p.title}
                                                </Link>
                                                <p className="text-[11px] text-ink-300 mt-0.5">
                                                    {CATEGORY_LABELS[p.category] || p.category} · {new Date(p.createdAt).toLocaleDateString('nb-NO')}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={togglingPostId === p.id}
                                                onClick={() => togglePostLicensing(p)}
                                                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all shrink-0 disabled:opacity-60 ${
                                                    p.allowLicensing
                                                        ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'
                                                        : 'bg-sand text-ink-400 border-sand-dark/50 hover:text-ink'
                                                }`}
                                            >
                                                {togglingPostId === p.id ? 'Lagrer…' : p.allowLicensing ? 'Aktivert' : 'Av'}
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Republication logs */}
                        <section className="space-y-3">
                            <h2 className="font-display font-bold text-ink text-lg">Registrerte viderepubliseringer</h2>
                            {licensingUsageLogs.length === 0 ? (
                                <p className="text-sm text-ink-300 bg-white rounded-2xl border border-sand-dark/30 p-5 text-center">
                                    Ingen viderepubliseringer er registrert på artiklene dine ennå.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {licensingUsageLogs.map(log => (
                                        <div key={log.id} className="bg-white rounded-2xl border border-sand-dark/30 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="font-semibold text-ink text-sm truncate">{log.postTitle}</p>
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
                                                    <span>Åpne sak</span>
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

                {activeTab === 'public' && (
                    <div className="bg-white rounded-3xl border border-sand-dark/30 p-6 sm:p-8 shadow-sm space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="font-display font-bold text-ink text-lg">Offentlig skribentprofil</h2>
                                <p className="text-xs sm:text-sm text-ink-400 mt-0.5">
                                    Dette vises på din offentlige profilside sammen med artiklene dine. E-posten din vises aldri offentlig.
                                </p>
                            </div>
                            <Link
                                href={`/skribent/${encodeURIComponent(user.id)}`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-fjord hover:underline"
                            >
                                Åpne profilside <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                        </div>

                        <form onSubmit={savePublicProfile} className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-ink-400 mb-1.5">Kort tittel / rolle</label>
                                <input
                                    type="text"
                                    value={publicForm.headline}
                                    onChange={e => setPublicForm(f => ({ ...f, headline: e.target.value }))}
                                    maxLength={80}
                                    placeholder="F.eks. Student, ungdomsskribent eller lokalpolitiker"
                                    className="input-nordic w-full text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-ink-400 mb-1.5">Bio</label>
                                <textarea
                                    value={publicForm.bio}
                                    onChange={e => setPublicForm(f => ({ ...f, bio: e.target.value }))}
                                    maxLength={300}
                                    rows={4}
                                    placeholder="Fortell kort hvem du er og hva du liker å skrive om…"
                                    className="input-nordic w-full text-sm resize-none"
                                />
                                <p className="text-[11px] text-ink-300 mt-1 text-right">{publicForm.bio.length} / 300</p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-ink-400 mb-1.5">Sted / fylke</label>
                                    <input
                                        type="text"
                                        value={publicForm.location}
                                        onChange={e => setPublicForm(f => ({ ...f, location: e.target.value }))}
                                        maxLength={60}
                                        placeholder="F.eks. Bergen"
                                        className="input-nordic w-full text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-ink-400 mb-1.5">Organisasjon / skole</label>
                                    <input
                                        type="text"
                                        value={publicForm.organization}
                                        onChange={e => setPublicForm(f => ({ ...f, organization: e.target.value }))}
                                        maxLength={80}
                                        placeholder="Valgfritt"
                                        className="input-nordic w-full text-sm"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-ink-400 mb-1.5">Nettside / lenke (valgfritt)</label>
                                <input
                                    type="url"
                                    value={publicForm.website}
                                    onChange={e => setPublicForm(f => ({ ...f, website: e.target.value }))}
                                    maxLength={200}
                                    placeholder="https://…"
                                    className="input-nordic w-full text-sm"
                                />
                            </div>

                            {/* Compact live preview */}
                            <div className="rounded-2xl bg-sand/40 border border-sand-dark/25 p-4">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-300 mb-2">
                                    Forhåndsvisning
                                </p>
                                <div className="flex items-start gap-3">
                                    {user.avatarUrl ? (
                                        <img src={user.avatarUrl} alt="" className="w-11 h-11 rounded-xl object-cover border border-sand-dark/40 shrink-0" />
                                    ) : (
                                        <div
                                            className="w-11 h-11 rounded-xl flex items-center justify-center text-white text-base font-bold shrink-0"
                                            style={{ backgroundColor: 'var(--btn-color)' }}
                                        >
                                            {user.name[0].toUpperCase()}
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        <p className="font-display font-bold text-ink text-sm truncate">{user.name}</p>
                                        {publicForm.headline && (
                                            <p className="text-xs font-medium text-fjord truncate">{publicForm.headline}</p>
                                        )}
                                        {publicForm.bio && (
                                            <p className="text-xs text-ink-500 mt-1 line-clamp-2">{publicForm.bio}</p>
                                        )}
                                        {(publicForm.organization || publicForm.location) && (
                                            <p className="text-[11px] text-ink-300 mt-1">
                                                {[publicForm.organization, publicForm.location].filter(Boolean).join(' · ')}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-2">
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="btn-universal inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold shadow-sm disabled:opacity-60"
                                >
                                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Lagre offentlig profil
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {activeTab === 'settings' && (
                    <div className="space-y-8 bg-white rounded-3xl border border-sand-dark/30 p-8 shadow-sm">
                        <section>
                            <div className="flex items-center gap-2 mb-6">
                                <Menu className="w-5 h-5 text-fjord" />
                                <h2 className="font-display font-bold text-ink text-lg">Fargetema</h2>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {THEMES.map(t => (
                                    <button key={t.id} onClick={() => updateSettings({ theme: t.id })}
                                        className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${user.theme === t.id ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                        <div className={`w-10 h-10 rounded-full shadow-inner ${t.color}`} />
                                        <span className="text-xs font-bold text-ink">{t.label}</span>
                                    </button>
                                ))}
                            </div>
                        </section>

                        <section className="border-t border-sand-dark/20 pt-8">
                            <div className="flex items-center gap-2 mb-6">
                                <PenLine className="w-5 h-5 text-fjord" />
                                <h2 className="font-display font-bold text-ink text-lg">Skrifttype</h2>
                            </div>
                            <div className="flex flex-wrap gap-4">
                                <button onClick={() => updateSettings({ font: 'default' })}
                                    className={`flex-1 min-w-[120px] p-4 rounded-2xl border-2 transition-all text-center ${user.font !== 'serif' && user.font !== 'opensans' && user.font !== 'hyperlegible' && user.font !== 'comic' ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                    <p className="font-display text-xl font-bold text-ink">Abcd</p>
                                    <p className="text-xs text-ink-300 mt-1">Inter (Standard)</p>
                                </button>
                                <button onClick={() => updateSettings({ font: 'serif' })}
                                    className={`flex-1 min-w-[120px] p-4 rounded-2xl border-2 transition-all text-center ${user.font === 'serif' ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                    <p className="text-xl font-bold text-ink" style={{ fontFamily: 'serif' }}>Abcd</p>
                                    <p className="text-xs text-ink-300 mt-1">Times New Roman</p>
                                </button>
                                <button onClick={() => updateSettings({ font: 'opensans' })}
                                    className={`flex-1 min-w-[120px] p-4 rounded-2xl border-2 transition-all text-center ${user.font === 'opensans' ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                    <p className="text-xl font-bold text-ink" style={{ fontFamily: 'var(--font-opensans)' }}>Abcd</p>
                                    <p className="text-xs text-ink-300 mt-1">Open Sans (Høy Lesbarhet)</p>
                                </button>
                                <button onClick={() => updateSettings({ font: 'hyperlegible' })}
                                    className={`flex-1 min-w-[120px] p-4 rounded-2xl border-2 transition-all text-center ${user.font === 'hyperlegible' ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                    <p className="text-xl font-bold text-ink" style={{ fontFamily: 'var(--font-atkinson)' }}>Abcd</p>
                                    <p className="text-xs text-ink-300 mt-1">Hyperlegible (For Dysleksi)</p>
                                </button>
                                <button onClick={() => updateSettings({ font: 'comic' })}
                                    className={`flex-1 min-w-[120px] p-4 rounded-2xl border-2 transition-all text-center ${user.font === 'comic' ? 'border-fjord bg-fjord/5' : 'border-sand-dark/20 hover:border-sand-dark/40'}`}>
                                    <p className="text-xl font-bold text-ink" style={{ fontFamily: 'var(--font-comic)' }}>Abcd</p>
                                    <p className="text-xs text-ink-300 mt-1">Comic Neue (Gøyal)</p>
                                </button>
                            </div>
                        </section>
                    </div>
                )}
            </div>

            {/* Toast */}
            <AnimatePresence>
                {toast && (
                    <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                        className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-3 rounded-2xl text-white text-sm font-medium shadow-xl z-50 ${toastErr ? 'bg-red-500' : 'bg-green-600'}`}>
                        {toast}
                    </motion.div>
                )}
            </AnimatePresence>
            {/* Crop Modal */}
            <AnimatePresence>
                {croppingImage && (
                    <CropModal
                        image={croppingImage}
                        onClose={() => setCroppingImage(null)}
                        onCropComplete={handleCropComplete}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}

export default function ProfilePage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-300" /></div>}>
            <ProfilePageContent />
        </Suspense>
    );
}
