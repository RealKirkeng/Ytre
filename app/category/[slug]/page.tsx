import { getEnrichedPosts, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { MasonryGrid } from '@/components/MasonryGrid';
import type { Post } from '@/components/ArticleCard';
import { CATEGORY_LABEL, CATEGORY_ICON, SLUG_TO_DB_CATEGORY } from '@/lib/constants';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getInitialColumns } from '@/lib/viewport.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { stripMarkdown } from '@/lib/text-utils';

interface Props { params: Promise<{ slug: string }> }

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
    const { slug } = await params;
    const dbCat = SLUG_TO_DB_CATEGORY[slug];
    const label = CATEGORY_LABEL[dbCat] || slug;
    return { title: label };
}

async function getPostsByCategory(dbCategory: string): Promise<Post[]> {
    await syncStoreFromKV();
    const local = getEnrichedPosts({ category: dbCategory });
    const mock = getSettings().showMockPosts !== false ? MOCK_POSTS.filter((p) => p.category === dbCategory) : [];
    return [...local, ...mock].map(toCardPost);
}

export default async function CategoryPage({ params }: Props) {
    const { slug } = await params;
    const dbCat = SLUG_TO_DB_CATEGORY[slug];

    if (!dbCat) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center text-center px-4">
                <div>
                    <div className="text-5xl mb-4">🔍</div>
                    <h1 className="font-display text-2xl font-bold text-ink mb-2">Kategori ikke funnet</h1>
                    <Link href="/" className="text-fjord text-sm font-medium hover:underline">← Tilbake til forsiden</Link>
                </div>
            </div>
        );
    }

    const [posts, initialColumns] = await Promise.all([getPostsByCategory(dbCat), getInitialColumns()]);
    const label = CATEGORY_LABEL[dbCat] || dbCat;
    const icon = CATEGORY_ICON[dbCat] || '📄';

    return (
        <div className="min-h-screen">
            <section className="px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-16 max-w-7xl mx-auto">
                {/* Header */}
                <div className="mb-10">
                    <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-ink transition-colors mb-6">
                        ← Alle kategorier
                    </Link>
                    <div className="flex items-center gap-3">
                        <span className="text-4xl">{icon}</span>
                        <div>
                            <h1 className="font-display text-4xl font-bold text-ink">{label}</h1>
                            <p className="text-ink-300 text-sm mt-1">{posts.length} innlegg</p>
                        </div>
                    </div>
                </div>
                <MasonryGrid posts={posts} initialColumns={initialColumns} />
            </section>
        </div>
    );
}
