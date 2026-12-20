import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/local-auth.server';
import { getUserEngagement, syncEngagementFromKV } from '@/lib/engagement-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });
    }

    await syncEngagementFromKV();
    const data = getUserEngagement(user.id);
    return NextResponse.json(data);
}
