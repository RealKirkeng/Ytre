import { NextRequest, NextResponse } from 'next/server';
import { incrementViewCount, syncPostsFromKV, flushStoreToKV } from '@/lib/local-store.server';

export const runtime = 'nodejs';

// POST /api/posts/view  { id: "post-id" }
export async function POST(req: NextRequest) {
    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
        await syncPostsFromKV(true);
        incrementViewCount(id);
        await flushStoreToKV();
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ ok: false }, { status: 500 });
    }
}
