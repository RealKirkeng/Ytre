import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/local-auth.server';
import {
    syncContactMessagesFromKV,
    flushContactMessagesToKV,
    getAllContactMessages,
    createContactMessage,
    updateContactMessageStatus,
    deleteContactMessage,
    type ContactMessageStatus,
} from '@/lib/contact-store.server';
import { checkRateLimit } from '@/lib/rate-limit.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STATUSES: ContactMessageStatus[] = ['unread', 'read', 'replied'];

// POST — public contact form submission
export async function POST(req: NextRequest) {
    try {
        const rl = checkRateLimit(req, 'contact', 8, 15 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: 'For mange forespørsler. Vent litt og prøv igjen.' },
                { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
            );
        }
        await syncContactMessagesFromKV();
        const body = await req.json();
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const email = typeof body?.email === 'string' ? body.email.trim() : '';
        const message = typeof body?.message === 'string' ? body.message.trim() : '';

        if (!name || name.length < 2) {
            return NextResponse.json({ error: 'Legg til ditt navn (min. 2 tegn).' }, { status: 400 });
        }
        if (!email || !email.includes('@')) {
            return NextResponse.json({ error: 'Ugyldig e-postadresse.' }, { status: 400 });
        }
        if (!message || message.length < 10) {
            return NextResponse.json({ error: 'Meldingen er for kort (min. 10 tegn).' }, { status: 400 });
        }
        if (message.length > 1000) {
            return NextResponse.json({ error: 'Meldingen kan maks være 1000 tegn.' }, { status: 400 });
        }

        const item = createContactMessage({ name, email, message });
        await flushContactMessagesToKV();
        return NextResponse.json({ ok: true, id: item.id }, { status: 201 });
    } catch (err: any) {
        console.error('[POST /api/contact error]', err);
        return NextResponse.json({ error: 'Kunne ikke lagre meldingen. Prøv igjen.' }, { status: 500 });
    }
}

// GET — admin only
export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }
    await syncContactMessagesFromKV();
    return NextResponse.json(getAllContactMessages(), {
        headers: { 'Cache-Control': 'no-store' },
    });
}

// PATCH — admin only: update status
export async function PATCH(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }
    try {
        await syncContactMessagesFromKV();
        const { id, status } = await req.json();
        if (!id || !VALID_STATUSES.includes(status)) {
            return NextResponse.json({ error: 'Ugyldig forespørsel.' }, { status: 400 });
        }
        const updated = updateContactMessageStatus(id, status);
        if (!updated) {
            return NextResponse.json({ error: 'Melding ikke funnet.' }, { status: 404 });
        }
        await flushContactMessagesToKV();
        return NextResponse.json(updated);
    } catch {
        return NextResponse.json({ error: 'Kunne ikke oppdatere melding.' }, { status: 500 });
    }
}

// DELETE — admin only
export async function DELETE(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }
    try {
        await syncContactMessagesFromKV();
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
        const ok = deleteContactMessage(id);
        if (!ok) return NextResponse.json({ error: 'Melding ikke funnet.' }, { status: 404 });
        await flushContactMessagesToKV();
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ error: 'Kunne ikke slette melding.' }, { status: 500 });
    }
}
