'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageCircle, TrendingUp, Eye, Check, CornerDownRight } from 'lucide-react';
import Image from 'next/image';
import {
    CATEGORY_LABEL,
    CATEGORY_SLUG,
    CATEGORY_ICON,
} from '@/lib/constants';
import { stripMarkdown } from '@/lib/text-utils';
import type { AiDisclosure } from '@/lib/constants';
import { AiDisclosureBadge } from '@/components/AiDisclosureBanner';

export { CATEGORY_LABEL, CATEGORY_SLUG, CATEGORY_ICON };

export interface Post {
    id: string;
    authorId?: string;
    title: string;
    slug: string;
    content: string;
    excerpt?: string;
    readTimeMinutes?: number;
    category: string;
    created_at: string;
    flag_count: number;
    view_count: number;
    is_featured: boolean;
    comment_count?: number;
    reply_count?: number;
    replyTo?: {
        postId: string;
        slug: string;
        title: string;
        authorName: string;
        stance?: 'motinnlegg' | 'tilsvar' | 'stotte';
    };
    image_url?: string;
    profiles?: { username: string; avatar_seed?: string; avatar_url?: string };
    regions?: { level: string; id: string; name: string }[];
    audience?: string[];
    angle?: string;
    readingLevel?: string;
    sources?: string[];
    organization?: string;
    position?: string;
    orgLevel?: string;
    coAuthors?: string[];
    authorName?: string;
    allowLicensing?: boolean;
    aiDisclosure?: AiDisclosure;
}

function getStancePrefix(stance?: 'motinnlegg' | 'tilsvar' | 'stotte'): string {
    if (stance === 'motinnlegg') return 'Motinnlegg til';
    if (stance === 'stotte') return 'Støtter';
    return 'Tilsvar til';
}

function getCardAuthorDisplay(authorName: string, coAuthors?: string[]): { label: string; tooltip?: string } {
    if (!coAuthors || coAuthors.length === 0) {
        return { label: authorName };
    }
    return {
        label: `${authorName} +${coAuthors.length}`,
        tooltip: `Forfattere: ${authorName}, ${coAuthors.join(', ')}`
    };
}

function AuthorLink({
    authorId,
    label,
    tooltip,
    className,
}: {
    authorId?: string;
    label: string;
    tooltip?: string;
    className?: string;
}) {
    const router = useRouter();
    const target = authorId || label;
    const go = (e: React.MouseEvent | React.KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        router.push(`/skribent/${encodeURIComponent(target)}`);
    };
    return (
        <span
            role="link"
            tabIndex={0}
            onClick={go}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') go(e); }}
            title={tooltip || `Se profilen til ${label}`}
            className={`hover:text-ink hover:underline cursor-pointer ${className || ''}`}
        >
            {label}
        </span>
    );
}

/* ── Category badge — lightweight crisp bubble (avoids stacked backdrop-blur cost) ── */
export function CategoryBadge({ category }: { category: string }) {
    const router = useRouter();
    const slug = CATEGORY_SLUG[category] || category;
    const label = CATEGORY_LABEL[category] || category;
    const icon = CATEGORY_ICON[category];

    return (
        <span
            role="link"
            tabIndex={0}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                router.push(`/category/${slug}`);
            }}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    router.push(`/category/${slug}`);
                }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors duration-200 select-none bg-white/95 hover:bg-white text-ink hover:text-fjord border border-sand-dark/50 shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
            title={`Vis alle innlegg i ${label}`}
        >
            {icon && <span className="text-[13px] leading-none">{icon}</span>}
            <span className="leading-none">{label}</span>
        </span>
    );
}

function excerpt(text: string, max = 120) {
    if (!text) return '';
    const cleaned = stripMarkdown(text);
    return cleaned.slice(0, max) + (cleaned.length > max ? '…' : '');
}

function readTime(content: string) {
    const words = stripMarkdown(content || '').split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 200));
}

function timeAgo(iso: string) {
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    if (d < 3600) return `${Math.floor(d / 60)} min siden`;
    if (d < 86400) return `${Math.floor(d / 3600)} t siden`;
    return `${Math.floor(d / 86400)} d siden`;
}

