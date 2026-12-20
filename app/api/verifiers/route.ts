import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDataDir } from '@/lib/data-dir.server';
import {
    verifyToken,
    syncUsersFromKV,
    getUserByEmail,
    adminUpdateUserRoles,
} from '@/lib/local-auth.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from '@/lib/remote-kv.server';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { checkRateLimit } from '@/lib/rate-limit.server';

const KV_KEY = 'verifier_applications';

function getApplicationsFile() {
    return path.join(getDataDir(), 'verifier_applications.json');
}

function readLocalApplications(): any[] {
    try {
        const file = getApplicationsFile();
        if (!fs.existsSync(file)) return [];
        const content = fs.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(content);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeLocalApplications(apps: any[]) {
    try {
        const file = getApplicationsFile();
        fs.writeFileSync(file, JSON.stringify(apps, null, 2), 'utf-8');
    } catch (err) {
        console.error('Failed to save verifier application:', err);
    }
}

async function getApplications(): Promise<any[]> {
    if (isRemoteKVConfigured()) {
        const remote = await remoteKVGet<any[]>(KV_KEY);
        if (Array.isArray(remote)) {
            writeLocalApplications(remote);
            return remote;
        }
    }
    return readLocalApplications();
}

async function saveApplications(apps: any[]): Promise<boolean> {
    writeLocalApplications(apps);
    if (isRemoteKVConfigured()) {
        return await remoteKVSet(KV_KEY, apps);
    }
    return true;
}

export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Kun administratorer har tilgang.' }, { status: 403 });
    }
    const list = await getApplications();
    const sorted = [...list].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    return NextResponse.json(sorted);
}

export async function POST(req: NextRequest) {
    try {
        const rl = checkRateLimit(req, 'verifiers', 5, 30 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: 'For mange forespørsler. Vent litt og prøv igjen.' },
                { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
            );
        }

        const body = await req.json();
        const { name, email, age, motivation } = body;

        if (!name || typeof name !== 'string' || name.trim().length < 2) {
            return NextResponse.json({ error: 'Vennligst fyll inn fullt navn.' }, { status: 400 });
        }
        if (!email || !email.includes('@')) {
            return NextResponse.json({ error: 'Vennligst oppgi en gyldig e-postadresse.' }, { status: 400 });
        }
        if (!motivation || motivation.trim().length < 10) {
            return NextResponse.json({ error: 'Skriv gjerne litt mer om hvorfor du vil bli debattvert/verifiserer.' }, { status: 400 });
        }

        const newApp = {
            id: 'app_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
            name: name.trim(),
            email: email.trim().toLowerCase(),
            age: age ? String(age).trim() : 'Ikke oppgitt',
            motivation: motivation.trim(),
            createdAt: new Date().toISOString(),
            status: 'pending',
        };

        const list = await getApplications();
        list.push(newApp);
        const ok = await saveApplications(list);
        if (!ok) {
            return NextResponse.json({ error: 'Kunne ikke lagre søknaden i databasen. Prøv igjen.' }, { status: 503 });
        }

        return NextResponse.json({ success: true, application: newApp });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || 'Kunne ikke sende søknaden' }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const admin = token ? await verifyToken(token) : null;
    if (!admin?.isAdmin) {
        return NextResponse.json({ error: 'Kun administratorer har tilgang.' }, { status: 403 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const status = body?.status;
    if (!id || (status !== 'approved' && status !== 'rejected')) {
        return NextResponse.json({ error: 'Ugyldig søknadsstatus.' }, { status: 400 });
    }

    const list = await getApplications();
    const idx = list.findIndex(a => a.id === id);
    if (idx === -1) {
        return NextResponse.json({ error: 'Fant ikke søknaden.' }, { status: 404 });
    }

    const app = {
        ...list[idx],
        status,
        reviewedAt: new Date().toISOString(),
    };
    list[idx] = app;
    const ok = await saveApplications(list);
    if (!ok) {
        return NextResponse.json({ error: 'Kunne ikke lagre endringen.' }, { status: 503 });
    }

    let upgradedUser = false;
    if (status === 'approved' && app.email) {
        await syncUsersFromKV(true);
        const existingUser = getUserByEmail(app.email);
        if (existingUser) {
            await adminUpdateUserRoles(existingUser.id, { isVerifier: true });
            await syncNotificationsFromKV(true);
            createNotification({
                userId: existingUser.id,
                type: 'role_granted',
                title: 'Søknaden din som debattvert er godkjent!',
                message: 'Du har nå tilgang til debattvert-køen på Ytre.',
                href: '/verifisering',
                actorName: admin.name,
            });
            await flushNotificationsToKV();
            upgradedUser = true;
        }
    }

    return NextResponse.json({ application: app, upgradedUser });
}

export async function DELETE(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const admin = token ? await verifyToken(token) : null;
    if (!admin?.isAdmin) {
        return NextResponse.json({ error: 'Kun administratorer har tilgang.' }, { status: 403 });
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

    const list = await getApplications();
    const next = list.filter(a => a.id !== id);
    if (next.length === list.length) {
        return NextResponse.json({ error: 'Fant ikke søknaden.' }, { status: 404 });
    }

    const ok = await saveApplications(next);
    if (!ok) {
        return NextResponse.json({ error: 'Kunne ikke slette søknaden.' }, { status: 503 });
    }

    return NextResponse.json({ ok: true });
}
