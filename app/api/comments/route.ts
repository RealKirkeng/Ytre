import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyToken, getAllUsers } from '@/lib/local-auth.server';
import {
    getComments,
    getAllCommentsAdmin,
    getCommentById,
    deleteComment,
    createComment,
    getCommentsByAuthor,
    getEnrichedPosts,
    getPostById,
    getPostSlugMap,
    getSettings,
    syncStoreFromKV,
    flushStoreToKV,
} from '@/lib/local-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { checkRateLimit } from '@/lib/rate-limit.server';
import { checkContent } from '@/lib/moderation';

export const runtime = 'nodejs';

// GET /api/comments?postId=xxx&authorId=yyy&admin=1
export async function GET(req: NextRequest) {
    await syncStoreFromKV();
    const isAdminQuery = req.nextUrl.searchParams.get('admin') === '1';
    const postId = req.nextUrl.searchParams.get('postId');
    const authorId = req.nextUrl.searchParams.get('authorId');

    const slugMap = getPostSlugMap();
    const showMock = getSettings().showMockPosts !== false;
    if (showMock) {
        for (const mp of MOCK_POSTS) {
            if (!slugMap.has(mp.id)) {
                slugMap.set(mp.id, { slug: mp.slug, title: mp.title });
            }
        }
    }

    if (isAdminQuery) {
        const token = req.cookies.get('auth-token')?.value;
        const user = token ? await verifyToken(token) : null;
        if (!user?.isAdmin) {
            return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
        }
        const users = getAllUsers();
        const avatarMap = new Map<string, string | undefined>(users.map(u => [u.id, u.avatarUrl]));
        const enriched = getAllCommentsAdmin().map(c => {
            const meta = slugMap.get(c.postId);
            return {
                ...c,
                postSlug: meta?.slug,
                postTitle: meta?.title,
                authorAvatar: avatarMap.get(c.authorId),
            };
        });
        return NextResponse.json(enriched);
    }

    if (authorId) {
        const enriched = getCommentsByAuthor(authorId).map(c => {
            const meta = slugMap.get(c.postId);
            return {
                ...c,
                postSlug: meta?.slug,
                postTitle: meta?.title,
            };
        });
        return NextResponse.json(enriched);
    }

    if (!postId) return NextResponse.json({ error: 'postId required' }, { status: 400 });
    const comments = getComments(postId);

    const users = getAllUsers();
    const userMap = new Map<string, string | undefined>(users.map(u => [u.id, u.avatarUrl]));

    // Real published post stats per author for UserBadge
    const authorStats = new Map<string, { postCount: number; totalViews: number }>();
    const addStats = (id: string | undefined, views: number) => {
        if (!id) return;
        const curr = authorStats.get(id) || { postCount: 0, totalViews: 0 };
        curr.postCount += 1;
        curr.totalViews += views || 0;
        authorStats.set(id, curr);
    };
    for (const p of getEnrichedPosts()) {
        addStats(p.authorId, p.view_count || 0);
    }
    if (showMock) {
        for (const mp of MOCK_POSTS) {
            addStats(mp.authorId, mp.view_count || 0);
        }
    }

    const enriched = comments.map(c => {
        const stats = authorStats.get(c.authorId);
        return {
            ...c,
            authorId: c.authorId,
            authorAvatar: userMap.get(c.authorId),
            authorPostCount: stats?.postCount ?? 0,
            authorTotalViews: stats?.totalViews ?? 0,
        };
    });

    return NextResponse.json(enriched);
}

// POST /api/comments
export async function POST(req: NextRequest) {
    const rl = checkRateLimit(req, 'comments', 15, 10 * 60 * 1000);
    if (!rl.allowed) {
        return NextResponse.json(
            { error: 'Du kommenterer litt for raskt. Vent et øyeblikk før du prøver igjen.' },
            { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
        );
    }

    await syncStoreFromKV();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Logg inn for å kommentere.' }, { status: 401 });

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const { postId, content, parentId } = body || {};
    const trimmed = typeof content === 'string' ? content.trim() : '';
    if (!postId || !trimmed) {
        return NextResponse.json({ error: 'postId og innhold er påkrevd.' }, { status: 400 });
    }
    if (trimmed.length > 500) {
        return NextResponse.json({ error: 'Kommentar er for lang (maks 500 tegn).' }, { status: 400 });
    }

    const mod = checkContent('', trimmed);
    if (!mod.isClean) {
        return NextResponse.json(
            { error: 'Kommentaren inneholder språk som bryter med retningslinjene våre. Vennligst omformuler.' },
            { status: 400 }
        );
    }

    const comment = createComment({
        postId,
        content: trimmed,
        parentId: typeof parentId === 'string' && parentId.trim() ? parentId.trim() : undefined,
        authorId: user.id,
        authorName: user.name,
    });

    await flushStoreToKV();

    // Emit in-app notifications for post author and parent comment author
    const post = getPostById(postId);
    const mockPost = !post ? MOCK_POSTS.find(p => p.id === postId) : null;
    const targetSlug = post?.slug || mockPost?.slug || postId;
    const snippet = comment.content.length > 90 ? comment.content.slice(0, 90) + '…' : comment.content;

    let notified = false;
    await syncNotificationsFromKV(true);

    if (post && post.authorId && post.authorId !== user.id) {
        createNotification({
            userId: post.authorId,
            type: 'comment',
            title: `${user.name} kommenterte innlegget ditt`,
            message: `«${snippet}»`,
            href: `/posts/${targetSlug}`,
            actorName: user.name,
        });
        notified = true;
    }

    if (parentId) {
        const existing = getComments(postId);
        const parentComment = existing.find(c => c.id === parentId);
        if (
            parentComment &&
            parentComment.authorId &&
            parentComment.authorId !== user.id &&
            parentComment.authorId !== post?.authorId
        ) {
            createNotification({
                userId: parentComment.authorId,
                type: 'comment_reply',
                title: `${user.name} svarte på kommentaren din`,
                message: `«${snippet}»`,
                href: `/posts/${targetSlug}`,
                actorName: user.name,
            });
            notified = true;
        }
    }

    if (notified) {
        await flushNotificationsToKV();
    }

    return NextResponse.json(comment, { status: 201 });
}

// DELETE /api/comments { id }
export async function DELETE(req: NextRequest) {
    await syncStoreFromKV();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'id er påkrevd.' }, { status: 400 });

    const comment = getCommentById(id);
    if (!comment) return NextResponse.json({ error: 'Kommentar ikke funnet.' }, { status: 404 });

    if (!user.isAdmin && comment.authorId !== user.id) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }

    const deleted = deleteComment(id);
    if (!deleted) return NextResponse.json({ error: 'Kommentar ikke funnet.' }, { status: 404 });

    await flushStoreToKV();

    const post = getPostById(comment.postId);
    const mockPost = !post ? MOCK_POSTS.find(p => p.id === comment.postId) : null;
    const slug = post?.slug || mockPost?.slug;
    revalidatePath('/');
    if (slug) revalidatePath(`/posts/${slug}`);

    return NextResponse.json({ ok: true });
}
