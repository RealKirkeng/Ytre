'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Bell,
    CheckCircle2,
    MessageCircle,
    CornerDownRight,
    Heart,
    XCircle,
    Archive,
    CheckCheck,
    Newspaper,
    UserCheck,
    BookOpen,
} from 'lucide-react';

interface NotificationItem {
    id: string;
    type:
        | 'post_published'
        | 'post_rejected'
        | 'post_unlisted'
        | 'comment'
        | 'comment_reply'
        | 'rebuttal'
        | 'reaction'
        | 'licensing_request'
        | 'licensing_approved'
        | 'licensing_rejected'
        | 'licensing_used'
        | 'role_granted'
        | 'followed_post';
    title: string;
    message: string;
    href: string;
    actorName?: string;
    read: boolean;
    createdAt: string;
}

function timeAgo(iso: string) {
    const d = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (d < 60) return 'nå';
    if (d < 3600) return `${Math.floor(d / 60)} min`;
    if (d < 86400) return `${Math.floor(d / 3600)} t`;
    return `${Math.floor(d / 86400)} d`;
}

function renderIcon(type: NotificationItem['type']) {
    const cls = 'w-4 h-4 text-ink-400 shrink-0';
    switch (type) {
        case 'post_published':
        case 'licensing_approved':
            return <CheckCircle2 className={cls} />;
        case 'role_granted':
            return <UserCheck className={cls} />;
        case 'followed_post':
            return <BookOpen className={cls} />;
        case 'post_rejected':
        case 'licensing_rejected':
            return <XCircle className={cls} />;
        case 'post_unlisted':
            return <Archive className={cls} />;
        case 'rebuttal':
            return <CornerDownRight className={cls} />;
        case 'reaction':
            return <Heart className={cls} />;
        case 'licensing_request':
        case 'licensing_used':
            return <Newspaper className={cls} />;
        case 'comment':
        case 'comment_reply':
        default:
            return <MessageCircle className={cls} />;
    }
}

export function NotificationBell({
    surface,
    open,
    onToggle,
    onClose,
}: {
    surface: React.CSSProperties;
    open: boolean;
    onToggle: () => void;
    onClose: () => void;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const lastFetchRef = useRef(0);

    const fetchNotifications = useCallback(async (force = false) => {
        const now = Date.now();
        if (!force && now - lastFetchRef.current < 15000) return;
        lastFetchRef.current = now;
        try {
            const res = await fetch('/api/notifications', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
            setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
        } catch {
            // silent fail — keep UI calm
        }
    }, []);

    useEffect(() => {
        fetchNotifications(true);
    }, [pathname, fetchNotifications]);

    useEffect(() => {
        const onFocus = () => fetchNotifications(false);
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, [fetchNotifications]);

    useEffect(() => {
        if (open) fetchNotifications(true);
    }, [open, fetchNotifications]);

    const handleMarkAllRead = async () => {
        if (unreadCount === 0 || loading) return;
        setLoading(true);
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        setUnreadCount(0);
        try {
            await fetch('/api/notifications', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ markAllRead: true }),
            });
        } finally {
            setLoading(false);
        }
    };

    const handleOpenNotification = async (n: NotificationItem) => {
        if (!n.read) {
            setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, read: true } : x)));
            setUnreadCount(c => Math.max(0, c - 1));
            fetch('/api/notifications', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: n.id }),
            }).catch(() => {});
        }
        onClose();
        router.push(n.href);
    };

    return (
        <div className="relative notif-dropdown-container shrink-0">
            <motion.button
                type="button"
                onClick={onToggle}
                style={surface}
                className="relative w-[42px] h-[42px] rounded-full flex items-center justify-center pointer-events-auto border border-sand-dark/30 shadow-sm cursor-pointer focus:outline-none text-ink hover:text-fjord transition-colors"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                aria-label={`Varsler${unreadCount > 0 ? ` (${unreadCount} uleste)` : ''}`}
            >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </motion.button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="fixed sm:absolute right-3 sm:right-0 top-[64px] sm:top-full sm:mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-88 rounded-2xl pointer-events-auto z-[60] border shadow-card-lg overflow-hidden"
                        style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
                    >
                        <div className="px-4 py-3 flex items-center justify-between border-b border-sand-dark/20">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-ink">Varsler</span>
                                {unreadCount > 0 && (
                                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-sand/70 text-ink-400">
                                        {unreadCount} ny{unreadCount > 1 ? 'e' : ''}
                                    </span>
                                )}
                            </div>
                            {unreadCount > 0 && (
                                <button
                                    type="button"
                                    onClick={handleMarkAllRead}
                                    disabled={loading}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-400 hover:text-ink transition-colors disabled:opacity-50"
                                >
                                    <CheckCheck className="w-3.5 h-3.5" />
                                    Marker alle lest
                                </button>
                            )}
                        </div>

                        <div className="max-h-[380px] overflow-y-auto divide-y divide-sand-dark/15">
                            {notifications.length === 0 ? (
                                <div className="px-6 py-10 text-center">
                                    <Bell className="w-7 h-7 text-ink-300 opacity-40 mx-auto mb-2" />
                                    <p className="text-sm font-medium text-ink-400">Ingen varsler ennå</p>
                                    <p className="text-xs text-ink-300 mt-1">
                                        Du får beskjed her når artikler godkjennes eller noen svarer deg.
                                    </p>
                                </div>
                            ) : (
                                notifications.map(n => (
                                    <button
                                        key={n.id}
                                        type="button"
                                        onClick={() => handleOpenNotification(n)}
                                        className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[var(--hover-surface)] transition-colors cursor-pointer"
                                    >
                                        <div className="mt-0.5">{renderIcon(n.type)}</div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-start justify-between gap-2">
                                                <p className={`text-xs leading-snug ${n.read ? 'font-medium text-ink-400' : 'font-semibold text-ink'}`}>
                                                    {n.title}
                                                </p>
                                                <span className="text-[10px] text-ink-300 shrink-0">
                                                    {timeAgo(n.createdAt)}
                                                </span>
                                            </div>
                                            <p className="text-xs text-ink-300 mt-0.5 line-clamp-2 leading-relaxed">
                                                {n.message}
                                            </p>
                                        </div>
                                        {!n.read && (
                                            <span
                                                className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                                                style={{ backgroundColor: 'var(--btn-color)' }}
                                                aria-label="Ulest"
                                            />
                                        )}
                                    </button>
                                ))
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
