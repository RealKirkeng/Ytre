'use client';

import { useState } from 'react';
import { Mail, Check, Trash2, Loader2, Reply } from 'lucide-react';

export interface ContactMessageItem {
    id: string;
    name: string;
    email: string;
    message: string;
    status: 'unread' | 'read' | 'replied';
    createdAt: string;
    updatedAt?: string;
}

const STATUS_BADGE: Record<ContactMessageItem['status'], { label: string; cls: string }> = {
    unread: { label: 'Ulest', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
    read: { label: 'Lest', cls: 'bg-sand text-ink-400 border-sand-dark/40' },
    replied: { label: 'Besvart', cls: 'bg-green-50 text-green-700 border-green-200' },
};

export function AdminMessagesModule({
    messages,
    onRefresh,
    showToast,
}: {
    messages: ContactMessageItem[];
    onRefresh: () => void;
    showToast: (msg: string) => void;
}) {
    const [busyId, setBusyId] = useState<string | null>(null);

    const updateStatus = async (id: string, status: ContactMessageItem['status']) => {
        setBusyId(id);
        try {
            const res = await fetch('/api/contact', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, status }),
            });
            if (res.ok) {
                showToast('Melding oppdatert.');
                onRefresh();
            } else {
                showToast('Kunne ikke oppdatere melding.');
            }
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (id: string) => {
        setBusyId(id);
        try {
            const res = await fetch('/api/contact', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            if (res.ok) {
                showToast('Melding slettet.');
                onRefresh();
            } else {
                showToast('Kunne ikke slette melding.');
            }
        } finally {
            setBusyId(null);
        }
    };

    if (messages.length === 0) {
        return (
            <div className="text-center py-20 bg-white/50 rounded-3xl border border-dashed border-sand-dark/50 text-ink-300">
                <Mail className="w-10 h-10 mx-auto mb-3 opacity-25" />
                <p className="text-sm font-medium text-ink-400">Ingen kontaktmeldinger ennå.</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {messages.map(msg => {
                const badge = STATUS_BADGE[msg.status] || STATUS_BADGE.unread;
                const busy = busyId === msg.id;
                return (
                    <div
                        key={msg.id}
                        className="bg-white rounded-2xl border border-sand-dark/40 p-5 shadow-card space-y-3"
                    >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-display font-bold text-ink text-base">{msg.name}</span>
                                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badge.cls}`}>
                                        {badge.label}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-300 mt-0.5">
                                    <a href={`mailto:${msg.email}`} className="hover:text-fjord hover:underline">
                                        {msg.email}
                                    </a>
                                    {' · '}
                                    {new Date(msg.createdAt).toLocaleString('nb-NO', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })}
                                </p>
                            </div>
                        </div>

                        <p className="text-sm text-ink-500 leading-relaxed whitespace-pre-wrap break-words bg-sand/35 rounded-xl p-3.5 border border-sand-dark/20">
                            {msg.message}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <a
                                href={`mailto:${msg.email}?subject=${encodeURIComponent('Svar fra Ytre')}`}
                                onClick={() => { if (msg.status === 'unread') updateStatus(msg.id, 'replied'); }}
                                className="btn-universal inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                            >
                                <Reply className="w-3.5 h-3.5" />
                                Svar på e-post
                            </a>
                            {msg.status === 'unread' && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => updateStatus(msg.id, 'read')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sand-dark/50 text-xs font-semibold text-ink-400 hover:text-ink hover:bg-sand/50 transition-colors disabled:opacity-50"
                                >
                                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    Marker som lest
                                </button>
                            )}
                            {msg.status !== 'replied' && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => updateStatus(msg.id, 'replied')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-green-200 text-xs font-semibold text-green-700 hover:bg-green-50 transition-colors disabled:opacity-50"
                                >
                                    Marker besvart
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(msg.id)}
                                className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                Slett
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
