import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, seedTestUser } from '@/lib/local-auth.server';
import { syncPostsFromKV, getPostById } from '@/lib/local-store.server';
import {
    syncLicensingFromKV,
    flushLicensingToKV,
    getApprovedPostIdsForRequester,
    recordLicensingUsage,
} from '@/lib/licensing-store.server';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function validateOptionalUrl(raw: string): string | undefined {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
        return parsed.toString();
    } catch {
        return undefined;
    }
}

export async function POST(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }
    if (!user.isEditorial && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun redaksjonskontoer kan registrere viderepublisering.' }, { status: 403 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const postId = typeof body?.postId === 'string' ? body.postId.trim() : '';
    const publicationName = typeof body?.publicationName === 'string' ? body.publicationName.trim().slice(0, 100) : '';
    const rawUrl = typeof body?.publishedUrl === 'string' ? body.publishedUrl : '';
    const publishedUrl = validateOptionalUrl(rawUrl);
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : '';

    if (!postId) return NextResponse.json({ error: 'Artikkel mangler.' }, { status: 400 });
    if (publicationName.length < 2) {
        return NextResponse.json({ error: 'Skriv inn navn på redaksjon eller publikasjon.' }, { status: 400 });
    }
    if (rawUrl.trim() && !publishedUrl) {
        return NextResponse.json({ error: 'Lenken må starte med http:// eller https://.' }, { status: 400 });
    }

    await Promise.all([syncPostsFromKV(), syncLicensingFromKV(true)]);

    const realPost = getPostById(postId);
    const mockPost = !realPost ? MOCK_POSTS.find(p => p.id === postId) : undefined;
    const target: any = realPost || mockPost;

    if (!target) {
        return NextResponse.json({ error: 'Fant ikke artikkelen.' }, { status: 404 });
    }

    const isAllowed = Boolean(target.allowLicensing) || getApprovedPostIdsForRequester(user.id).has(target.id);
    if (!isAllowed) {
        return NextResponse.json({ error: 'Artikkelen er ikke lisensiert for denne redaksjonen ennå.' }, { status: 403 });
    }

    const authorId = target.authorId || `mock-${target.authorName || 'anonym'}`;
    const log = recordLicensingUsage({
        postId: target.id,
        postSlug: target.slug,
        postTitle: target.title,
        authorId,
        requesterId: user.id,
        publicationName,
        publishedUrl,
        note,
    });

    let notifiedAuthor = false;
    if (realPost && authorId && !authorId.startsWith('mock-') && authorId !== user.id) {
        await syncNotificationsFromKV(true);
        createNotification({
            userId: authorId,
            type: 'licensing_used',
            title: 'Artikkelen din viderepubliseres!',
            message: `${publicationName} har registrert publisering av «${target.title}».`,
            href: '/profil?tab=licensing',
            actorName: publicationName,
            dedupeKey: `licensing-used:${log.id}`,
        });
        await flushNotificationsToKV();
        notifiedAuthor = true;
    }

    await flushLicensingToKV();

    return NextResponse.json({ log, notifiedAuthor }, { status: 201 });
}
