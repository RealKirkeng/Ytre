/**
 * SERVER-ONLY store for media licensing requests and republication logs.
 * Persisted in data/licensing.json and synced with remote KV.
 */

import fs from 'fs';
import path from 'path';
import { getDataDir } from './data-dir.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from './remote-kv.server';

function getLicensingFile() {
    return path.join(getDataDir(), 'licensing.json');
}

export type LicensingRequestStatus = 'pending' | 'approved' | 'rejected';

export interface LicensingRequest {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    authorName: string;
    requesterId: string;
    requesterName: string;
    requesterEmail: string;
    publicationName: string;
    intendedUse: string;
    message: string;
    contactInfo?: string;
    status: LicensingRequestStatus;
    authorReply?: string;
    openedPublicly?: boolean;
    createdAt: string;
    updatedAt?: string;
}

export interface LicensingUsageLog {
    id: string;
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    requesterId: string;
    publicationName: string;
    publishedUrl?: string;
    note?: string;
    createdAt: string;
}

interface LicensingData {
    requests: LicensingRequest[];
    usageLogs: LicensingUsageLog[];
}

const EMPTY_DATA: LicensingData = { requests: [], usageLogs: [] };
const KV_READ_TTL_MS = 5000;

let licensingMtime = 0;
let licensingCache: LicensingData | null = null;
let lastSyncAt = 0;
let syncInFlight: Promise<void> | null = null;
const pendingWrites: Promise<any>[] = [];

function ensureDir() {
    const dir = getDataDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function getFileMtime(filePath: string): number {
    try {
        if (!fs.existsSync(filePath)) return 0;
        return fs.statSync(filePath).mtimeMs;
    } catch {
        return 0;
    }
}

function normalizeData(raw: any): LicensingData {
    return {
        requests: Array.isArray(raw?.requests) ? raw.requests : [],
        usageLogs: Array.isArray(raw?.usageLogs) ? raw.usageLogs : [],
    };
}

function readLicensing(): LicensingData {
    ensureDir();
    const file = getLicensingFile();
    if (!fs.existsSync(file)) return { requests: [], usageLogs: [] };
    try {
        return normalizeData(JSON.parse(fs.readFileSync(file, 'utf-8')));
    } catch {
        return { requests: [], usageLogs: [] };
    }
}

function getCachedLicensing(): LicensingData {
    const file = getLicensingFile();
    const currentMtime = getFileMtime(file);
    if (licensingCache === null || currentMtime !== licensingMtime) {
        licensingCache = readLicensing();
        licensingMtime = currentMtime;
    }
    return licensingCache;
}

function writeLicensing(data: LicensingData): void {
    ensureDir();
    const file = getLicensingFile();
    try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
        licensingMtime = getFileMtime(file);
    } catch (err) {
        console.warn(`[licensing-store] Could not write to ${file}:`, err);
    }
    licensingCache = data;
    lastSyncAt = Date.now();
    if (isRemoteKVConfigured()) {
        pendingWrites.push(
            remoteKVSet('licensing_data', data).catch(err =>
                console.warn('[licensing-store] Failed to save licensing data to KV:', err)
            )
        );
    }
}

export async function flushLicensingToKV(): Promise<void> {
    if (pendingWrites.length === 0) return;
    const batch = pendingWrites.splice(0, pendingWrites.length);
    await Promise.allSettled(batch);
}

export async function syncLicensingFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt < KV_READ_TTL_MS) return;
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
        try {
            const kvData = await remoteKVGet<LicensingData>('licensing_data');
            if (kvData !== null) {
                const normalized = normalizeData(kvData);
                ensureDir();
                const file = getLicensingFile();
                try {
                    fs.writeFileSync(file, JSON.stringify(normalized, null, 2), 'utf-8');
                    licensingMtime = getFileMtime(file);
                } catch {
                    // ignore local fs write errors
                }
                licensingCache = normalized;
                lastSyncAt = Date.now();
            } else {
                const local = getCachedLicensing();
                if (local.requests.length > 0 || local.usageLogs.length > 0) {
                    await remoteKVSet('licensing_data', local);
                }
                lastSyncAt = Date.now();
            }
        } catch (err) {
            console.warn('[licensing-store] Failed to sync licensing data from KV:', err);
        } finally {
            syncInFlight = null;
        }
    })();

    return syncInFlight;
}

