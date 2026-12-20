import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, getPublicUserProfile, syncUsersFromKV } from '@/lib/local-auth.server';
import {
    syncEngagementFromKV,
    isFollowing,
    toggleFollow,
    getFollowerCount,
    flushEngagementToKV,
} from '@/lib/engagement-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const authorId = req.nextUrl.searchParams.get('authorId')?.trim() || '';
    if (!authorId) {
        return NextResponse.json({ following: false, followerCount: 0 });
    }
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    await syncEngagementFromKV();
    return NextResponse.json({
        following: user ? isFollowing(user.id, authorId) : false,
        followerCount: getFollowerCount(authorId),
    });
}

export async function POST(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Logg inn for å følge skribenter.' }, { status: 401 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const authorId = typeof body?.authorId === 'string' ? body.authorId.trim() : '';
    if (!authorId) {
        return NextResponse.json({ error: 'authorId er påkrevd.' }, { status: 400 });
    }
    if (authorId === user.id) {
        return NextResponse.json({ error: 'Du kan ikke følge deg selv.' }, { status: 400 });
    }

    await Promise.all([syncUsersFromKV(), syncEngagementFromKV(true)]);
    const profile = getPublicUserProfile(authorId);

    if (!profile) {
        if (isFollowing(user.id, authorId)) {
            const result = toggleFollow(user.id, { authorId, authorName: '' });
            await flushEngagementToKV();
            return NextResponse.json(result);
        }
        return NextResponse.json({ error: 'Fant ikke skribenten.' }, { status: 404 });
    }

    const result = toggleFollow(user.id, {
        authorId: profile.id,
        authorName: profile.name,
        ...(profile.avatarUrl ? { authorAvatar: profile.avatarUrl } : {}),
    });

    await flushEngagementToKV();
    return NextResponse.json(result);
}
