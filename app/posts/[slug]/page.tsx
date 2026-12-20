import { getPostBySlug, getEnrichedPostBySlug, getEnrichedPosts, getRepliesForPost, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { getSession } from '@/lib/local-auth.server';
import { syncEngagementFromKV, isBookmarked, isFollowing, getFollowerCount } from '@/lib/engagement-store.server';
import { MOCK_POSTS, getMockPostBySlug } from '@/lib/mock-posts';
import { stripMarkdown, countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Clock, Eye, CornerDownRight, PenLine } from 'lucide-react';
import { CommentSection } from '@/components/CommentSection';
import {
    CATEGORY_LABEL,
    CATEGORY_SLUG,
    CATEGORY_ICON,
    AUDIENCE_LABEL,
    READING_LEVEL_LABEL,
    ORG_LEVEL_LABEL,
    formatPhotoCredit,
} from '@/lib/constants';
import { ViewTracker } from '@/components/ViewTracker';
import ReactionPanel from '@/components/ReactionPanel';
import { ReadingProgress } from '@/components/ReadingProgress';
import { ArticleBody } from '@/components/ArticleBody';
import { AiDisclosureBadge, AiDisclosureNotice } from '@/components/AiDisclosureBanner';
import { ReportButton } from '@/components/ReportButton';
import { ShareButton } from '@/components/ShareButton';
import { BookmarkButton } from '@/components/BookmarkButton';
import { FollowWriterButton } from '@/components/FollowWriterButton';

function formatAuthors(author: string, coAuthors?: string[]): string {
    if (!coAuthors || coAuthors.length === 0) return author;
    const all = [author, ...coAuthors.filter(Boolean)];
    if (all.length === 1) return all[0];
    if (all.length === 2) return `Av ${all[0]} og ${all[1]}`;
    return `Av ${all.slice(0, -1).join(', ')} og ${all[all.length - 1]}`;
}

function getStanceMeta(stance?: 'motinnlegg' | 'tilsvar' | 'stotte') {
    if (stance === 'motinnlegg') {
        return { label: 'Motinnlegg', badge: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    if (stance === 'stotte') {
        return { label: 'Støttende innlegg', badge: 'bg-green-50 text-green-700 border-green-200' };
    }
    return { label: 'Tilsvar', badge: 'bg-sand text-ink-500 border-sand-dark/60' };
}

interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    await syncStoreFromKV();
    const session = await getSession();
    const local = getPostBySlug(slug, Boolean(session?.isAdmin));
    const showMock = getSettings().showMockPosts !== false;
    const post = local || (showMock ? getMockPostBySlug(slug) : undefined);
    if (!post) return { title: 'Artikkel ikke funnet' };

    const cleanedDesc = stripMarkdown(post.content || '').slice(0, 155);
    const hasHttpImage = Boolean(post.image_url && /^https?:\/\//i.test(post.image_url));

    return {
        title: post.title,
        description: cleanedDesc,
        openGraph: {
            type: 'article',
            title: post.title,
            description: cleanedDesc,
            url: `/posts/${post.slug}`,
            siteName: 'Ytre',
            ...(hasHttpImage ? { images: [{ url: post.image_url!, alt: post.title }] } : {}),
        },
        twitter: {
            card: 'summary_large_image',
            title: post.title,
            description: cleanedDesc,
            ...(hasHttpImage ? { images: [post.image_url!] } : {}),
        },
    };
}

export default async function PostPage({ params }: PageProps) {
    const { slug } = await params;
    await Promise.all([syncStoreFromKV(), syncEngagementFromKV()]);
    const session = await getSession();
    const showMock = getSettings().showMockPosts !== false;

    // Check local storage first (including unpublished for admin or author)
    const enrichedLocal = getEnrichedPostBySlug(slug, true);
    if (enrichedLocal && enrichedLocal.status !== 'published') {
        const canView = session?.isAdmin || session?.id === enrichedLocal.authorId;
        if (!canView) {
            notFound();
        }
    }

    const mockPost = showMock ? getMockPostBySlug(slug) : undefined;
    const post: any = enrichedLocal || (mockPost ? {
        ...mockPost,
        status: 'published',
        created_at: mockPost.created_at || new Date().toISOString(),
        profiles: mockPost.profiles || { username: mockPost.authorName || 'Anonym' },
    } : null);

    if (!post) notFound();

    const replies = getRepliesForPost(post.id, post.slug);
    const dateStr = new Date(post.created_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
    const isBase64 = post.image_url?.startsWith('data:');
    const wordCount = countArticleWords(post.content || '');
    const readingMinutes = estimateReadingMinutes(wordCount) || 1;
    const authorDisplayName = post.profiles?.username || post.authorName || 'Anonym';
    const authorId = post.authorId || authorDisplayName;
    const authorHref = `/skribent/${encodeURIComponent(authorId)}`;
    const replyTargetStance = post.replyTo ? getStanceMeta(post.replyTo.stance) : null;
    const coverCredit = formatPhotoCredit(post.photographer);

    const initialBookmarked = session ? isBookmarked(session.id, post.id) || isBookmarked(session.id, post.slug) : false;
    const initialFollowing = session ? isFollowing(session.id, authorId) : false;
    const followerCount = getFollowerCount(authorId);

    // Related articles ("Les videre")
    const candidateMap = new Map<string, any>();
    for (const p of getEnrichedPosts()) {
        if (p.slug === post.slug || p.id === post.id) continue;
        candidateMap.set(p.slug, p);
    }
    if (showMock) {
        for (const mp of MOCK_POSTS) {
            if (mp.slug === post.slug || mp.id === post.id) continue;
            if (!candidateMap.has(mp.slug)) candidateMap.set(mp.slug, mp);
        }
    }
    const candidates = Array.from(candidateMap.values());
    const sameCategory = candidates.filter(c => c.category === post.category);
    const sameAuthor = candidates.filter(c => c.category !== post.category && c.authorId === authorId);
    const rest = candidates.filter(c => c.category !== post.category && c.authorId !== authorId);
    const relatedPosts = [...sameCategory, ...sameAuthor, ...rest].slice(0, 3);

    const cleanedDescription = stripMarkdown(post.content || '').slice(0, 180);
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: post.title,
        description: post.subtitle || cleanedDescription,
        datePublished: post.created_at,
        dateModified: post.updatedAt || post.created_at,
        author: {
            '@type': 'Person',
            name: authorDisplayName,
            url: `https://ytre.no${authorHref}`,
        },
        publisher: {
            '@type': 'Organization',
            name: 'Ytre',
            url: 'https://ytre.no',
            logo: {
                '@type': 'ImageObject',
                url: 'https://ytre.no/icon-512.png',
            },
        },
        mainEntityOfPage: `https://ytre.no/posts/${post.slug}`,
        articleSection: CATEGORY_LABEL[post.category] || post.category,
        wordCount,
        image: post.image_url && /^https?:\/\//i.test(post.image_url)
            ? [post.image_url]
            : [`https://ytre.no/posts/${post.slug}/opengraph-image`],
    };

    return (
        <div className="min-h-screen px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-12 max-w-[72ch] mx-auto">
            <ReadingProgress />
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink transition-colors mb-5 sm:mb-8 group">
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                Tilbake til forsiden
            </Link>

            {post.status === 'pending' && (
                <div className="mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-start gap-2.5 text-sm">
                        <span className="text-base mt-0.5">⏳</span>
                        <div>
                            <p className="font-bold">Forhåndsvisning (avventer godkjenning)</p>
                            <p className="text-xs opacity-90 mt-0.5">Denne artikkelen er ikke publisert ennå og er kun synlig for deg og redaksjonen.</p>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-500 text-white hover:bg-amber-600 transition-all shadow-sm shrink-0">
                            Gå til admin →
                        </Link>
                    )}
                </div>
            )}

            {post.status === 'unlisted' && (
                <div className="mb-6 p-4 rounded-2xl bg-slate-500/10 border border-slate-500/30 text-slate-900 dark:text-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-start gap-2.5 text-sm">
                        <span className="text-base mt-0.5">📦</span>
                        <div>
                            <p className="font-bold">Avpublisert (De-listet)</p>
                            <p className="text-xs opacity-90 mt-0.5">Denne artikkelen er skjult fra forsiden og er kun synlig for deg og redaksjonen.</p>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-700 text-white hover:bg-slate-800 transition-all shadow-sm shrink-0">
                            Gå til admin →
                        </Link>
                    )}
                </div>
            )}

            {post.status === 'draft' && (
                <div className="mb-6 p-4 rounded-2xl bg-fjord/10 border border-fjord/30 text-ink flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-start gap-2.5 text-sm">
                        <span className="text-base mt-0.5">📝</span>
                        <div>
                            <p className="font-bold">Utkast</p>
                            <p className="text-xs opacity-90 mt-0.5">Dette innlegget er lagret som utkast og er ikke synlig for andre.</p>
                        </div>
                    </div>
                </div>
            )}

            {post.status === 'rejected' && (
                <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-900 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-start gap-2.5 text-sm">
                        <span className="text-base mt-0.5">❌</span>
                        <div>
                            <p className="font-bold">Avvist artikkel</p>
                            <p className="text-xs opacity-90 mt-0.5">Denne artikkelen ble avvist av redaksjonen og vises ikke offentlig.</p>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-red-600 text-white hover:bg-red-700 transition-all shadow-sm shrink-0">
                            Gå til admin →
                        </Link>
                    )}
                </div>
            )}

            {post.status === 'published' && <ViewTracker postId={post.id} slug={post.slug} />}

            {/* Debate context banner if this article is a rebuttal / tilsvar */}
            {post.replyTo && replyTargetStance && (
                <div className="mb-6 rounded-2xl border border-sand-dark/50 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-card">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${replyTargetStance.badge}`}>
                                <CornerDownRight className="w-3 h-3" />
                                {replyTargetStance.label}
                            </span>
                            <span className="text-xs text-ink-300">av {post.replyTo.authorName}</span>
                        </div>
                        <p className="text-sm font-semibold text-ink truncate">
                            Svar på «{post.replyTo.title}»
                        </p>
                    </div>
                    <Link
                        href={`/posts/${encodeURIComponent(post.replyTo.slug)}`}
                        className="text-xs font-semibold text-fjord hover:underline whitespace-nowrap shrink-0"
                    >
                        Les opprinnelig innlegg →
                    </Link>
                </div>
            )}

            <article>
                {/* Hero image (base64 or URL) */}
                {post.image_url && (
                    <figure className="mb-6 sm:mb-8">
                        <div className="relative w-full h-52 sm:h-72 lg:h-80 rounded-2xl sm:rounded-3xl overflow-hidden shadow-lg">
                            {isBase64 ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={post.image_url} alt={post.imageCaption || post.title} className="w-full h-full object-cover" />
                            ) : (
                                <Image src={post.image_url} alt={post.imageCaption || post.title} fill className="object-cover" priority />
                            )}
                        </div>
                        {(post.imageCaption || coverCredit) && (
                            <figcaption className="text-xs text-ink-400 mt-2.5 text-center italic px-2 leading-relaxed">
                                {post.imageCaption && <span>{post.imageCaption}</span>}
                                {post.imageCaption && coverCredit && <span className="mx-1.5 not-italic opacity-50">·</span>}
                                {coverCredit && <span className="not-italic font-medium text-ink-300">{coverCredit}</span>}
                            </figcaption>
                        )}
                    </figure>
                )}

                <header className="mb-6 sm:mb-10">
                    {/* Filter buttons on the article */}
                    <div className="flex flex-wrap items-center gap-2 mb-3 sm:mb-4">
                        <Link
                            href={`/category/${CATEGORY_SLUG[post.category] || post.category}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all duration-200 select-none bg-white/80 hover:bg-white text-ink hover:text-fjord border border-white/80 shadow-[0_2px_10px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] hover:shadow-[0_4px_16px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,1)] hover:scale-[1.03] backdrop-blur-md"
                            style={{
                                WebkitBackdropFilter: 'blur(16px) saturate(180%)',
                                backdropFilter: 'blur(16px) saturate(180%)',
                            }}
                            title={`Vis alle innlegg i ${CATEGORY_LABEL[post.category] || post.category}`}
                        >
                            {CATEGORY_ICON[post.category] && (
                                <span className="text-[13px] leading-none">{CATEGORY_ICON[post.category]}</span>
                            )}
                            <span className="leading-none">{CATEGORY_LABEL[post.category] || post.category}</span>
                        </Link>

                        {post.angle && (
                            <Link
                                href={`/?angle=${encodeURIComponent(post.angle)}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-sand hover:bg-sand-dark/40 text-ink-500 border border-sand-dark/60 transition-all hover:scale-105"
                                title={`Filtrer på synsvinkel: ${post.angle}`}
                            >
                                <span>{post.angle}</span>
                            </Link>
                        )}

                        {post.readingLevel && (
                            <Link
                                href={`/?level=${post.readingLevel}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-sand hover:bg-sand-dark/40 text-ink-500 border border-sand-dark/60 transition-all hover:scale-105"
                                title="Filtrer på lesenivå"
                            >
                                <span>📖 {READING_LEVEL_LABEL[post.readingLevel] || post.readingLevel} nivå</span>
                            </Link>
                        )}

                        {post.audience && post.audience.length > 0 && post.audience.map((aud: string) => (
                            <Link
                                key={aud}
                                href={`/?audience=${aud}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-sand hover:bg-sand-dark/40 text-ink-500 border border-sand-dark/60 transition-all hover:scale-105"
                                title="Filtrer på målgruppe"
                            >
                                <span>👥 {AUDIENCE_LABEL[aud] || aud}</span>
                            </Link>
                        ))}

                        {post.orgLevel && (
                            <Link
                                href={`/?orgLevel=${post.orgLevel}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-fjord/10 text-fjord-dark hover:bg-fjord/20 border border-fjord/20 transition-all hover:scale-105"
                                title="Filtrer på avsendertype"
                            >
                                <span>🏛️ {ORG_LEVEL_LABEL[post.orgLevel] || post.orgLevel}</span>
                            </Link>
                        )}

                        {post.regions && post.regions.length > 0 && post.regions.map((r: { id: string; name: string }) => (
                            <Link
                                key={r.id}
                                href={`/?region=${r.id}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-fjord/10 text-fjord-dark hover:bg-fjord/20 border border-fjord/20 transition-all hover:scale-105"
                                title={`Filtrer på region: ${r.name}`}
                            >
                                <span>📍 {r.name}</span>
                            </Link>
                        ))}

                        {post.allowLicensing && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber/15 border border-amber/30 text-[11px] font-bold text-amber-800">
                                <span>✓ Lisensierbar</span>
                            </span>
                        )}

                        <AiDisclosureBadge disclosure={post.aiDisclosure} />
                    </div>

                    <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold text-ink leading-tight mb-3 sm:mb-4 tracking-tight break-words hyphens-auto">
                        {post.title}
                    </h1>
                    {post.subtitle && (
                        <p className="text-base sm:text-xl text-ink-400 mb-4 sm:mb-6 leading-relaxed">{post.subtitle}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pb-5 sm:pb-8 border-b border-sand-dark/40">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <Link href={authorHref} className="flex items-center gap-2.5 group min-w-0">
                                {post.profiles?.avatar_url ? (
                                    <img
                                        src={post.profiles.avatar_url}
                                        alt=""
                                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-sand-dark object-cover shrink-0"
                                    />
                                ) : (
                                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-white text-xs sm:text-sm font-bold shrink-0 shadow-sm"
                                        style={{ backgroundColor: 'var(--btn-color)' }}>
                                        {authorDisplayName[0].toUpperCase()}
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-ink leading-none group-hover:underline truncate">
                                        {formatAuthors(authorDisplayName, post.coAuthors)}
                                        {post.organization && (
                                            <span className="text-fjord ml-1.5 font-bold italic opacity-85">
                                                · {post.position && `${post.position}, `}{post.organization}
                                            </span>
                                        )}
                                    </p>
                                    <p className="text-xs text-ink-300 mt-1 flex flex-wrap items-center gap-2">
                                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{dateStr}</span>
                                        <span className="text-sand-dark/60">·</span>
                                        <span>⏱️ {readingMinutes} min</span>
                                    </p>
                                </div>
                            </Link>
                            {post.status === 'published' && session?.id !== authorId && (
                                <FollowWriterButton
                                    authorId={authorId}
                                    authorName={authorDisplayName}
                                    initialFollowing={initialFollowing}
                                    initialCount={followerCount}
                                    compact
                                />
                            )}
                        </div>
                        <div className="flex items-center gap-2 ml-auto sm:ml-0">
                            <span className="flex items-center gap-1 text-xs text-ink-300 mr-0.5">
                                <Eye className="w-3.5 h-3.5" />{post.view_count || 0} visninger
                            </span>
                            {post.status === 'published' && (
                                <BookmarkButton
                                    postId={post.id}
                                    slug={post.slug}
                                    initialBookmarked={initialBookmarked}
                                    compact
                                />
                            )}
                            <ShareButton title={post.title} />
                        </div>
                    </div>
                </header>

                <AiDisclosureNotice disclosure={post.aiDisclosure} />

                {/* Body */}
                <div className="reading-body">
                    <ArticleBody content={post.content} />
                </div>

                <div className="mt-8 sm:mt-12 pt-6 border-t border-sand-dark/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                    <p className="text-sm font-semibold text-ink-300">Hva synes du om innlegget?</p>
                    <ReactionPanel targetId={post.slug} initialReactions={post.reactions || {}} />
                </div>

                {/* Notice & Takedown modal trigger (e-handelsloven § 18) */}
                <div className="mt-3 flex items-center justify-end">
                    <ReportButton
                        postId={post.id}
                        postTitle={post.title}
                        postSlug={post.slug}
                        postAuthorName={authorDisplayName}
                    />
                </div>

                {/* Debate Thread / Tilsvar og motinnlegg */}
                {post.status === 'published' && (
                    <section className="mt-12 pt-8 border-t border-sand-dark/40">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                            <div>
                                <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
                                    <CornerDownRight className="w-5 h-5 text-ink-400" />
                                    Tilsvar og motinnlegg
                                    {replies.length > 0 && (
                                        <span className="text-sm font-normal text-ink-300">({replies.length})</span>
                                    )}
                                </h2>
                                <p className="text-xs text-ink-300 mt-0.5">
                                    Svar på dette innlegget med en egen kronikk som kobles rett i debatttråden.
                                </p>
                            </div>
                            <Link
                                href={`/skriv?svar=${encodeURIComponent(post.slug)}`}
                                className="btn-universal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm shrink-0"
                            >
                                <PenLine className="w-3.5 h-3.5" />
                                Skriv tilsvar
                            </Link>
                        </div>

                        {replies.length > 0 ? (
                            <div className="border-l-2 border-sand-dark/50 pl-4 sm:pl-5 space-y-3">
                                {replies.map(reply => {
                                    const meta = getStanceMeta(reply.replyTo?.stance);
                                    const replyExcerpt = stripMarkdown(reply.content || '').slice(0, 140);
                                    const replyAuthor = reply.profiles?.username || reply.authorName || 'Anonym';
                                    return (
                                        <div
                                            key={reply.id}
                                            className="bg-white rounded-2xl border border-sand-dark/40 p-4 sm:p-5 shadow-card"
                                        >
                                            <div className="flex flex-wrap items-center gap-2 mb-2">
                                                <span className={`inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${meta.badge}`}>
                                                    {meta.label}
                                                </span>
                                                <Link
                                                    href={`/skribent/${encodeURIComponent(reply.authorId || replyAuthor)}`}
                                                    className="text-xs font-semibold text-ink-400 hover:text-ink hover:underline"
                                                >
                                                    {replyAuthor}
                                                </Link>
                                                <span className="text-[11px] text-ink-300">
                                                    · {new Date(reply.created_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                </span>
                                            </div>
                                            <Link href={`/posts/${reply.slug}`} className="group block">
                                                <h3 className="font-display font-bold text-ink text-base sm:text-lg leading-snug group-hover:text-fjord transition-colors">
                                                    {reply.title}
                                                </h3>
                                                {replyExcerpt && (
                                                    <p className="text-xs sm:text-sm text-ink-400 mt-1 line-clamp-2 leading-relaxed">
                                                        {replyExcerpt}{replyExcerpt.length >= 140 ? '…' : ''}
                                                    </p>
                                                )}
                                                <span className="inline-block mt-2.5 text-xs font-semibold text-fjord group-hover:underline">
                                                    Les hele tilsvaret →
                                                </span>
                                            </Link>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="bg-white/60 rounded-2xl border border-dashed border-sand-dark/60 p-5 text-center sm:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <p className="text-xs sm:text-sm text-ink-400">
                                    Har du et annet perspektiv eller vil utdype saken? Bli den første til å skrive et tilsvar.
                                </p>
                                <Link
                                    href={`/skriv?svar=${encodeURIComponent(post.slug)}`}
                                    className="text-xs font-semibold text-fjord hover:underline whitespace-nowrap shrink-0"
                                >
                                    Start debatttråd →
                                </Link>
                            </div>
                        )}
                    </section>
                )}

                <div className="mt-8 sm:mt-12">
                    <CommentSection postId={post.id} />
                </div>

                {relatedPosts.length > 0 && (
                    <section className="mt-14 pt-10 border-t border-sand-dark/40">
                        <h2 className="font-display text-xl font-bold text-ink mb-5">Les videre</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            {relatedPosts.map(rel => {
                                const relAuthor = rel.profiles?.username || rel.authorName || 'Anonym';
                                const relWords = countArticleWords(rel.content || '');
                                const relMins = estimateReadingMinutes(relWords) || 1;
                                const relCat = CATEGORY_LABEL[rel.category] || rel.category;
                                return (
                                    <Link
                                        key={rel.slug}
                                        href={`/posts/${rel.slug}`}
                                        className="bg-white rounded-2xl border border-sand-dark/40 overflow-hidden shadow-card hover:border-fjord/40 transition-all group flex flex-col"
                                    >
                                        <div className="h-28 bg-sand/60 overflow-hidden shrink-0">
                                            {rel.image_url ? (
                                                <img
                                                    src={rel.image_url}
                                                    alt={rel.title}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-fjord font-display font-bold text-2xl bg-fjord/5">
                                                    {(rel.title || 'Y')[0].toUpperCase()}
                                                </div>
                                            )}
                                        </div>
                                        <div className="p-3.5 flex flex-col flex-1">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-300 mb-1">
                                                {relCat}
                                            </span>
                                            <h3 className="font-display font-bold text-sm text-ink leading-snug line-clamp-2 group-hover:text-fjord transition-colors">
                                                {rel.title}
                                            </h3>
                                            <p className="text-[11px] text-ink-300 mt-auto pt-2.5 truncate">
                                                {relAuthor} · ca. {relMins} min
                                            </p>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </section>
                )}

                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{
                        __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
                    }}
                />
            </article>
        </div>
    );
}
