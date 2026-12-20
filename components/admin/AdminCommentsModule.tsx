'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { Search, Trash2, ExternalLink, MessageCircle } from 'lucide-react';

export interface AdminCommentItem {
    id: string;
    postId: string;
    postSlug?: string;
    postTitle?: string;
    parentId?: string;
    content: string;
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    createdAt: string;
}

export function AdminCommentsModule({
    comments,
    onRefresh,
    showToast,
}: {
    comments: AdminCommentItem[];
    onRefresh: () => void;
    showToast: (msg: string) => void;
}) {
    const [query, setQuery] = useState('');
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return comments;
        return comments.filter(
            c =>
                c.content.toLowerCase().includes(q) ||
                c.authorName.toLowerCase().includes(q) ||
                (c.postTitle || '').toLowerCase().includes(q)
        );
    }, [comments, query]);

    const handleDelete = async (id: string) => {
        setDeletingId(id);
        try {
            const res = await fetch('/api/comments', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                setConfirmId(null);
                showToast('Kommentar slettet.');
                onRefresh();
            } else {
                showToast(data?.error || 'Kunne ikke slette kommentaren.');
            }
        } catch {
            showToast('Nettverksfeil ved sletting.');
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-sand-dark/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="font-display font-bold text-ink text-lg">Siste kommentarer</h2>
                    <p className="text-xs text-ink-300">
                        Totalt {comments.length} {comments.length === 1 ? 'kommentar' : 'kommentarer'} på tvers av plattformen.
                    </p>
                </div>
                <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-ink-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Søk i kommentar, bruker eller sak..."
                        className="input-nordic w-full pl-9 text-xs py-2"
                    />
                </div>
            </div>

            {filtered.length === 0 ? (
                <div className="text-center py-16 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                    <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-25" />
                    <p className="text-sm font-medium">Ingen kommentarer å vise.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filtered.map(c => (
                        <div key={c.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <Link
                                            href={`/skribent/${encodeURIComponent(c.authorId || c.authorName)}`}
                                            className="font-bold text-fjord hover:underline"
                                        >
                                            {c.authorName}
                                        </Link>
                                        <span className="text-ink-200">·</span>
                                        <span className="text-ink-300">
                                            {new Date(c.createdAt).toLocaleString('nb-NO', {
                                                day: 'numeric',
                                                month: 'short',
                                                year: 'numeric',
                                                hour: '2-digit',
                                                minute: '2-digit',
                                            })}
                                        </span>
                                        {c.parentId && (
                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sand text-ink-400">
                                                Svar
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm text-ink leading-relaxed break-words">{c.content}</p>
                                    {c.postSlug && (
                                        <Link
                                            href={`/posts/${c.postSlug}`}
                                            className="inline-flex items-center gap-1 text-xs font-medium text-ink-400 hover:text-fjord hover:underline"
                                        >
                                            <span>På «{c.postTitle || c.postSlug}»</span>
                                            <ExternalLink className="w-3 h-3 shrink-0" />
                                        </Link>
                                    )}
                                </div>

                                <div className="shrink-0">
                                    {confirmId === c.id ? (
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                disabled={deletingId === c.id}
                                                onClick={() => handleDelete(c.id)}
                                                className="px-2.5 py-1.5 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 disabled:opacity-50"
                                            >
                                                {deletingId === c.id ? 'Sletter...' : 'Bekreft slett'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmId(null)}
                                                className="px-2.5 py-1.5 rounded-lg border border-sand-dark/60 text-xs text-ink-400 hover:bg-sand/60"
                                            >
                                                Avbryt
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setConfirmId(c.id)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors"
                                            title="Slett kommentar"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Slett</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