/* ─── Featured Card ─── */
export function FeaturedCard({ post, index }: { post: Post; index: number }) {
    const authorName = post.profiles?.username || post.authorName || 'Anonym';
    const authorInfo = getCardAuthorDisplay(authorName, post.coAuthors);
    const summary = post.excerpt
        ? stripMarkdown(post.excerpt).slice(0, 180) + (stripMarkdown(post.excerpt).length > 180 ? '…' : '')
        : excerpt(post.content, 180);
    return (
        <div className={`rounded-3xl ${index >= 3 ? 'article-card-deferred' : ''}`}>
            <Link
                href={`/posts/${post.slug}`}
                role="article"
                className="block group bg-white rounded-3xl border border-sand-dark/40 overflow-hidden shadow-card transition-transform duration-200 sm:hover:-translate-y-0.5 hover:shadow-card-hover"
            >
                {post.image_url && (
                    <div className="relative w-full h-44 sm:h-52">
                        {post.image_url.startsWith('data:') ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={post.image_url}
                                alt={post.title}
                                loading={index === 0 ? 'eager' : 'lazy'}
                                decoding="async"
                                fetchPriority={index === 0 ? 'high' : undefined}
                                className="w-full h-full object-cover"
                            />
                        ) : (
                            <Image
                                src={post.image_url}
                                alt={post.title}
                                fill
                                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                className="object-cover"
                                priority={index === 0}
                                fetchPriority={index === 0 ? 'high' : undefined}
                                unoptimized={post.image_url.startsWith('http')}
                            />
                        )}
                    </div>
                )}
                <div className="p-5 sm:p-7">
                    <div className="flex flex-wrap items-center gap-2 mb-3 sm:mb-4">
                        <CategoryBadge category={post.category} />
                        <AiDisclosureBadge disclosure={post.aiDisclosure} compact />
                        {post.view_count > 100 && (
                            <span className="flex items-center gap-1 text-xs text-amber font-medium">
                                <TrendingUp className="w-3 h-3" /> Trending
                            </span>
                        )}
                    </div>
                    {post.replyTo && (
                        <p className="flex items-center gap-1.5 text-xs text-ink-400 mb-2 truncate">
                            <CornerDownRight className="w-3.5 h-3.5 shrink-0 text-ink-300" />
                            <span className="truncate">
                                {getStancePrefix(post.replyTo.stance)} «{post.replyTo.title}»
                            </span>
                        </p>
                    )}
                    <h2 className="font-display text-xl sm:text-3xl font-bold text-ink leading-snug mb-3 group-hover:text-fjord transition-colors duration-200">
                        {post.title}
                    </h2>
                    <p className="text-ink-400 text-sm leading-relaxed mb-4 line-clamp-3">{summary}</p>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 sm:pt-4 border-t border-sand-dark/40">
                        <div className="flex items-center gap-2.5">
                            <Image
                                src={post.profiles?.avatar_url || `https://api.dicebear.com/8.x/initials/svg?seed=${encodeURIComponent(authorName)}&backgroundColor=5B89A8`}
                                alt=""
                                width={28}
                                height={28}
                                className="rounded-full border border-sand-dark object-cover shrink-0"
                                unoptimized={!post.profiles?.avatar_url}
                            />
                            <div className="flex items-center gap-1.5 text-xs text-ink-300">
                                <AuthorLink
                                    authorId={post.authorId}
                                    label={authorInfo.label}
                                    tooltip={authorInfo.tooltip}
                                    className="font-medium text-ink-300 truncate max-w-[120px] sm:max-w-none"
                                />
                                <span>·</span>
                                <span>{timeAgo(post.created_at)}</span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2.5 sm:gap-3 text-xs text-ink-300 ml-auto">
                            {post.allowLicensing && (
                                <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber/10 border border-amber/20 text-[10px] font-bold text-amber-700" title="Denne artikkelen kan lisensieres av andre mediehus">
                                    <Check className="w-3 h-3" />
                                    <span>Lisensierbar</span>
                                </div>
                            )}
                            {Boolean(post.reply_count && post.reply_count > 0) && (
                                <span className="flex items-center gap-1 text-ink-400 font-medium" title="Antall tilsvar og motinnlegg">
                                    <CornerDownRight className="w-3 h-3" />{post.reply_count}
                                </span>
                            )}
                            <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{post.view_count}</span>
                            <span className="flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" />{post.comment_count ?? 0}</span>
                        </div>
                    </div>
                </div>
            </Link>
        </div>
    );
}

