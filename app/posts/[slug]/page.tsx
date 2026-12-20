import { getPostBySlug, getEnrichedPostBySlug, syncStoreFromKV } from '@/lib/local-store.server';
import { getSession } from '@/lib/local-auth.server';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Clock, Eye } from 'lucide-react';
import { CommentSection } from '@/components/CommentSection';
import {
    CATEGORY_LABEL,
    CATEGORY_SLUG,
    CATEGORY_ICON,
    AUDIENCE_LABEL,
    READING_LEVEL_LABEL,
    ORG_LEVEL_LABEL,
} from '@/lib/constants';
import { ViewTracker } from '@/components/ViewTracker';
import ReactionPanel from '@/components/ReactionPanel';
import { ReadingProgress } from '@/components/ReadingProgress';
import { ArticleInlineImage } from '@/components/ArticleInlineImage';
import { ReportButton } from '@/components/ReportButton';

function formatAuthors(author: string, coAuthors?: string[]): string {
    if (!coAuthors || coAuthors.length === 0) return author;
    const all = [author, ...coAuthors.filter(Boolean)];
    if (all.length === 1) return all[0];
    if (all.length === 2) return `Av ${all[0]} og ${all[1]}`;
    return `Av ${all.slice(0, -1).join(', ')} og ${all[all.length - 1]}`;
}

// ── Mock posts as fallback for the demo slugs ─────────────────────────────────
const MOCK_MAP: Record<string, any> = {
    'er-karakterer-rettferdige': {
        id: '1', title: 'Er karakterer egentlig rettferdige?', slug: 'er-karakterer-rettferdige',
        category: 'school', createdAt: new Date(Date.now() - 7200000).toISOString(),
        flag_count: 0, view_count: 247, is_featured: true,
        image_url: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=1200&q=85',
        authorName: 'martine_e',
        content: `Karaktersystemet vårt er designet for å måle kunnskap, men gjør det egentlig det? Mange elever opplever at karakterer er mer et mål på memoreringsevne enn faktisk forståelse.

I en verden der kreativitet og kritisk tenkning stadig blir viktigere, bør vi spørre oss: er tallkarakterer utdatert?

Studier viser at karakterpress fører til økt stress og angst blant unge. Saken er satt på dagsorden av flere skolepolitikere, men lite har endret seg de siste ti årene.

## Hva sier forskningen?

Forskning på alternativ vurdering viser lovende resultater. Skoler som har innført mappevurdering rapporterer om mer engasjerte elever og bedre læringsutbytte på lengre sikt.

## Hva kan vi gjøre?

Det handler ikke nødvendigvis om å fjerne karakterer helt, men om å supplere dem med mer meningsfull tilbakemelding.`,
    },
    'psykisk-helse-sosiale-medier': {
        id: '2', title: 'Ungdommens psykiske helse i sosiale mediers tid', slug: 'psykisk-helse-sosiale-medier',
        category: 'mental_health', createdAt: new Date(Date.now() - 18000000).toISOString(),
        flag_count: 0, view_count: 189, is_featured: true,
        image_url: 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=1200&q=85',
        authorName: 'oskarl',
        content: `Vi bruker i snitt over 4 timer daglig på sosiale medier. Hva gjør dette med psyken vår?

Forskning peker på sammenhenger mellom høyt forbruk av Instagram og TikTok og økt risiko for depresjon og angst.

## Den doble naturen

Sosiale medier er verken godt eller vondt i seg selv. Det handler om hvordan vi bruker dem.

## Hva trenger vi?

Digital kompetanse bør inn i skolen på lik linje med lesing og skriving.`,
    },
    'stemmealer-16': {
        id: '3', title: 'Bør stemmealderen senkes til 16?', slug: 'stemmealer-16',
        category: 'politics', createdAt: new Date(Date.now() - 28800000).toISOString(),
        flag_count: 0, view_count: 134, is_featured: false,
        image_url: 'https://images.unsplash.com/photo-1540910419892-4a36d2c3266c?w=1200&q=85',
        authorName: 'sofiak',
        content: `Flere land i Europa har allerede senket stemmealderen til 16. Østerrike og Skottland er blant de fremste eksemplene.

16-åringer kan ta sertifikat, jobbe og betale skatt. De rammes av politiske beslutninger i årtier framover.

## Argumentene for

Unge velgere viser seg å ha høyere valgdeltakelse enn eldre debutanter.

## Argumentene mot

Modenheten varierer. Hjernen er ikke ferdig utviklet.`,
    },
};

interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    await syncStoreFromKV();
    const session = await getSession();
    const local = getPostBySlug(slug, Boolean(session?.isAdmin));
    const post = local || MOCK_MAP[slug];
    if (!post) return { title: 'Artikkel ikke funnet — Ytre' };
    return { title: `${post.title} — Ytre`, description: post.content.slice(0, 150) };
}

