import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyToken, seedTestUser } from '@/lib/local-auth.server';
import {
    syncPostsFromKV,
    getPostById,
    updatePost,
    flushStoreToKV,
} from '@/lib/local-store.server';
import {
    syncLicensingFromKV,
    flushLicensingToKV,
    getLicensingRequestById,
    getLicensingRequestsForAuthor,
    getLicensingRequestsByRequester,
    getApprovedPostIdsForRequester,
    hasPendingRequest,
    createLicensingRequest,
    respondToLicensingRequest,
    deleteLicensingRequest,
    getLicensingUsageLogs,
} from '@/lib/licensing-store.server';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }

    await syncLicensingFromKV(true);
    const scope = req.nextUrl.searchParams.get('scope');

    if (scope === 'editorial') {
        if (!user.isEditorial && !user.isAdmin) {
            return NextResponse.json({ error: 'Ingen tilgang.' }, { status: 403 });
        }
        return NextResponse.json({
            requests: getLicensingRequestsByRequester(user.id),
            usageLogs: getLicensingUsageLogs({ requesterId: user.id }),
        });
    }

    const requests = getLicensingRequestsForAuthor(user.id);
    const usageLogs = getLicensingUsageLogs({ authorId: user.id });
    const pendingCount = requests.filter(r => r.status === 'pending').length;

    return NextResponse.json({
        requests,
        usageLogs,
        pendingCount,
    });
}

