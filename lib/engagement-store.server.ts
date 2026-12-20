/**
 * SERVER-ONLY store for user engagement:
 * - Bookmarks ("Lagre til senere")
 * - Followed writers ("Følg skribent")
 * - Reading history for reading stats, achievements, and yearly recap
 * Persisted in data/engagement.json and synced with remote KV.
 */

import fs from 'fs';
import path from 'path';
import { getDataDir } from './data-dir.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from './remote-kv.server';

function getEngagementFile() {
    return path.join(getDataDir(), 'engagement.json');
}

export interface BookmarkEntry {
    postId: string;
    slug: string;
    title: string;
    subtitle?: string;
    category: string;
    authorId: string;
    authorName: string;
    image_url?: string;
    readTimeMinutes: number;
    savedAt: string;
}

export interface FollowEntry {
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    followedAt: string;
}

export interface ReadLogEntry {
    postId: string;
    slug: string;
    title: string;
    category: string;
    authorId: string;
    authorName: string;
    wordCount: number;
    readingMinutes: number;
    readAt: string;
}

export interface UserEngagement {
    bookmarks: BookmarkEntry[];
    following: FollowEntry[];
    readHistory: ReadLogEntry[];
}

interface EngagementStoreData {
    users: Record<string, UserEngagement>;
}

const MAX_READ_HISTORY_PER_USER = 500;
const KV_READ_TTL_MS = 5000;

let engagementMtime = 0;
let engagementCache: EngagementStoreData | null = null;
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

function normalizeUserEngagement(raw: any): UserEngagement {
    return {
        bookmarks: Array.isArray(raw?.bookmarks) ? raw.bookmarks : [],
        following: Array.isArray(raw?.following) ? raw.following : [],
        readHistory: Array.isArray(raw?.readHistory) ? raw.readHistory : [],
    };
}

function normalizeStore(raw: any): EngagementStoreData {
    const users: Record<string, UserEngagement> = {};
    if (raw && typeof raw.users === 'object' && raw.users !== null) {
        for (const [k, v] of Object.entries(raw.users)) {
            users[k] = normalizeUserEngagement(v);
        }
    }
    return { users };
}

function readEngagement(): EngagementStoreData {
    ensureDir();
    const file = getEngagementFile();
    if (!fs.existsSync(file)) return { users: {} };
    try {
        return normalizeStore(JSON.parse(fs.readFileSync(file, 'utf-8')));
    } catch {
        return { users: {} };
    }
}

function getCachedEngagement(): EngagementStoreData {
    const file = getEngagementFile();
    const currentMtime = getFileMtime(file);
    if (engagementCache === null || currentMtime !== engagementMtime) {
        engagementCache = readEngagement();
        engagementMtime = currentMtime;
    }
    return engagementCache;
}

function writeEngagement(data: EngagementStoreData): void {
    ensureDir();
    const file = getEngagementFile();
    try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
        engagementMtime = getFileMtime(file);
    } catch (err) {
        console.warn(`[engagement-store] Could not write to ${file}:`, err);
    }
    engagementCache = data;
    lastSyncAt = Date.now();
    if (isRemoteKVConfigured()) {
        pendingWrites.push(
            remoteKVSet('engagement_data', data).catch(err =>
                console.warn('[engagement-store] Failed to save engagement data to KV:', err)
            )
        );
    }
}

function osloDayKey(isoOrDate: string | Date): string {
    try {
        const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(d);
    } catch {
        return new Date().toISOString().slice(0, 10);
    }
}

export async function flushEngagementToKV(): Promise<void> {
    if (pendingWrites.length === 0) return;
    const batch = pendingWrites.splice(0, pendingWrites.length);
    await Promise.allSettled(batch);
}

export async function syncEngagementFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt < KV_READ_TTL_MS) return;
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
        try {
            const kvData = await remoteKVGet<EngagementStoreData>('engagement_data');
            if (kvData !== null) {
                const normalized = normalizeStore(kvData);
                ensureDir();
                const file = getEngagementFile();
                try {
                    fs.writeFileSync(file, JSON.stringify(normalized, null, 2), 'utf-8');
                    engagementMtime = getFileMtime(file);
                } catch {
                    // ignore local fs write errors
                }
                engagementCache = normalized;
                lastSyncAt = Date.now();
            } else {
                const local = getCachedEngagement();
                if (Object.keys(local.users).length > 0) {
                    await remoteKVSet('engagement_data', local);
                }
                lastSyncAt = Date.now();
            }
        } catch (err) {
            console.warn('[engagement-store] Failed to sync engagement data from KV:', err);
        } finally {
            syncInFlight = null;
        }
    })();

    return syncInFlight;
}

