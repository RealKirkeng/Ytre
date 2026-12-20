'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { UserPlus, UserCheck, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export function FollowWriterButton({
    authorId,
    authorName,
    initialFollowing = false,
    initialCount = 0,
    compact = false,
}: {
    authorId: string;
    authorName: string;
    initialFollowing?: boolean;
    initialCount?: number;
    compact?: boolean;
}) {
    const router = useRouter();
    const { user } = useAuth();
    const [following, setFollowing] = useState(initialFollowing);
    const [count, setCount] = useState(initialCount);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        setFollowing(initialFollowing);
    }, [initialFollowing, authorId]);

    useEffect(() => {
        setCount(initialCount);
    }, [initialCount, authorId]);

    if (user?.id && user.id === authorId) return null;

    const handleToggle = async () => {
        if (!user) {
            router.push('/auth/login');
            return;
        }
        if (loading) return;
        const prevFollowing = following;
        const prevCount = count;
        setFollowing(!prevFollowing);
        setCount(Math.max(0, prevCount + (prevFollowing ? -1 : 1)));
        setLoading(true);
        try {
            const res = await fetch('/api/engagement/follow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ authorId }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFollowing(prevFollowing);
                setCount(prevCount);
            } else {
                if (typeof data?.following === 'boolean') setFollowing(data.following);
                if (typeof data?.followerCount === 'number') setCount(data.followerCount);
            }
        } catch {
            setFollowing(prevFollowing);
            setCount(prevCount);
        } finally {
            setLoading(false);
        }
    };

    if (compact) {
        return (
            <button
                type="button"
                onClick={handleToggle}
                disabled={loading}
                aria-pressed={following}
                title={following ? `Slutt å følge ${authorName}` : `Følg ${authorName}`}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all disabled:opacity-60 shrink-0 ${
                    following
                        ? 'bg-fjord/10 border-fjord/40 text-fjord'
                        : 'bg-white border-sand-dark/50 text-ink-400 hover:text-ink hover:border-fjord/40'
                }`}
            >
                {loading ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : following ? (
                    <UserCheck className="w-3 h-3 shrink-0" />
                ) : (
                    <UserPlus className="w-3 h-3 shrink-0" />
                )}
                <span>{following ? 'Følger' : 'Følg'}</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={handleToggle}
            disabled={loading}
            aria-pressed={following}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all disabled:opacity-60 shrink-0 ${
                following
                    ? 'bg-fjord/10 border border-fjord/40 text-fjord hover:bg-fjord/15'
                    : 'btn-universal shadow-sm'
            }`}
        >
            {loading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : following ? (
                <UserCheck className="w-4 h-4 shrink-0" />
            ) : (
                <UserPlus className="w-4 h-4 shrink-0" />
            )}
            <span>{following ? 'Følger' : 'Følg skribent'}</span>
            {count > 0 && (
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full leading-none font-bold ${
                    following ? 'bg-fjord/15 text-fjord' : 'bg-white/20 text-white'
                }`}>
                    {count}
                </span>
            )}
        </button>
    );
}