export async function POST(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }
    if (!user.isEditorial && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun redaksjonskontoer kan sende lisensforespørsler.' }, { status: 403 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const postId = typeof body?.postId === 'string' ? body.postId.trim() : '';
    const publicationName = typeof body?.publicationName === 'string' ? body.publicationName.trim().slice(0, 100) : '';
    const intendedUse = typeof body?.intendedUse === 'string' ? body.intendedUse.trim().slice(0, 120) : '';
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 600) : '';
    const contactInfo = typeof body?.contactInfo === 'string' ? body.contactInfo.trim().slice(0, 120) : '';

    if (!postId) return NextResponse.json({ error: 'Artikkel mangler.' }, { status: 400 });
    if (publicationName.length < 2) {
        return NextResponse.json({ error: 'Skriv inn navn på redaksjon eller publikasjon.' }, { status: 400 });
    }
    if (intendedUse.length < 2) {
        return NextResponse.json({ error: 'Beskriv kort hvordan teksten skal brukes.' }, { status: 400 });
    }
    if (message.length < 5) {
        return NextResponse.json({ error: 'Skriv en kort melding til skribenten (min. 5 tegn).' }, { status: 400 });
    }

    await Promise.all([syncPostsFromKV(), syncLicensingFromKV(true)]);

    const realPost = getPostById(postId);
    const mockPost = !realPost ? MOCK_POSTS.find(p => p.id === postId) : undefined;
    const target: any = realPost || mockPost;

    if (!target) {
        return NextResponse.json({ error: 'Fant ikke artikkelen.' }, { status: 404 });
    }
    if (realPost && realPost.status !== 'published') {
        return NextResponse.json({ error: 'Kun publiserte artikler kan lisensieres.' }, { status: 400 });
    }
    if (target.allowLicensing) {
        return NextResponse.json({ error: 'Artikkelen har allerede åpen medielisensiering.' }, { status: 400 });
    }
    if (getApprovedPostIdsForRequester(user.id).has(target.id)) {
        return NextResponse.json({ error: 'Forespørselen din er allerede godkjent.' }, { status: 409 });
    }
    if (hasPendingRequest(user.id, target.id)) {
        return NextResponse.json({ error: 'Du har allerede en ventende forespørsel på denne artikkelen.' }, { status: 409 });
    }

    const authorId = target.authorId || `mock-${target.authorName || 'anonym'}`;
    const authorName = target.profiles?.username || target.authorName || 'Anonym';

    const request = createLicensingRequest({
        postId: target.id,
        postSlug: target.slug,
        postTitle: target.title,
        authorId,
        authorName,
        requesterId: user.id,
        requesterName: user.name,
        requesterEmail: user.email,
        publicationName,
        intendedUse,
        message,
        contactInfo: contactInfo || user.email,
    });

    let notifiedAuthor = false;
    if (realPost && authorId && !authorId.startsWith('mock-') && authorId !== user.id) {
        await syncNotificationsFromKV(true);
        createNotification({
            userId: authorId,
            type: 'licensing_request',
            title: 'Forespørsel om medielisensiering',
            message: `${publicationName} ønsker å publisere «${target.title}». Åpne profilen for å godkjenne eller avslå.`,
            href: '/profil?tab=licensing',
            actorName: publicationName,
            dedupeKey: `licensing-req:${request.id}`,
        });
        await flushNotificationsToKV();
        notifiedAuthor = true;
    }

    await flushLicensingToKV();

    return NextResponse.json({ request, notifiedAuthor }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const action = body?.action;
    const authorReply = typeof body?.authorReply === 'string' ? body.authorReply.trim().slice(0, 400) : '';

    if (!id || !['approve', 'approve_and_open', 'reject'].includes(action)) {
        return NextResponse.json({ error: 'Ugyldig handling.' }, { status: 400 });
    }

    await Promise.all([syncLicensingFromKV(true), syncPostsFromKV(true)]);

    const existing = getLicensingRequestById(id);
    if (!existing) {
        return NextResponse.json({ error: 'Fant ikke forespørselen.' }, { status: 404 });
    }
    if (existing.authorId !== user.id && !user.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }

    const status: 'approved' | 'rejected' = action === 'reject' ? 'rejected' : 'approved';
    const openedPublicly = action === 'approve_and_open';

    const updated = respondToLicensingRequest(id, {
        status,
        authorReply,
        openedPublicly,
    });
    if (!updated) {
        return NextResponse.json({ error: 'Kunne ikke oppdatere forespørselen.' }, { status: 500 });
    }

    if (openedPublicly && !existing.postId.startsWith('mock-')) {
        const realPost = getPostById(existing.postId);
        if (realPost) {
            updatePost(realPost.id, { allowLicensing: true });
            await flushStoreToKV();
            revalidatePath('/');
            revalidatePath(`/posts/${realPost.slug}`);
            revalidatePath('/profil');
        }
    }

    await syncNotificationsFromKV(true);
    if (status === 'approved') {
        createNotification({
            userId: existing.requesterId,
            type: 'licensing_approved',
            title: 'Lisensforespørsel godkjent!',
            message: `${user.name} godkjente forespørselen din for «${existing.postTitle}». Artikkelen er klar i Redaksjonsportalen.`,
            href: '/redaksjon?tab=requests',
            actorName: user.name,
            dedupeKey: `licensing-res:${existing.id}:approved`,
        });
    } else {
        createNotification({
            userId: existing.requesterId,
            type: 'licensing_rejected',
            title: 'Lisensforespørsel avslått',
            message: `${user.name} kunne dessverre ikke godkjenne forespørselen for «${existing.postTitle}»${authorReply ? `: ${authorReply}` : '.'}`,
            href: '/redaksjon?tab=requests',
            actorName: user.name,
            dedupeKey: `licensing-res:${existing.id}:rejected`,
        });
    }

    await Promise.all([flushLicensingToKV(), flushNotificationsToKV()]);

    return NextResponse.json({ request: updated });
}

export async function DELETE(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }

    let id = req.nextUrl.searchParams.get('id') || '';
    if (!id) {
        try {
            const body = await req.json();
            if (typeof body?.id === 'string') id = body.id.trim();
        } catch {
            // ignore
        }
    }
    if (!id) {
        return NextResponse.json({ error: 'id mangler.' }, { status: 400 });
    }

    await syncLicensingFromKV(true);
    const existing = getLicensingRequestById(id);
    if (!existing) {
        return NextResponse.json({ error: 'Fant ikke forespørselen.' }, { status: 404 });
    }
    if (existing.requesterId !== user.id && !user.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }
    if (existing.status !== 'pending' && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun ventende forespørsler kan trekkes tilbake.' }, { status: 400 });
    }

    deleteLicensingRequest(id);
    await flushLicensingToKV();

    return NextResponse.json({ ok: true });
}