/* ─── Standard Card ─── */
export function StandardCard({ post, index }: { post: Post; index: number }) {
    const authorName = post.profiles?.username || post.authorName || 'Anonym';
    const authorInfo = getCardAuthorDisplay(authorName, post.coAuthors);
    const summary = post.excerpt
        ? stripMarkdown(post.excerpt).slice(0, 100) + (stripMarkdown(post.excerpt).length > 100 ? '…' : '')
        : excerpt(post.content, 100);
    const minutes = post.readTimeMinutes ?? readTime(post.content);
    return (
        <div className={`rounded-2xl ${index >= 3 ? 'article-card-deferred' : ''}`}>
            <Link
                href={`/posts/${post.slug}`}
                role="article"
                className="block group bg-white rounded-2xl border border-sand-dark/40 overflow-hidden h-full shadow-card transition-transform duration-200 sm:hover:-translate-y-0.5 hover:shadow-card-hover"
            >
                {post.image_url && (
                    <div className="relative w-full h-36 sm:h-40">
                        {post.image_url.startsWith('data:') ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={post.image_url}
                                alt={post.title}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                            />
                        ) : (
                            <Image
                                src={post.image_url}
                                alt={post.title}
                                fill
                                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
                                className="object-cover"
                                unoptimized={post.image_url.startsWith('http')}
                            />
                        )}
                    </div>
                )}
                <div className="p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <CategoryBadge category={post.category} />
                            <AiDisclosureBadge disclosure={post.aiDisclosure} compact />
                        </div>
                        <span className="text-[10px] text-ink-300 font-medium shrink-0">⏱️ {minutes} min</span>
                    </div>
                    {post.replyTo && (
                        <p className="flex items-center gap-1 text-[11px] text-ink-400 mb-1.5 truncate">
                            <CornerDownRight className="w-3 h-3 shrink-0 text-ink-300" />
                            <span className="truncate">
                                {getStancePrefix(post.replyTo.stance)} «{post.replyTo.title}»
                            </span>
                        </p>
                    )}
                    <h3 className="font-display text-lg font-bold text-ink leading-snug mb-2 group-hover:text-fjord transition-colors duration-200 line-clamp-2">
                        {post.title}
                    </h3>
                    <p className="text-ink-400 text-sm leading-relaxed mb-4 line-clamp-2">{summary}</p>
                    <div className="flex items-center justify-between pt-3 border-t border-sand-dark/40 gap-2">
                        <div className="flex items-center gap-2 overflow-hidden min-w-0">
                            <Image
                                src={post.profiles?.avatar_url || `https://api.dicebear.com/8.x/initials/svg?seed=${encodeURIComponent(authorName)}&backgroundColor=5B89A8`}
                                alt=""
                                width={28}
                                height={28}
                                className="rounded-full border border-sand-dark object-cover shrink-0"
                                unoptimized={!post.profiles?.avatar_url}
                            />
                            {post.allowLicensing && (
                                <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            )}
                            <span className="text-xs text-ink-300 truncate">
                                <AuthorLink
                                    authorId={post.authorId}
                                    label={authorInfo.label}
                                    tooltip={authorInfo.tooltip}
                                />
                                {` · ${timeAgo(post.created_at)}`}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-ink-300 shrink-0">
                            {Boolean(post.reply_count && post.reply_count > 0) && (
                                <span className="flex items-center gap-0.5 text-ink-400 font-medium" title="Antall tilsvar">
                                    <CornerDownRight className="w-3 h-3" />{post.reply_count}
                                </span>
                            )}
                            <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{post.view_count}</span>
                            <span className="flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" />{post.comment_count ?? 0}</span>
                        </div>
                    </div>
                </div>
            </Link>
        </div>
    );
}

/* ─── Small Card ─── */
export function SmallCard({ post, index }: { post: Post; index: number }) {
    const authorName = post.profiles?.username || post.authorName || 'Anonym';
    const authorInfo = getCardAuthorDisplay(authorName, post.coAuthors);
    return (
        <div className={`rounded-2xl ${index >= 3 ? 'article-card-deferred' : ''}`}>
            <Link
                href={`/posts/${post.slug}`}
                role="article"
                className="block group bg-white rounded-2xl border border-sand-dark/40 overflow-hidden p-4 shadow-card transition-transform duration-200 sm:hover:-translate-y-0.5 hover:shadow-card-hover"
            >
                <div className="flex items-start gap-3">
                    <div className="shrink-0 mt-0.5"><CategoryBadge category={post.category} /></div>
                    <div className="min-w-0">
                        <h4 className="font-display text-sm font-bold text-ink leading-snug line-clamp-2 group-hover:text-fjord transition-colors duration-200">
                            {post.title}
                        </h4>
                        <p className="text-xs text-ink-300 mt-1.5 flex flex-wrap gap-x-1">
                            <span className="font-medium text-ink-300" title={authorInfo.tooltip}>{authorInfo.label}</span>
                            <span className="text-ink-300">· {timeAgo(post.created_at)}</span>
                        </p>
                    </div>
                </div>
            </Link>
        </div>
    );
}

/* ─── Ad Slot ─── */
export function AdCard() {
    return (
        <div className="rounded-2xl article-card-deferred">
            <Link
                href="/kontakt"
                className="bg-white rounded-2xl border-2 border-dashed border-sand-dark/60 p-5 flex flex-col items-center justify-center text-center min-h-[120px] shadow-card transition-transform duration-200 sm:hover:-translate-y-0.5 hover:shadow-card-hover"
            >
                <span className="text-xs font-semibold text-ink-300 uppercase tracking-widest mb-1">Sponset innhold</span>
                <p className="text-sm text-ink-400 font-medium">Annonseplass ledig</p>
                <p className="text-xs text-fjord mt-1 font-medium">kontakt@ytre.no →</p>
            </Link>
        </div>
    );
}

/* ─── Inline Ad (for article body) ─── */
export function InlineAd() {
    return (
        <div className="my-8 rounded-2xl border-2 border-dashed border-sand-dark/50 p-4 text-center bg-sand/40">
            <span className="text-xs font-semibold text-ink-300 uppercase tracking-widest">Sponset</span>
            <p className="text-sm text-ink-400 mt-1">Annonseplass</p>
        </div>
    );
}
