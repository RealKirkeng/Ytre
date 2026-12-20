import { NextRequest, NextResponse } from 'next/server';
import { getPostBySlug, syncPostsFromKV } from '@/lib/local-store.server';
import { getMockPostBySlug } from '@/lib/mock-posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/posts/lookup?slug=... — returns basic target metadata for /skriv?svar=...
export async function GET(req: NextRequest) {
    const slug = req.nextUrl.searchParams.get('slug')?.trim();
    if (!slug) {
        return NextResponse.json({ error: 'slug er påkrevd.' }, { status: 400 });
    }

    await syncPostsFromKV();
    const real = getPostBySlug(slug);
    if (real) {
        return NextResponse.json({
            id: real.id,
            slug: real.slug,
            title: real.title,
            category: real.category,
            authorName: real.authorName,
            authorId: real.authorId,
        });
    }

    const mock = getMockPostBySlug(slug);
    if (mock) {
        return NextResponse.json({
            id: mock.id,
            slug: mock.slug,
            title: mock.title,
            category: mock.category,
            authorName: mock.profiles?.username || mock.authorName || 'Anonym',
            authorId: mock.authorId || `mock-${mock.profiles?.username || 'anon'}`,
        });
    }

    return NextResponse.json({ error: 'Fant ikke artikkelen.' }, { status: 404 });
}
