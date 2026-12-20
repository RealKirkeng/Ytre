import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSettings, updateSettings, syncSettingsFromKV, flushStoreToKV } from '@/lib/local-store.server';
import { verifyToken } from '@/lib/local-auth.server';

export const dynamic = 'force-dynamic';

export async function GET() {
    await syncSettingsFromKV();
    const settings = getSettings();
    return NextResponse.json(settings);
}

export async function PATCH(req: NextRequest) {
    try {
        const token = req.cookies.get('auth-token')?.value;
        const user = token ? await verifyToken(token) : null;
        if (!user?.isAdmin) {
            return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
        }

        await syncSettingsFromKV(true);
        const body = await req.json();
        const settings = updateSettings(body);
        await flushStoreToKV();
        revalidatePath('/');
        revalidatePath('/category/[slug]', 'page');
        revalidatePath('/skribent/[id]', 'page');
        revalidatePath('/redaksjon');
        revalidatePath('/feed.xml');
        return NextResponse.json(settings);
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
