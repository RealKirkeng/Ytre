'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Bookmark, BookmarkCheck, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export function BookmarkButton({
    postId,
    slug,
    initialBookmarked = false,
    compact = false,
}: {
    postId: string;
    slug: string;
    initialBookmarked?: boolean;
    compact?: boolean;
}) {
    const router = useRouter();
    const { user } = useAuth();
    const [bookmarked, setBookmarked] = useState(initialBookmarked);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        setBookmarked(initialBookmarked);
    }, [initialBookmarked, postId]);

    const handleToggle = async () => {
        if (!user) {
            router.push('/auth/login');
            return;
        }
        if (loading) return;
        const prev = bookmarked;
        setBookmarked(!prev);
        setLoading(true);
        try {
            const res = await fetch('/api/engagement/bookmarks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ postId, slug }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setBookmarked(prev);
            } else if (typeof data?.bookmarked === 'boolean') {
                setBookmarked(data.bookmarked);
            }
        } catch {
            setBookmarked(prev);
        } finally {
            setLoading(false);
        }
    };

    return (
        <button
            type="button"
            onClick={handleToggle}
            disabled={loading}
            aria-pressed={bookmarked}
            title={bookmarked ? 'Fjern fra leseliste' : 'Lagre til senere'}
            className={`inline-flex items-center gap-1.5 rounded-xl border text-xs font-semibold transition-all disabled:opacity-60 ${
                compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
            } ${
                bookmarked
                    ? 'bg-fjord/10 border-fjord/40 text-fjord'
                    : 'bg-white border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/40'
            }`}
        >
            {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : bookmarked ? (
                <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
            ) : (
                <Bookmark className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{bookmarked ? 'Lagret' : 'Lagre'}</span>
        </button>
    );
}
