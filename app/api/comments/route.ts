import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, getAllUsers } from '@/lib/local-auth.server';
import {
    getComments,
    createComment,
    getCommentsByAuthor,
    getPostById,
    getPostSlugMap,
    syncStoreFromKV,
    flushStoreToKV,
} from '@/lib/local-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';

export const runtime = 'nodejs';

// GET /api/comments?postId=xxx&authorId=yyy
export async function GET(req: NextRequest) {
    await syncStoreFromKV();
    const postId = req.nextUrl.searchParams.get('postId');
    const authorId = req.nextUrl.searchParams.get('authorId');

    if (authorId) {
        const slugMap = getPostSlugMap();
        for (const mp of MOCK_POSTS) {
            if (!slugMap.has(mp.id)) {
                slugMap.set(mp.id, { slug: mp.slug, title: mp.title });
            }
        }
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

    // Join with cached user data
    const users = getAllUsers();
    const userMap = new Map<string, string | undefined>(users.map(u => [u.id, u.avatarUrl]));

    const enriched = comments.map(c => ({
        ...c,
        authorAvatar: userMap.get(c.authorId),
    }));

    return NextResponse.json(enriched);
}

// POST /api/comments
export async function POST(req: NextRequest) {
    await syncStoreFromKV();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Logg inn for å kommentere.' }, { status: 401 });

    const { postId, content, parentId } = await req.json();
    if (!postId || !content?.trim()) {
        return NextResponse.json({ error: 'postId og innhold er påkrevd.' }, { status: 400 });
    }
    if (content.length > 500) {
        return NextResponse.json({ error: 'Kommentar er for lang (maks 500 tegn).' }, { status: 400 });
    }

    const comment = createComment({
        postId,
        content: content.trim(),
        parentId,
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
