/**
 * SERVER-ONLY store for in-app notifications.
 * Persisted in data/notifications.json and synced with remote KV.
 */

import fs from 'fs';
import path from 'path';
import { getDataDir } from './data-dir.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from './remote-kv.server';

function getNotificationsFile() {
    return path.join(getDataDir(), 'notifications.json');
}

export type NotificationType =
    | 'post_published'
    | 'post_rejected'
    | 'post_unlisted'
    | 'comment'
    | 'comment_reply'
    | 'rebuttal'
    | 'reaction'
    | 'licensing_request'
    | 'licensing_approved'
    | 'licensing_rejected'
    | 'licensing_used'
    | 'role_granted'
    | 'followed_post';

export interface AppNotification {
    id: string;
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    href: string;
    actorName?: string;
    dedupeKey?: string;
    read: boolean;
    createdAt: string;
}

const MAX_PER_USER = 50;
const KV_READ_TTL_MS = 5000;

let notifMtime = 0;
let notifCache: AppNotification[] | null = null;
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

function readNotifications(): AppNotification[] {
    ensureDir();
    const file = getNotificationsFile();
    if (!fs.existsSync(file)) return [];
    try {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
        return [];
    }
}

function getCachedNotifications(): AppNotification[] {
    const file = getNotificationsFile();
    const currentMtime = getFileMtime(file);
    if (notifCache === null || currentMtime !== notifMtime) {
        notifCache = readNotifications();
        notifMtime = currentMtime;
    }
    return notifCache;
}

function writeNotifications(data: AppNotification[]): void {
    ensureDir();
    const file = getNotificationsFile();
    try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
        notifMtime = getFileMtime(file);
    } catch (err) {
        console.warn(`[notifications-store] Could not write to ${file}:`, err);
    }
    notifCache = data;
    lastSyncAt = Date.now();
    if (isRemoteKVConfigured()) {
        pendingWrites.push(
            remoteKVSet('notifications', data).catch(err =>
                console.warn('[notifications-store] Failed to save notifications to KV:', err)
            )
        );
    }
}

export async function flushNotificationsToKV(): Promise<void> {
    if (pendingWrites.length === 0) return;
    const batch = pendingWrites.splice(0, pendingWrites.length);
    await Promise.allSettled(batch);
}

export async function syncNotificationsFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt < KV_READ_TTL_MS) return;
    if (syncInFlight) return syncInFlight;

    const run = (async () => {
        try {
            const kvData = await remoteKVGet<AppNotification[]>('notifications');
            if (kvData !== null && Array.isArray(kvData)) {
                ensureDir();
                const file = getNotificationsFile();
                try {
                    fs.writeFileSync(file, JSON.stringify(kvData, null, 2), 'utf-8');
                    notifMtime = getFileMtime(file);
                } catch {
                    // ignore local fs write errors
                }
                notifCache = kvData;
                lastSyncAt = Date.now();
            } else if (kvData === null) {
                const local = getCachedNotifications();
                if (local.length > 0) {
                    await remoteKVSet('notifications', local);
                }
                lastSyncAt = Date.now();
            }
        } catch (err) {
            console.warn('[notifications-store] Failed to sync notifications from KV:', err);
        } finally {
            syncInFlight = null;
        }
    })();

    syncInFlight = run;
    return run;
}

export function getNotificationsForUser(userId: string, limit = 30): AppNotification[] {
    return getCachedNotifications()
        .filter(n => n.userId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, limit);
}

export function getUnreadNotificationCount(userId: string): number {
    let count = 0;
    const all = getCachedNotifications();
    for (let i = 0; i < all.length; i++) {
        if (all[i].userId === userId && !all[i].read) count++;
    }
    return count;
}

export function createNotification(input: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    href: string;
    actorName?: string;
    dedupeKey?: string;
}): AppNotification | null {
    if (!input.userId || input.userId.startsWith('mock-')) return null;

    const all = getCachedNotifications();
    if (input.dedupeKey) {
        const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
        const dup = all.some(
            n =>
                n.userId === input.userId &&
                n.dedupeKey === input.dedupeKey &&
                (!n.read || new Date(n.createdAt).getTime() > dayAgo)
        );
        if (dup) return null;
    }

    const notification: AppNotification = {
        id: crypto.randomUUID(),
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        href: input.href,
        actorName: input.actorName,
        dedupeKey: input.dedupeKey,
        read: false,
        createdAt: new Date().toISOString(),
    };

    const next = [notification, ...all];
    // Cap per user to MAX_PER_USER newest notifications
    const perUserCounts = new Map<string, number>();
    const capped = next.filter(n => {
        const c = (perUserCounts.get(n.userId) || 0) + 1;
        perUserCounts.set(n.userId, c);
        return c <= MAX_PER_USER;
    });

    writeNotifications(capped);
    return notification;
}

export function markNotificationRead(userId: string, id: string): boolean {
    const all = getCachedNotifications();
    const idx = all.findIndex(n => n.id === id && n.userId === userId);
    if (idx === -1) return false;
    if (all[idx].read) return true;
    all[idx] = { ...all[idx], read: true };
    writeNotifications(all);
    return true;
}

export function markAllNotificationsRead(userId: string): number {
    const all = getCachedNotifications();
    let changed = 0;
    const next = all.map(n => {
        if (n.userId === userId && !n.read) {
            changed++;
            return { ...n, read: true };
        }
        return n;
    });
    if (changed > 0) writeNotifications(next);
    return changed;
}
