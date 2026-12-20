import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/local-auth.server';
import { getPostById, getEnrichedPostBySlug, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';
import {
    syncEngagementFromKV,
    isBookmarked,
    toggleBookmark,
    flushEngagementToKV,
} from '@/lib/engagement-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const postId = req.nextUrl.searchParams.get('postId')?.trim() || '';
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user || !postId) {
        return NextResponse.json({ bookmarked: false });
    }
    await syncEngagementFromKV();
    return NextResponse.json({ bookmarked: isBookmarked(user.id, postId) });
}

export async function POST(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Logg inn for å lagre artikler.' }, { status: 401 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const postId = typeof body?.postId === 'string' ? body.postId.trim() : '';
    const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
    if (!postId && !slug) {
        return NextResponse.json({ error: 'postId eller slug er påkrevd.' }, { status: 400 });
    }

    await Promise.all([syncStoreFromKV(), syncEngagementFromKV(true)]);

    const real =
        (postId ? getPostById(postId) : null) ||
        (slug ? getEnrichedPostBySlug(slug, false) : null);
    const showMock = getSettings().showMockPosts !== false;
    const mock =
        !real && showMock
            ? MOCK_POSTS.find(p => (postId && p.id === postId) || (slug && p.slug === slug))
            : undefined;
    const target: any = real || mock;

    if (!target) {
        // Allow removing an already-bookmarked entry even if the post was later deleted/hidden
        if (isBookmarked(user.id, postId || slug)) {
            const bookmarked = toggleBookmark(user.id, {
                postId: postId || slug,
                slug: slug || postId,
                title: '',
                category: 'society',
                authorId: '',
                authorName: '',
                readTimeMinutes: 1,
            });
            await flushEngagementToKV();
            return NextResponse.json({ bookmarked });
        }
        return NextResponse.json({ error: 'Fant ikke artikkelen.' }, { status: 404 });
    }

    const words = countArticleWords(target.content || '');
    const mins = Math.max(1, estimateReadingMinutes(words));
    const authorName = target.profiles?.username || target.authorName || 'Anonym';

    const bookmarked = toggleBookmark(user.id, {
        postId: target.id,
        slug: target.slug,
        title: target.title,
        ...(target.subtitle ? { subtitle: target.subtitle } : {}),
        category: target.category || 'society',
        authorId: target.authorId || authorName,
        authorName,
        ...(target.image_url ? { image_url: target.image_url } : {}),
        readTimeMinutes: mins,
    });

    await flushEngagementToKV();
    return NextResponse.json({ bookmarked });
}
