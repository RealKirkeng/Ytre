import { NextRequest, NextResponse } from 'next/server';
import {
    incrementViewCount,
    getPostById,
    getPostBySlug,
    getSettings,
    syncStoreFromKV,
    flushStoreToKV,
} from '@/lib/local-store.server';
import { verifyToken } from '@/lib/local-auth.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';
import {
    syncEngagementFromKV,
    recordArticleRead,
    flushEngagementToKV,
} from '@/lib/engagement-store.server';

export const runtime = 'nodejs';

// POST /api/posts/view  { id: "post-id", slug?: "post-slug" }
export async function POST(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}));
        const id = typeof body?.id === 'string' ? body.id.trim() : '';
        const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
        if (!id && !slug) {
            return NextResponse.json({ error: 'id required' }, { status: 400 });
        }

        await syncStoreFromKV(true);
        if (id) {
            incrementViewCount(id);
            await flushStoreToKV();
        }

        // If the reader is signed in, also record reading progress for stats & yearly recap
        const token = req.cookies.get('auth-token')?.value;
        const user = token ? await verifyToken(token) : null;
        if (user) {
            const real = (id ? getPostById(id) : null) || (slug ? getPostBySlug(slug, false) : null);
            const showMock = getSettings().showMockPosts !== false;
            const mock =
                !real && showMock
                    ? MOCK_POSTS.find(p => (id && p.id === id) || (slug && p.slug === slug))
                    : undefined;
            const target: any = real || mock;
            if (target) {
                const words = countArticleWords(target.content || '');
                const readingMinutes = Math.max(1, estimateReadingMinutes(words));
                const authorName = target.profiles?.username || target.authorName || 'Anonym';
                await syncEngagementFromKV(true);
                recordArticleRead(user.id, {
                    postId: target.id,
                    slug: target.slug,
                    title: target.title,
                    category: target.category || 'society',
                    authorId: target.authorId || authorName,
                    authorName,
                    wordCount: words,
                    readingMinutes,
                });
                await flushEngagementToKV();
            }
        }

        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ ok: false }, { status: 500 });
    }
}