export function getUserEngagement(userId: string): UserEngagement {
    const store = getCachedEngagement();
    const u = store.users[userId];
    if (!u) return { bookmarks: [], following: [], readHistory: [] };
    return {
        bookmarks: [...u.bookmarks].sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()),
        following: [...u.following].sort((a, b) => new Date(b.followedAt).getTime() - new Date(a.followedAt).getTime()),
        readHistory: [...u.readHistory].sort((a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime()),
    };
}

export function isBookmarked(userId: string, postIdOrSlug: string): boolean {
    if (!userId || !postIdOrSlug) return false;
    const u = getCachedEngagement().users[userId];
    if (!u) return false;
    return u.bookmarks.some(b => b.postId === postIdOrSlug || b.slug === postIdOrSlug);
}

export function toggleBookmark(
    userId: string,
    entry: Omit<BookmarkEntry, 'savedAt'>
): boolean {
    const store = getCachedEngagement();
    const current = normalizeUserEngagement(store.users[userId]);
    const existingIdx = current.bookmarks.findIndex(
        b => b.postId === entry.postId || b.slug === entry.slug
    );

    let bookmarked: boolean;
    if (existingIdx !== -1) {
        current.bookmarks.splice(existingIdx, 1);
        bookmarked = false;
    } else {
        current.bookmarks.unshift({
            ...entry,
            savedAt: new Date().toISOString(),
        });
        bookmarked = true;
    }

    store.users[userId] = current;
    writeEngagement(store);
    return bookmarked;
}

export function isFollowing(userId: string, authorId: string): boolean {
    if (!userId || !authorId) return false;
    const u = getCachedEngagement().users[userId];
    if (!u) return false;
    return u.following.some(f => f.authorId === authorId);
}

export function toggleFollow(
    userId: string,
    entry: Omit<FollowEntry, 'followedAt'>
): { following: boolean; followerCount: number } {
    const store = getCachedEngagement();
    const current = normalizeUserEngagement(store.users[userId]);
    const existingIdx = current.following.findIndex(f => f.authorId === entry.authorId);

    let following: boolean;
    if (existingIdx !== -1) {
        current.following.splice(existingIdx, 1);
        following = false;
    } else {
        current.following.unshift({
            ...entry,
            followedAt: new Date().toISOString(),
        });
        following = true;
    }

    store.users[userId] = current;
    writeEngagement(store);
    return {
        following,
        followerCount: getFollowerCount(entry.authorId),
    };
}

export function getFollowerCount(authorId: string): number {
    if (!authorId) return 0;
    const store = getCachedEngagement();
    let count = 0;
    for (const u of Object.values(store.users)) {
        if (u.following.some(f => f.authorId === authorId)) count += 1;
    }
    return count;
}

export function getFollowerIds(authorId: string): string[] {
    if (!authorId) return [];
    const store = getCachedEngagement();
    const ids: string[] = [];
    for (const [userId, u] of Object.entries(store.users)) {
        if (userId !== authorId && u.following.some(f => f.authorId === authorId)) {
            ids.push(userId);
        }
    }
    return ids;
}

export function recordArticleRead(
    userId: string,
    entry: Omit<ReadLogEntry, 'readAt'>
): void {
    if (!userId || !entry.postId) return;
    const store = getCachedEngagement();
    const current = normalizeUserEngagement(store.users[userId]);
    const nowIso = new Date().toISOString();
    const todayKey = osloDayKey(nowIso);

    const existingIdx = current.readHistory.findIndex(
        r => (r.postId === entry.postId || r.slug === entry.slug) && osloDayKey(r.readAt) === todayKey
    );

    if (existingIdx !== -1) {
        current.readHistory[existingIdx] = {
            ...current.readHistory[existingIdx],
            ...entry,
            readAt: nowIso,
        };
    } else {
        current.readHistory.unshift({
            ...entry,
            readAt: nowIso,
        });
    }

    current.readHistory.sort((a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime());
    if (current.readHistory.length > MAX_READ_HISTORY_PER_USER) {
        current.readHistory = current.readHistory.slice(0, MAX_READ_HISTORY_PER_USER);
    }

    store.users[userId] = current;
    writeEngagement(store);
}