export function getAllLicensingRequests(): LicensingRequest[] {
    return [...getCachedLicensing().requests].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function getLicensingRequestById(id: string): LicensingRequest | null {
    return getCachedLicensing().requests.find(r => r.id === id) || null;
}

export function getLicensingRequestsForAuthor(authorId: string): LicensingRequest[] {
    return getAllLicensingRequests().filter(r => r.authorId === authorId);
}

export function getLicensingRequestsByRequester(requesterId: string): LicensingRequest[] {
    return getAllLicensingRequests().filter(r => r.requesterId === requesterId);
}

export function getApprovedPostIdsForRequester(requesterId: string): Set<string> {
    const ids = new Set<string>();
    for (const r of getCachedLicensing().requests) {
        if (r.requesterId === requesterId && r.status === 'approved') {
            ids.add(r.postId);
        }
    }
    return ids;
}

export function hasPendingRequest(requesterId: string, postId: string): boolean {
    return getCachedLicensing().requests.some(
        r => r.requesterId === requesterId && r.postId === postId && r.status === 'pending'
    );
}

export function createLicensingRequest(input: {
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    authorName: string;
    requesterId: string;
    requesterName: string;
    requesterEmail: string;
    publicationName: string;
    intendedUse: string;
    message: string;
    contactInfo?: string;
}): LicensingRequest {
    const data = getCachedLicensing();
    const request: LicensingRequest = {
        id: crypto.randomUUID(),
        postId: input.postId,
        postSlug: input.postSlug,
        postTitle: input.postTitle,
        authorId: input.authorId,
        authorName: input.authorName,
        requesterId: input.requesterId,
        requesterName: input.requesterName,
        requesterEmail: input.requesterEmail,
        publicationName: input.publicationName.trim(),
        intendedUse: input.intendedUse.trim(),
        message: input.message.trim(),
        ...(input.contactInfo?.trim() ? { contactInfo: input.contactInfo.trim() } : {}),
        status: 'pending',
        createdAt: new Date().toISOString(),
    };
    const next: LicensingData = {
        requests: [request, ...data.requests],
        usageLogs: data.usageLogs,
    };
    writeLicensing(next);
    return request;
}

export function respondToLicensingRequest(
    id: string,
    input: {
        status: 'approved' | 'rejected';
        authorReply?: string;
        openedPublicly?: boolean;
    }
): LicensingRequest | null {
    const data = getCachedLicensing();
    const idx = data.requests.findIndex(r => r.id === id);
    if (idx === -1) return null;

    const updated: LicensingRequest = {
        ...data.requests[idx],
        status: input.status,
        ...(input.authorReply?.trim() ? { authorReply: input.authorReply.trim().slice(0, 400) } : {}),
        ...(input.openedPublicly ? { openedPublicly: true } : {}),
        updatedAt: new Date().toISOString(),
    };

    const requests = [...data.requests];
    requests[idx] = updated;
    writeLicensing({ requests, usageLogs: data.usageLogs });
    return updated;
}

export function deleteLicensingRequest(id: string): boolean {
    const data = getCachedLicensing();
    const nextRequests = data.requests.filter(r => r.id !== id);
    if (nextRequests.length === data.requests.length) return false;
    writeLicensing({ requests: nextRequests, usageLogs: data.usageLogs });
    return true;
}

export function recordLicensingUsage(input: {
    postId: string;
    postSlug: string;
    postTitle: string;
    authorId: string;
    requesterId: string;
    publicationName: string;
    publishedUrl?: string;
    note?: string;
}): LicensingUsageLog {
    const data = getCachedLicensing();
    const log: LicensingUsageLog = {
        id: crypto.randomUUID(),
        postId: input.postId,
        postSlug: input.postSlug,
        postTitle: input.postTitle,
        authorId: input.authorId,
        requesterId: input.requesterId,
        publicationName: input.publicationName.trim(),
        ...(input.publishedUrl?.trim() ? { publishedUrl: input.publishedUrl.trim() } : {}),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        createdAt: new Date().toISOString(),
    };
    writeLicensing({
        requests: data.requests,
        usageLogs: [log, ...data.usageLogs],
    });
    return log;
}

export function getLicensingUsageLogs(filter?: {
    authorId?: string;
    requesterId?: string;
}): LicensingUsageLog[] {
    let logs = [...getCachedLicensing().usageLogs].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (filter?.authorId) {
        logs = logs.filter(l => l.authorId === filter.authorId);
    }
    if (filter?.requesterId) {
        logs = logs.filter(l => l.requesterId === filter.requesterId);
    }
    return logs;
}
