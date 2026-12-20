/**
 * SERVER-ONLY store for incoming contact form messages.
 * Persisted in data/contact_messages.json and synced with remote KV.
 */

import fs from 'fs';
import path from 'path';
import { getDataDir } from './data-dir.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from './remote-kv.server';

function getMessagesFile() {
    return path.join(getDataDir(), 'contact_messages.json');
}

export type ContactMessageStatus = 'unread' | 'read' | 'replied';

export interface ContactMessage {
    id: string;
    name: string;
    email: string;
    message: string;
    status: ContactMessageStatus;
    createdAt: string;
    updatedAt?: string;
}

let messagesMtime = 0;
let messagesCache: ContactMessage[] | null = null;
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

function readMessages(): ContactMessage[] {
    ensureDir();
    const file = getMessagesFile();
    if (!fs.existsSync(file)) return [];
    try {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
        return [];
    }
}

function getCachedMessages(): ContactMessage[] {
    const file = getMessagesFile();
    const currentMtime = getFileMtime(file);
    if (messagesCache === null || currentMtime !== messagesMtime) {
        messagesCache = readMessages();
        messagesMtime = currentMtime;
    }
    return messagesCache;
}

function writeMessages(data: ContactMessage[]): void {
    ensureDir();
    const file = getMessagesFile();
    try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
        messagesMtime = getFileMtime(file);
    } catch (err) {
        console.warn(`[contact-store] Could not write to ${file}:`, err);
    }
    messagesCache = data;
    if (isRemoteKVConfigured()) {
        pendingWrites.push(
            remoteKVSet('contact_messages', data).catch(err =>
                console.warn('[contact-store] Failed to save contact messages to KV:', err)
            )
        );
    }
}

export async function flushContactMessagesToKV(): Promise<void> {
    if (pendingWrites.length === 0) return;
    const batch = pendingWrites.splice(0, pendingWrites.length);
    await Promise.allSettled(batch);
}

export async function syncContactMessagesFromKV(): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    try {
        const kvData = await remoteKVGet<ContactMessage[]>('contact_messages');
        if (kvData !== null && Array.isArray(kvData)) {
            ensureDir();
            const file = getMessagesFile();
            try {
                fs.writeFileSync(file, JSON.stringify(kvData, null, 2), 'utf-8');
                messagesMtime = getFileMtime(file);
            } catch {
                // ignore local fs write errors
            }
            messagesCache = kvData;
        } else if (kvData === null) {
            const local = getCachedMessages();
            if (local.length > 0) {
                await remoteKVSet('contact_messages', local);
            }
        }
    } catch (err) {
        console.warn('[contact-store] Failed to sync contact messages from KV:', err);
    }
}

export function getAllContactMessages(): ContactMessage[] {
    return [...getCachedMessages()].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function createContactMessage(input: {
    name: string;
    email: string;
    message: string;
}): ContactMessage {
    const messages = getCachedMessages();
    const item: ContactMessage = {
        id: crypto.randomUUID(),
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        message: input.message.trim(),
        status: 'unread',
        createdAt: new Date().toISOString(),
    };
    messages.unshift(item);
    writeMessages(messages);
    return item;
}

export function updateContactMessageStatus(
    id: string,
    status: ContactMessageStatus
): ContactMessage | null {
    const messages = getCachedMessages();
    const idx = messages.findIndex(m => m.id === id);
    if (idx === -1) return null;
    messages[idx] = {
        ...messages[idx],
        status,
        updatedAt: new Date().toISOString(),
    };
    writeMessages(messages);
    return messages[idx];
}

export function deleteContactMessage(id: string): boolean {
    const messages = getCachedMessages();
    const next = messages.filter(m => m.id !== id);
    if (next.length === messages.length) return false;
    writeMessages(next);
    return true;
}