// Render markdown-like paragraphs with bold/italic and inline image support
function renderBody(content: string) {
    if (!content) return null;
    return content.split('\n\n').filter(Boolean).map((para, i) => {
        if (para.startsWith(':::image:')) {
            try {
                const data = JSON.parse(para.slice(9, -3));
                return <ArticleInlineImage key={i} {...data} />;
            } catch {
                return null;
            }
        }
        if (para.startsWith('## ')) return <h2 key={i} className="font-display text-2xl font-bold text-ink mt-10 mb-4">{para.slice(3)}</h2>;
        if (para.startsWith('### ')) return <h3 key={i} className="font-display text-xl font-semibold text-ink mt-8 mb-3">{para.slice(4)}</h3>;
        if (para.startsWith('> ')) return <blockquote key={i} className="border-l-4 border-fjord/40 pl-5 italic text-ink-400 my-6">{para.slice(2)}</blockquote>;
        const parts = para.split(/(\*\*.*?\*\*|\*.*?\*)/g).map((chunk, j) => {
            if (chunk.startsWith('**') && chunk.endsWith('**')) return <strong key={j} className="font-bold text-ink">{chunk.slice(2, -2)}</strong>;
            if (chunk.startsWith('*') && chunk.endsWith('*')) return <em key={j} className="italic">{chunk.slice(1, -1)}</em>;
            return chunk;
        });
        return <p key={i} className="text-ink-500 leading-[1.9] mb-6 text-[1.09rem]">{parts}</p>;
    });
}

