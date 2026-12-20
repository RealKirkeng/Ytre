'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
    Search,
    Check,
    X,
    Trash2,
    Loader2,
    ShieldCheck,
    Newspaper,
    UserCheck,
    Users,
    Clock,
    ExternalLink,
} from 'lucide-react';

export interface AdminUserItem {
    id: string;
    email: string;
    name: string;
    avatarUrl?: string;
    createdAt: string;
    isAdmin: boolean;
    isEditorial?: boolean;
    isVerifier?: boolean;
    postCount?: number;
}

export interface VerifierApplicationItem {
    id: string;
    name: string;
    email: string;
    age?: string;
    motivation: string;
    createdAt: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewedAt?: string;
}

type RoleFilter = 'all' | 'admin' | 'editorial' | 'verifier' | 'writer';

export function AdminUsersModule({
    users,
    applications,
    currentUserId,
    onRefresh,
    showToast,
}: {
    users: AdminUserItem[];
    applications: VerifierApplicationItem[];
    currentUserId: string;
    onRefresh: () => void;
    showToast: (msg: string) => void;
}) {
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
    const [updatingKey, setUpdatingKey] = useState<string | null>(null);
    const [handlingAppId, setHandlingAppId] = useState<string | null>(null);

    const pendingApps = applications.filter(a => a.status === 'pending');

    const filteredUsers = useMemo(() => {
        return users.filter(u => {
            if (roleFilter === 'admin' && !u.isAdmin) return false;
            if (roleFilter === 'editorial' && !u.isEditorial) return false;
            if (roleFilter === 'verifier' && !u.isVerifier) return false;
            if (roleFilter === 'writer' && (u.isAdmin || u.isEditorial || u.isVerifier)) return false;
            if (search.trim()) {
                const q = search.trim().toLowerCase();
                if (!u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
            }
            return true;
        });
    }, [users, roleFilter, search]);

    const toggleRole = async (
        target: AdminUserItem,
        role: 'isAdmin' | 'isEditorial' | 'isVerifier'
    ) => {
        if (target.id === currentUserId && role === 'isAdmin' && target.isAdmin) {
            showToast('Du kan ikke fjerne din egen admin-tilgang.');
            return;
        }
        const key = `${target.id}:${role}`;
        setUpdatingKey(key);
        try {
            const res = await fetch('/api/admin/users', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: target.id,
                    [role]: !target[role],
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke oppdatere rolle.');
                return;
            }
            const label =
                role === 'isAdmin' ? 'Admin' : role === 'isEditorial' ? 'Redaksjon' : 'Debattvert';
            showToast(`${label}-rolle ${!target[role] ? 'gitt til' : 'fjernet fra'} ${target.name}.`);
            onRefresh();
        } catch {
            showToast('Nettverksfeil ved oppdatering av rolle.');
        } finally {
            setUpdatingKey(null);
        }
    };

    const handleApplication = async (id: string, status: 'approved' | 'rejected') => {
        setHandlingAppId(id);
        try {
            const res = await fetch('/api/verifiers', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, status }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke behandle søknaden.');
                return;
            }
            if (status === 'approved') {
                showToast(
                    data.upgradedUser
                        ? 'Søknad godkjent! Brukeren fikk Debattvert-rolle og varsel.'
                        : 'Søknad godkjent. (Ingen konto funnet for e-posten ennå.)'
                );
            } else {
                showToast('Søknad avslått.');
            }
            onRefresh();
        } catch {
            showToast('Nettverksfeil.');
        } finally {
            setHandlingAppId(null);
        }
    };

    const deleteApplication = async (id: string) => {
        setHandlingAppId(id);
        try {
            const res = await fetch(`/api/verifiers?id=${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!res.ok) {
                showToast('Kunne ikke slette søknaden.');
                return;
            }
            showToast('Søknad slettet.');
            onRefresh();
        } catch {
            showToast('Nettverksfeil.');
        } finally {
            setHandlingAppId(null);
        }
    };

    return (
        <div className="space-y-8">
            {/* Section 1: Debattvert applications */}
            <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="font-display font-bold text-ink text-lg flex items-center gap-2">
                            <UserCheck className="w-5 h-5 text-fjord" />
                            <span>Debattvert-søknader</span>
                            {pendingApps.length > 0 && (
                                <span className="text-xs bg-amber-500 text-white px-2 py-0.5 rounded-full font-bold">
                                    {pendingApps.length} venter
                                </span>
                            )}
                        </h2>
                        <p className="text-xs text-ink-400 mt-0.5">
                            Godkjenner du en søknad med matchende konto, får brukeren automatisk Debattvert-tilgang og varsel.
                        </p>
                    </div>
                </div>

                {applications.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-8 text-center text-ink-300 text-sm">
                        Ingen debattvert-søknader ennå.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {applications.map(app => (
                            <div
                                key={app.id}
                                className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-sm space-y-3"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                            app.status === 'approved'
                                                ? 'bg-green-50 text-green-700 border-green-200'
                                                : app.status === 'rejected'
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}>
                                            {app.status === 'approved' ? 'Godkjent' : app.status === 'rejected' ? 'Avslått' : 'Venter'}
                                        </span>
                                        <span className="font-bold text-ink text-sm">{app.name}</span>
                                        <span className="text-xs text-ink-400">{app.email}</span>
                                        {app.age && (
                                            <span className="text-xs text-ink-300">· Alder: {app.age}</span>
                                        )}
                                    </div>
                                    <span className="text-[11px] text-ink-300 flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {new Date(app.createdAt).toLocaleDateString('nb-NO')}
                                    </span>
                                </div>

                                <p className="text-xs sm:text-sm text-ink-500 bg-sand/40 rounded-xl p-3 border border-sand-dark/25 leading-relaxed">
                                    {app.motivation}
                                </p>

                                <div className="flex flex-wrap items-center gap-2">
                                    {app.status === 'pending' && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={handlingAppId === app.id}
                                                onClick={() => handleApplication(app.id, 'approved')}
                                                className="btn-universal inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-60"
                                            >
                                                {handlingAppId === app.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                                <span>Godkjenn</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={handlingAppId === app.id}
                                                onClick={() => handleApplication(app.id, 'rejected')}
                                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-red-200 bg-white text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                                <span>Avslå</span>
                                            </button>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        disabled={handlingAppId === app.id}
                                        onClick={() => deleteApplication(app.id)}
                                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-ink-300 hover:text-red-600 hover:bg-red-50 transition-colors"
                                        title="Slett søknad"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Slett</span>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Section 2: Users & Roles */}
            <section className="space-y-4">
                <div>
                    <h2 className="font-display font-bold text-ink text-lg flex items-center gap-2">
                        <Users className="w-5 h-5 text-fjord" />
                        <span>Brukere og roller ({users.length})</span>
                    </h2>
                    <p className="text-xs text-ink-400 mt-0.5">
                        Klikk på rolleknappene for å gi eller fjerne Admin-, Redaksjon- eller Debattvert-tilgang.
                    </p>
                </div>

                {/* Search & filter */}
                <div className="bg-white rounded-2xl border border-sand-dark/40 p-3.5 space-y-3 shadow-sm">
                    <div className="relative">
                        <Search className="w-4 h-4 text-ink-300 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="search"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Søk etter navn eller e-post…"
                            className="w-full pl-9 pr-3 py-2 rounded-xl bg-sand/50 border border-sand-dark/40 text-xs sm:text-sm text-ink outline-none focus:border-fjord"
                        />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {([
                            { id: 'all', label: 'Alle' },
                            { id: 'admin', label: 'Admin' },
                            { id: 'editorial', label: 'Redaksjon' },
                            { id: 'verifier', label: 'Debattvert' },
                            { id: 'writer', label: 'Skribenter' },
                        ] as const).map(chip => (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => setRoleFilter(chip.id)}
                                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                                    roleFilter === chip.id
                                        ? 'btn-universal border-transparent'
                                        : 'bg-sand/40 border-sand-dark/40 text-ink-400 hover:text-ink'
                                }`}
                            >
                                {chip.label}
                            </button>
                        ))}
                    </div>
                </div>

                {filteredUsers.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-sand-dark/40 p-8 text-center text-ink-300 text-sm">
                        Ingen brukere matcher filteret.
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {filteredUsers.map(u => (
                            <div
                                key={u.id}
                                className="bg-white rounded-2xl border border-sand-dark/40 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    {u.avatarUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={u.avatarUrl}
                                            alt=""
                                            className="w-10 h-10 rounded-xl object-cover border border-sand-dark/30 shrink-0"
                                        />
                                    ) : (
                                        <div
                                            className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0"
                                            style={{ backgroundColor: 'var(--btn-color)' }}
                                        >
                                            {(u.name || 'U')[0].toUpperCase()}
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <Link
                                                href={`/skribent/${encodeURIComponent(u.id)}`}
                                                className="font-bold text-ink text-sm hover:text-fjord truncate inline-flex items-center gap-1"
                                            >
                                                <span className="truncate">{u.name}</span>
                                                <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                                            </Link>
                                            {u.id === currentUserId && (
                                                <span className="text-[10px] font-bold text-ink-300">(deg)</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-ink-400 truncate">
                                            {u.email} · {u.postCount ?? 0} innlegg ·{' '}
                                            {new Date(u.createdAt).toLocaleDateString('nb-NO')}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        disabled={updatingKey === `${u.id}:isAdmin` || (u.id === currentUserId && u.isAdmin)}
                                        onClick={() => toggleRole(u, 'isAdmin')}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all disabled:opacity-50 ${
                                            u.isAdmin
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : 'bg-sand/40 text-ink-300 border-sand-dark/40 hover:text-ink'
                                        }`}
                                        title={u.id === currentUserId && u.isAdmin ? 'Du kan ikke fjerne egen admin-tilgang' : 'Veksle Admin-rolle'}
                                    >
                                        <ShieldCheck className="w-3 h-3" />
                                        <span>Admin</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={updatingKey === `${u.id}:isEditorial`}
                                        onClick={() => toggleRole(u, 'isEditorial')}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all disabled:opacity-50 ${
                                            u.isEditorial
                                                ? 'bg-fjord/15 text-fjord-dark border-fjord/40'
                                                : 'bg-sand/40 text-ink-300 border-sand-dark/40 hover:text-ink'
                                        }`}
                                        title="Veksle Redaksjon-rolle"
                                    >
                                        <Newspaper className="w-3 h-3" />
                                        <span>Redaksjon</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={updatingKey === `${u.id}:isVerifier`}
                                        onClick={() => toggleRole(u, 'isVerifier')}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all disabled:opacity-50 ${
                                            u.isVerifier
                                                ? 'bg-green-50 text-green-700 border-green-200'
                                                : 'bg-sand/40 text-ink-300 border-sand-dark/40 hover:text-ink'
                                        }`}
                                        title="Veksle Debattvert-rolle"
                                    >
                                        <UserCheck className="w-3 h-3" />
                                        <span>Debattvert</span>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}
