import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/local-auth.server';
import {
    syncNotificationsFromKV,
    flushNotificationsToKV,
    getNotificationsForUser,
    getUnreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
} from '@/lib/notifications-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    await syncNotificationsFromKV();
    const notifications = getNotificationsForUser(user.id, 30);
    const unreadCount = getUnreadNotificationCount(user.id);
    return NextResponse.json(
        { notifications, unreadCount },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}

export async function PATCH(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    try {
        await syncNotificationsFromKV(true);
        const body = await req.json();

        if (body?.markAllRead) {
            markAllNotificationsRead(user.id);
        } else if (typeof body?.id === 'string' && body.id) {
            markNotificationRead(user.id, body.id);
        } else {
            return NextResponse.json({ error: 'Ugyldig forespørsel.' }, { status: 400 });
        }

        await flushNotificationsToKV();
        return NextResponse.json({
            ok: true,
            unreadCount: getUnreadNotificationCount(user.id),
        });
    } catch {
        return NextResponse.json({ error: 'Kunne ikke oppdatere varsler.' }, { status: 500 });
    }
}
