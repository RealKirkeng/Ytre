import { NextRequest, NextResponse } from 'next/server';
import {
    verifyToken,
    getAllUsers,
    getUserById,
    syncUsersFromKV,
    adminUpdateUserRoles,
} from '@/lib/local-auth.server';
import { syncStoreFromKV, getAllPostsAdmin } from '@/lib/local-store.server';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;

    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }

    try {
        await Promise.all([syncUsersFromKV(true), syncStoreFromKV()]);
        const posts = getAllPostsAdmin();
        const countByAuthor = new Map<string, number>();
        for (const p of posts) {
            if (p.authorId) {
                countByAuthor.set(p.authorId, (countByAuthor.get(p.authorId) || 0) + 1);
            }
        }
        const users = getAllUsers()
            .map(u => ({
                ...u,
                postCount: countByAuthor.get(u.id) || 0,
            }))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        return NextResponse.json(users);
    } catch {
        return NextResponse.json({ error: 'Kunne ikke hente brukere.' }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const admin = token ? await verifyToken(token) : null;

    if (!admin?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    if (!userId) {
        return NextResponse.json({ error: 'userId mangler.' }, { status: 400 });
    }

    const roles: { isAdmin?: boolean; isEditorial?: boolean; isVerifier?: boolean } = {};
    if (typeof body.isAdmin === 'boolean') roles.isAdmin = body.isAdmin;
    if (typeof body.isEditorial === 'boolean') roles.isEditorial = body.isEditorial;
    if (typeof body.isVerifier === 'boolean') roles.isVerifier = body.isVerifier;

    if (userId === admin.id && roles.isAdmin === false) {
        return NextResponse.json({ error: 'Du kan ikke fjerne din egen admin-tilgang.' }, { status: 400 });
    }

    await syncUsersFromKV(true);
    const previous = getUserById(userId);
    if (!previous) {
        return NextResponse.json({ error: 'Fant ikke brukeren.' }, { status: 404 });
    }

    const updated = await adminUpdateUserRoles(userId, roles);
    if (!updated) {
        return NextResponse.json({ error: 'Kunne ikke oppdatere roller.' }, { status: 500 });
    }

    const grantedVerifier = Boolean(roles.isVerifier && !previous.isVerifier);
    const grantedEditorial = Boolean(roles.isEditorial && !previous.isEditorial);

    if (grantedVerifier || grantedEditorial) {
        await syncNotificationsFromKV(true);
        if (grantedVerifier) {
            createNotification({
                userId,
                type: 'role_granted',
                title: 'Du er nå debattvert!',
                message: 'Administrator har gitt deg debattvert-tilgang. Åpne verifiseringskøen for å komme i gang.',
                href: '/verifisering',
                actorName: admin.name,
            });
        }
        if (grantedEditorial) {
            createNotification({
                userId,
                type: 'role_granted',
                title: 'Du har fått redaksjonstilgang!',
                message: 'Administrator har gitt deg tilgang til Ytres Redaksjonsportal.',
                href: '/redaksjon',
                actorName: admin.name,
            });
        }
        await flushNotificationsToKV();
    }

    return NextResponse.json(updated);
}
