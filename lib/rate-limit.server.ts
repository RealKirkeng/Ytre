import type { NextRequest } from 'next/server';

interface Bucket {
    timestamps: number[];
}

const buckets = new Map<string, Bucket>();

function pruneStale(now: number, maxAgeMs: number) {
    if (buckets.size <= 500) return;
    for (const [key, bucket] of buckets.entries()) {
        const fresh = bucket.timestamps.filter(ts => now - ts < maxAgeMs);
        if (fresh.length === 0) buckets.delete(key);
        else bucket.timestamps = fresh;
    }
}

export function getClientIp(req: NextRequest): string {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
        const first = forwarded.split(',')[0]?.trim();
        if (first) return first;
    }
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
    return 'unknown';
}

export function checkRateLimit(
    req: NextRequest,
    scope: string,
    maxRequests: number,
    windowMs: number
): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    pruneStale(now, Math.max(windowMs, 30 * 60 * 1000));

    const ip = getClientIp(req);
    const key = `${scope}:${ip}`;
    const bucket = buckets.get(key) || { timestamps: [] };
    const fresh = bucket.timestamps.filter(ts => now - ts < windowMs);

    if (fresh.length >= maxRequests) {
        const oldest = fresh[0] || now;
        const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        bucket.timestamps = fresh;
        buckets.set(key, bucket);
        return { allowed: false, retryAfterSec };
    }

    fresh.push(now);
    bucket.timestamps = fresh;
    buckets.set(key, bucket);
    return { allowed: true, retryAfterSec: 0 };
}
