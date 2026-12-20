import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/local-auth.server';
import {
    syncLicensingFromKV,
    getAllLicensingRequests,
    getLicensingUsageLogs,
} from '@/lib/licensing-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.isAdmin) {
        return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
    }

    await syncLicensingFromKV(true);
    return NextResponse.json({
        requests: getAllLicensingRequests(),
        usageLogs: getLicensingUsageLogs(),
    });
}