export default async function PostPage({ params }: PageProps) {
    const { slug } = await params;
    await syncStoreFromKV();
    const session = await getSession();

    // Check local storage first (including unpublished for admin or author)
    const enrichedLocal = getEnrichedPostBySlug(slug, true);
    if (enrichedLocal && enrichedLocal.status !== 'published') {
        const canView = session?.isAdmin || session?.id === enrichedLocal.authorId;
        if (!canView) {
            notFound();
        }
    }

    const mockPost = MOCK_MAP[slug];
    const post = enrichedLocal || (mockPost ? {
        ...mockPost,
        created_at: mockPost.created_at || mockPost.createdAt || new Date().toISOString(),
        profiles: mockPost.profiles || { username: mockPost.authorName || 'Anonym' }
    } : null);

    if (!post) notFound();

    const paragraphs = post.content.split('\n\n').filter(Boolean);
    const dateStr = new Date(post.created_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
    const isBase64 = post.image_url?.startsWith('data:');
    const wordCount = post.content.replace(/\n/g, ' ').split(/\s+/).filter(Boolean).length;
    const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

    return (
        <div className="min-h-screen px-4 sm:px-6 lg:px-8 py-6 sm:py-10 max-w-[72ch] mx-auto">
            <ReadingProgress />
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink transition-colors mb-5 sm:mb-8 group">
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                Tilbake til forsiden
            </Link>

            {post.status === 'pending' && (
                <div className="mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 text-sm font-medium">
                        <span className="text-xl">⏳</span>
                        <div>
                            <span className="font-semibold block sm:inline mr-1">Venter på godkjenning:</span>
                            <span>Dette innlegget er under redaksjonell vurdering og er kun synlig for deg og redaksjonen.</span>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-500 text-white hover:bg-amber-600 transition-all shadow-sm shrink-0">
                            Gå til Admin for å godkjenne →
                        </Link>
                    )}
                </div>
            )}

            {post.status === 'unlisted' && (
                <div className="mb-6 p-4 rounded-2xl bg-slate-500/10 border border-slate-500/30 text-slate-900 dark:text-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 text-sm font-medium">
                        <span className="text-xl">📦</span>
                        <div>
                            <span className="font-semibold block sm:inline mr-1">Avpublisert (de-listet):</span>
                            <span>Dette innlegget vises ikke lenger på forsiden og er kun synlig for deg og redaksjonen.</span>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-700 text-white hover:bg-slate-800 transition-all shadow-sm shrink-0">
                            Åpne i Admin →
                        </Link>
                    )}
                </div>
            )}

            {post.status === 'draft' && (
                <div className="mb-6 p-4 rounded-2xl bg-fjord/10 border border-fjord/30 text-ink flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 text-sm font-medium">
                        <span className="text-xl">📝</span>
                        <div>
                            <span className="font-semibold block sm:inline mr-1">Utkast:</span>
                            <span>Dette innlegget er lagret som utkast og er ikke publisert ennå.</span>
                        </div>
                    </div>
                </div>
            )}

            {post.status === 'rejected' && (
                <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-900 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 text-sm font-medium">
                        <span className="text-xl">⛔</span>
                        <div>
                            <span className="font-semibold block sm:inline mr-1">Avvist / tatt ned:</span>
                            <span>Dette innlegget er ikke synlig for publikum.</span>
                        </div>
                    </div>
                    {session?.isAdmin && (
                        <Link href="/admin" className="inline-flex items-center justify-center text-xs font-semibold px-3 py-1.5 rounded-xl bg-red-600 text-white hover:bg-red-700 transition-all shadow-sm shrink-0">
                            Håndter i Admin →
                        </Link>
                    )}
                </div>
            )}

            {/* 5-second view tracker — invisible, fires after reading */}
            <ViewTracker postId={post.id} />

            <article>
                {/* Hero image — base64 or URL */}
                {post.image_url && (
                    <div className="relative w-full h-52 sm:h-72 lg:h-80 rounded-2xl sm:rounded-3xl overflow-hidden mb-6 sm:mb-8 shadow-lg">
                        {isBase64 ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={post.image_url} alt={post.title} className="w-full h-full object-cover" />
                        ) : (
                            <Image src={post.image_url} alt={post.title} fill className="object-cover" priority />
                        )}
                    </div>
                )}

                <header className="mb-6 sm:mb-10">
                    {/* Filter buttons on the article */}
                    <div className="flex flex-wrap items-center gap-2 mb-3 sm:mb-4">
                        {/* Category liquid glass bubble */}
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

                        {/* Angle / Synsvinkel */}
                        {post.angle && (
                            <Link
                                href={`/?angle=${encodeURIComponent(post.angle)}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-sand hover:bg-sand-dark/40 text-ink-500 border border-sand-dark/60 transition-all hover:scale-105"
                                title={`Filtrer på synsvinkel: ${post.angle}`}
                            >
                                <span>{post.angle}</span>
                            </Link>
                        )}

                        {/* Reading Level / Lesenivå */}
                        {post.readingLevel && (
                            <Link
                                href={`/?level=${post.readingLevel}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-sand hover:bg-sand-dark/40 text-ink-500 border border-sand-dark/60 transition-all hover:scale-105"
                                title="Filtrer på lesenivå"
                            >
                                <span>📖 {READING_LEVEL_LABEL[post.readingLevel] || post.readingLevel} nivå</span>
                            </Link>
                        )}

                        {/* Audience / Målgruppe */}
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

                        {/* Org Level */}
                        {post.orgLevel && (
                            <Link
                                href={`/?orgLevel=${post.orgLevel}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-fjord/10 text-fjord-dark hover:bg-fjord/20 border border-fjord/20 transition-all hover:scale-105"
                                title="Filtrer på avsendertype"
                            >
                                <span>🏛️ {ORG_LEVEL_LABEL[post.orgLevel] || post.orgLevel}</span>
                            </Link>
                        )}

                        {/* Regions */}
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

                        {/* Licensable badge */}
                        {post.allowLicensing && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber/15 border border-amber/30 text-[11px] font-bold text-amber-800">
                                <span>✓ Lisensierbar</span>
                            </span>
                        )}
                    </div>

                    <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold text-ink leading-tight mb-3 sm:mb-4 tracking-tight break-words hyphens-auto">
                        {post.title}
                    </h1>
                    {post.subtitle && (
                        <p className="text-base sm:text-xl text-ink-400 mb-4 sm:mb-6 leading-relaxed">{post.subtitle}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pb-5 sm:pb-8 border-b border-sand-dark/40">
                        <div className="flex items-center gap-2.5">
                            {post.profiles?.avatar_url ? (
                                <img
                                    src={post.profiles.avatar_url}
                                    alt=""
                                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-sand-dark object-cover shrink-0"
                                />
                            ) : (
                                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-white text-xs sm:text-sm font-bold shrink-0 shadow-sm"
                                    style={{ background: 'linear-gradient(135deg,#5B89A8,#A87B8E)' }}>
                                    {(post.profiles?.username || 'A')[0].toUpperCase()}
                                </div>
                            )}
                            <div>
                                <p className="text-sm font-semibold text-ink leading-none">
                                    {formatAuthors(post.profiles?.username || post.authorName || 'Anonym', post.coAuthors)}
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
                        </div>
                        <span className="flex items-center gap-1 text-xs text-ink-300 ml-auto sm:ml-0">
                            <Eye className="w-3.5 h-3.5" />{post.view_count || 0} visninger
                        </span>
                    </div>
                </header>

                {/* Body */}
                <div className="reading-body">
                    {renderBody(post.content)}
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
                        postAuthorName={post.authorName}
                    />
                </div>

                <div className="mt-8 sm:mt-12">
                    <CommentSection postId={post.id} />
                </div>
            </article>
        </div>
    );
}
