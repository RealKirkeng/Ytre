import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyToken, updateUser, signToken } from '@/lib/local-auth.server';
import { cookies } from 'next/headers';
import { processBase64Image } from '@/lib/image-upload.server';

export const runtime = 'nodejs';

export async function PATCH(request: NextRequest) {
    const token = request.cookies.get('auth-token')?.value;
    if (!token) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    const session = await verifyToken(token);
    if (!session) return NextResponse.json({ error: 'Ugyldig sesjon.' }, { status: 401 });

    try {
        const data = await request.json();
        const updatePayload: Record<string, any> = {};

        if (data.avatarUrl !== undefined) {
            updatePayload.avatarUrl = await processBase64Image(data.avatarUrl, 'avatar');
        }
        if (data.theme !== undefined) updatePayload.theme = data.theme;
        if (data.font !== undefined) updatePayload.font = data.font;

        if (data.bio !== undefined) {
            if (typeof data.bio !== 'string') return NextResponse.json({ error: 'Ugyldig bio.' }, { status: 400 });
            updatePayload.bio = data.bio.trim().slice(0, 300);
        }
        if (data.headline !== undefined) {
            if (typeof data.headline !== 'string') return NextResponse.json({ error: 'Ugyldig tittel.' }, { status: 400 });
            updatePayload.headline = data.headline.trim().slice(0, 80);
        }
        if (data.location !== undefined) {
            if (typeof data.location !== 'string') return NextResponse.json({ error: 'Ugyldig sted.' }, { status: 400 });
            updatePayload.location = data.location.trim().slice(0, 60);
        }
        if (data.organization !== undefined) {
            if (typeof data.organization !== 'string') return NextResponse.json({ error: 'Ugyldig organisasjon.' }, { status: 400 });
            updatePayload.organization = data.organization.trim().slice(0, 80);
        }
        if (data.website !== undefined) {
            if (typeof data.website !== 'string') return NextResponse.json({ error: 'Ugyldig nettside.' }, { status: 400 });
            const trimmed = data.website.trim().slice(0, 200);
            if (trimmed && !/^https?:\/\//i.test(trimmed)) {
                return NextResponse.json({ error: 'Nettsiden må starte med http:// eller https://.' }, { status: 400 });
            }
            updatePayload.website = trimmed;
        }

        // Update user in storage
        const updatedUser = await updateUser(session.id, updatePayload);
        const { passwordHash: _, ...safeUser } = updatedUser;

        // Generate new token with safe avatar/preferences
        const newToken = await signToken(updatedUser);

        // Set updated cookie
        const response = NextResponse.json({ success: true, user: safeUser });
        (await cookies()).set('auth-token', newToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7, // 1 week
            path: '/',
        });

        revalidatePath(`/skribent/${session.id}`);
        revalidatePath('/');
        return response;
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
