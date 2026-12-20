'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Newspaper } from 'lucide-react';

export interface AdminLicensingRequest {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    authorName: string;
    requesterName: string;
    requesterEmail: string;
    publicationName: string;
    intendedUse: string;
    message: string;
    status: 'pending' | 'approved' | 'rejected';
    authorReply?: string;
    openedPublicly?: boolean;
    createdAt: string;
}

export interface AdminLicensingUsageLog {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    publicationName: string;
    publishedUrl?: string;
    note?: string;
    createdAt: string;
}

type Filter = 'all' | 'pending' | 'approved' | 'rejected' | 'usage';

const STATUS_BADGE: Record<AdminLicensingRequest['status'], { label: string; cls: string }> = {
    pending: { label: 'Ventende', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    approved: { label: 'Godkjent', cls: 'bg-green-50 text-green-700 border-green-200' },
    rejected: { label: 'Avslått', cls: 'bg-red-50 text-red-700 border-red-200' },
};

export function AdminLicensingModule({
    requests,
    usageLogs,
}: {
    requests: AdminLicensingRequest[];
    usageLogs: AdminLicensingUsageLog[];
}) {
    const [filter, setFilter] = useState<Filter>('all');

    const pendingCount = requests.filter(r => r.status === 'pending').length;
    const approvedCount = requests.filter(r => r.status === 'approved').length;

    const filteredRequests =
        filter === 'all' || filter === 'usage'
            ? requests
            : requests.filter(r => r.status === filter);

    return (
        <div className="space-y-5">
            {/* Summary stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-sand-dark/40 p-4">
                    <p className="text-2xl font-black text-ink">{requests.length}</p>
                    <p className="text-xs text-ink-300 mt-0.5">Forespørsler totalt</p>
                </div>
                <div className="bg-white rounded-2xl border border-sand-dark/40 p-4">
                    <p className="text-2xl font-black text-amber-600">{pendingCount}</p>
                    <p className="text-xs text-ink-300 mt-0.5">Ventende</p>
                </div>
                <div className="bg-white rounded-2xl border border-sand-dark/40 p-4">
                    <p className="text-2xl font-black text-green-600">{approvedCount}</p>
                    <p className="text-xs text-ink-300 mt-0.5">Godkjente</p>
                </div>
                <div className="bg-white rounded-2xl border border-sand-dark/40 p-4">
                    <p className="text-2xl font-black text-fjord">{usageLogs.length}</p>
                    <p className="text-xs text-ink-300 mt-0.5">Registrert gjenbruk</p>
                </div>
            </div>

            {/* Filter pills */}
            <div className="flex flex-wrap gap-2">
                {([
                    { id: 'all', label: `Alle (${requests.length})` },
                    { id: 'pending', label: `Ventende (${pendingCount})` },
                    { id: 'approved', label: `Godkjente (${approvedCount})` },
                    { id: 'rejected', label: `Avslått (${requests.filter(r => r.status === 'rejected').length})` },
                    { id: 'usage', label: `Brukslogg (${usageLogs.length})` },
                ] as const).map(f => (
                    <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilter(f.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                            filter === f.id
                                ? 'btn-universal border-transparent shadow-sm'
                                : 'bg-white border-sand-dark/50 text-ink-400 hover:text-ink'
                        }`}
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            {filter === 'usage' ? (
                usageLogs.length === 0 ? (
                    <div className="text-center py-16 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                        <Newspaper className="w-10 h-10 mx-auto mb-3 opacity-25" />
                        <p className="text-sm font-medium">Ingen registrert gjenbruk ennå.</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {usageLogs.map(log => {
                            const safeUrl =
                                log.publishedUrl && /^https?:\/\//i.test(log.publishedUrl)
                                    ? log.publishedUrl
                                    : null;
                            return (
                                <div key={log.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-sm flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <span className="font-bold text-ink">{log.publicationName}</span>
                                            <span className="text-ink-200">·</span>
                                            <span className="text-ink-300">
                                                {new Date(log.createdAt).toLocaleDateString('nb-NO')}
                                            </span>
                                        </div>
                                        <Link href={`/posts/${log.postSlug}`} className="text-sm font-semibold text-fjord hover:underline block">
                                            {log.postTitle}
                                        </Link>
                                        {log.note && <p className="text-xs text-ink-400">{log.note}</p>}
                                    </div>
                                    {safeUrl && (
                                        <a
                                            href={safeUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sand-dark/50 text-xs font-semibold text-ink hover:bg-sand/50 shrink-0"
                                        >
                                            <span>Åpne publisering</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )
            ) : filteredRequests.length === 0 ? (
                <div className="text-center py-16 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60 text-ink-300">
                    <Newspaper className="w-10 h-10 mx-auto mb-3 opacity-25" />
                    <p className="text-sm font-medium">Ingen forespørsler i denne kategorien.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredRequests.map(req => {
                        const badge = STATUS_BADGE[req.status];
                        return (
                            <div key={req.id} className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-sm space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badge.cls}`}>
                                            {badge.label}
                                        </span>
                                        <span className="text-sm font-bold text-ink">{req.publicationName}</span>
                                        <span className="text-xs text-ink-300">
                                            ({req.requesterName}, {req.requesterEmail})
                                        </span>
                                    </div>
                                    <span className="text-[11px] text-ink-300">
                                        {new Date(req.createdAt).toLocaleDateString('nb-NO')}
                                    </span>
                                </div>
                                <div className="text-xs text-ink-400">
                                    Artikkel:{' '}
                                    <Link href={`/posts/${req.postSlug}`} className="font-semibold text-fjord hover:underline">
                                        {req.postTitle}
                                    </Link>{' '}
                                    av{' '}
                                    <Link href={`/skribent/${encodeURIComponent(req.authorId)}`} className="font-medium text-ink hover:underline">
                                        {req.authorName}
                                    </Link>
                                </div>
                                <p className="text-xs text-ink-500 leading-relaxed">
                                    <strong>Bruk:</strong> {req.intendedUse}
                                </p>
                                {req.message && (
                                    <p className="text-xs text-ink-400 italic bg-sand/40 rounded-xl px-3 py-2">
                                        «{req.message}»
                                    </p>
                                )}
                                {req.authorReply && (
                                    <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                                        <strong>Svar fra skribent:</strong> {req.authorReply}
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
