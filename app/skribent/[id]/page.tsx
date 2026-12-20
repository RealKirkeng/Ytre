import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin, Building2, Globe, Calendar, Eye, FileText, MessageCircle, PenLine, Users } from 'lucide-react';
import { getPublicUserProfile, getSession, syncUsersFromKV } from '@/lib/local-auth.server';
import { getEnrichedPosts, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { syncEngagementFromKV, getFollowerCount, isFollowing } from '@/lib/engagement-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { stripMarkdown } from '@/lib/text-utils';
import { getInitialColumns } from '@/lib/viewport.server';
import { MasonryGrid } from '@/components/MasonryGrid';
import { FollowWriterButton } from '@/components/FollowWriterButton';
import type { Post } from '@/components/ArticleCard';

interface Props {
    params: Promise<{ id: string }>;
}

function toCardPost(post: Post): Post {
    const cleaned = stripMarkdown(post.content || '');
    const words = cleaned.split(/\s+/).filter(Boolean).length;
    return {
        ...post,
        content: '',
        excerpt: cleaned.slice(0, 220) + (cleaned.length > 220 ? '…' : ''),
        readTimeMinutes: Math.max(1, Math.ceil(words / 200)),
    };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params;
    await Promise.all([syncUsersFromKV(), syncStoreFromKV()]);
    const decoded = decodeURIComponent(id);
    const profile = getPublicUserProfile(decoded);
    if (!profile) return { title: 'Skribent ikke funnet' };
    if (getSettings().showMockPosts === false && profile.id.startsWith('mock-')) {
        return { title: 'Skribent ikke funnet' };
    }
    return {
        title: { absolute: `${profile.name} | Skribent på Ytre` },
        description: profile.bio || `Les alle publiserte innlegg av ${profile.name} på Ytre.`,
    };
}

export default async function SkribentProfilePage({ params }: Props) {
    const { id } = await params;
    const decoded = decodeURIComponent(id);

    const [, , session, initialColumns] = await Promise.all([
        syncStoreFromKV(),
        syncEngagementFromKV(),
        getSession(),
        getInitialColumns(),
    ]);

    const showMock = getSettings().showMockPosts !== false;
    const profile = getPublicUserProfile(decoded);
    if (!profile) notFound();
    if (!showMock && profile.id.startsWith('mock-')) notFound();

    const realPosts = getEnrichedPosts({ authorId: profile.id });
    const mockPosts = showMock
        ? MOCK_POSTS.filter(p => p.authorId === profile.id || p.profiles?.username === profile.name)
        : [];

    const seen = new Set<string>();
    const combined: Post[] = [];
    for (const p of [...realPosts, ...mockPosts]) {
        if (seen.has(p.slug)) continue;
        seen.add(p.slug);
        combined.push(toCardPost(p));
    }
    combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const totalViews = combined.reduce((sum, p) => sum + (p.view_count || 0), 0);
    const totalComments = combined.reduce((sum, p) => sum + (p.comment_count || 0), 0);
    const followerCount = getFollowerCount(profile.id);
    const initialFollowing = session ? isFollowing(session.id, profile.id) : false;
    const isOwner = session?.id === profile.id;
    const joinedDate = new Date(profile.createdAt).toLocaleDateString('nb-NO', {
        month: 'long',
        year: 'numeric',
    });
    const safeWebsite = profile.website && /^https?:\/\//i.test(profile.website) ? profile.website : undefined;

    return (
        <div className="min-h-screen bg-sand pb-20">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24">
                <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink transition-colors mb-6"
                >
                    <ArrowLeft className="w-4 h-4" /> Tilbake til forsiden
                </Link>

                {/* Editorial writer header card */}
                <section className="bg-white rounded-3xl border border-sand-dark/40 p-6 sm:p-8 shadow-card mb-10">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-6">
                        {profile.avatarUrl ? (
                            <img
                                src={profile.avatarUrl}
                                alt={profile.name}
                                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-sand-dark/40 shrink-0"
                            />
                        ) : (
                            <div
                                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center text-white text-3xl sm:text-4xl font-black shrink-0 shadow-sm"
                                style={{ backgroundColor: 'var(--btn-color)' }}
                            >
                                {(profile.name || 'S')[0].toUpperCase()}
                            </div>
                        )}

                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h1 className="font-display text-2xl sm:text-4xl font-bold text-ink leading-tight break-words">
                                        {profile.name}
                                    </h1>
                                    {profile.headline && (
                                        <p className="text-sm sm:text-base font-medium text-fjord mt-1">
                                            {profile.headline}
                                        </p>
                                    )}
                                </div>
                                {isOwner ? (
                                    <Link
                                        href="/profil?tab=public"
                                        className="btn-universal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm shrink-0"
                                    >
                                        <PenLine className="w-3.5 h-3.5" />
                                        Rediger offentlig profil
                                    </Link>
                                ) : (
                                    <FollowWriterButton
                                        authorId={profile.id}
                                        authorName={profile.name}
                                        initialFollowing={initialFollowing}
                                        initialCount={followerCount}
                                    />
                                )}
                            </div>

                            {profile.bio && (
                                <p className="text-sm sm:text-base text-ink-500 leading-relaxed mt-3 max-w-2xl whitespace-pre-line">
                                    {profile.bio}
                                </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-xs text-ink-300">
                                {profile.organization && (
                                    <span className="inline-flex items-center gap-1.5">
                                        <Building2 className="w-3.5 h-3.5" />
                                        {profile.organization}
                                    </span>
                                )}
                                {profile.location && (
                                    <span className="inline-flex items-center gap-1.5">
                                        <MapPin className="w-3.5 h-3.5" />
                                        {profile.location}
                                    </span>
                                )}
                                {safeWebsite && (
                                    <a
                                        href={safeWebsite}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-fjord hover:underline"
                                    >
                                        <Globe className="w-3.5 h-3.5" />
                                        {safeWebsite.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                                    </a>
                                )}
                                <span className="inline-flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5" />
                                    Medlem siden {joinedDate}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex gap-4 sm:gap-10 pt-6 mt-6 border-t border-sand-dark/25 text-center sm:text-left">
                        <div>
                            <p className="text-xl sm:text-2xl font-black text-ink inline-flex items-center gap-1.5">
                                <FileText className="w-4 h-4 text-ink-300 hidden sm:inline" />
                                {combined.length}
                            </p>
                            <p className="text-[11px] sm:text-xs text-ink-300">Publiserte innlegg</p>
                        </div>
                        <div>
                            <p className="text-xl sm:text-2xl font-black text-ink inline-flex items-center gap-1.5">
                                <Users className="w-4 h-4 text-ink-300 hidden sm:inline" />
                                {followerCount}
                            </p>
                            <p className="text-[11px] sm:text-xs text-ink-300">Følgere</p>
                        </div>
                        <div>
                            <p className="text-xl sm:text-2xl font-black text-ink inline-flex items-center gap-1.5">
                                <Eye className="w-4 h-4 text-ink-300 hidden sm:inline" />
                                {totalViews}
                            </p>
                            <p className="text-[11px] sm:text-xs text-ink-300">Visninger totalt</p>
                        </div>
                        <div>
                            <p className="text-xl sm:text-2xl font-black text-ink inline-flex items-center gap-1.5">
                                <MessageCircle className="w-4 h-4 text-ink-300 hidden sm:inline" />
                                {totalComments}
                            </p>
                            <p className="text-[11px] sm:text-xs text-ink-300">Kommentarer</p>
                        </div>
                    </div>
                </section>

                {/* Published articles */}
                <section>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-ink mb-6">
                        Artikler av {profile.name}
                    </h2>
                    {combined.length === 0 ? (
                        <div className="text-center py-20 bg-white/60 rounded-3xl border border-dashed border-sand-dark/60">
                            <p className="text-sm font-medium text-ink-400">
                                {profile.name} har ikke publisert noen artikler ennå.
                            </p>
                            {isOwner && (
                                <Link
                                    href="/skriv"
                                    className="btn-universal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold mt-4"
                                >
                                    <PenLine className="w-4 h-4" />
                                    Skriv din første artikkel
                                </Link>
                            )}
                        </div>
                    ) : (
                        <MasonryGrid posts={combined} initialColumns={initialColumns} />
                    )}
                </section>
            </div>
        </div>
    );
}
