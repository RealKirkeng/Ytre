import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDataDir } from '@/lib/data-dir.server';
import { verifyToken } from '@/lib/local-auth.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from '@/lib/remote-kv.server';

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
    return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
    try {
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
            email: email.trim(),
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
