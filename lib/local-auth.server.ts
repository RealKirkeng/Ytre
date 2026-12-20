/**
 * SERVER-ONLY local auth module.
 * Stores users in data/users.json (no external database required).
 * Passwords are hashed with bcryptjs. Sessions use HS256 JWT in httpOnly cookies.
 */

import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getDataDir } from './data-dir.server';
import { isRemoteKVConfigured, remoteKVGet, remoteKVSet } from './remote-kv.server';
import { getMockAuthorProfile } from './mock-posts';

function getUsersFile() {
    return path.join(getDataDir(), 'users.json');
}

// JWT secret — override via JWT_SECRET env var in production
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    console.warn('[auth] WARNING: JWT_SECRET is not set in production. Set JWT_SECRET in your environment variables before launch.');
}
const JWT_SECRET = new TextEncoder().encode(
    process.env.JWT_SECRET ?? 'paragraf100-dev-secret-change-in-production'
);

// ── Types ─────────────────────────────────────────────────────────────────────
export interface LocalUser {
    id: string;
    email: string;
    name: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    avatarUrl?: string;
    bio?: string;
    headline?: string;
    location?: string;
    organization?: string;
    website?: string;
    theme?: string; // e.g., 'original', 'dark', 'blue', 'purple', 'rose'
    font?: 'default' | 'serif' | 'opensans' | 'hyperlegible' | 'comic';
    passwordHash: string;
    createdAt: string;
    isAdmin: boolean;
    isEditorial?: boolean;
    isVerifier?: boolean;
}

export interface PublicUserProfile {
    id: string;
    name: string;
    avatarUrl?: string;
    bio?: string;
    headline?: string;
    location?: string;
    organization?: string;
    website?: string;
    createdAt: string;
}

export interface SessionUser {
    id: string;
    email: string;
    name: string;
    avatarUrl?: string;
    theme?: string;
    font?: 'default' | 'serif' | 'opensans' | 'hyperlegible' | 'comic';
    isAdmin: boolean;
    isEditorial?: boolean;
    isVerifier?: boolean;
}

// ── File helpers ──────────────────────────────────────────────────────────────
function ensureDataDir() {
    const dir = getDataDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

let usersMtime = 0;
let usersCache: LocalUser[] | null = null;

function readUsers(): LocalUser[] {
    ensureDataDir();
    const file = getUsersFile();
    try {
        if (!fs.existsSync(file)) return usersCache || [];
        const currentMtime = fs.statSync(file).mtimeMs;
        if (usersCache !== null && currentMtime === usersMtime) return usersCache;
        usersCache = JSON.parse(fs.readFileSync(file, 'utf-8'));
        usersMtime = currentMtime;
        return usersCache || [];
    } catch {
        return usersCache || [];
    }
}

const KV_READ_TTL_MS = 5000;
let lastUsersSyncAt = 0;
let usersSyncInFlight: Promise<void> | null = null;

export async function syncUsersFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastUsersSyncAt < KV_READ_TTL_MS) return;
    if (usersSyncInFlight) return usersSyncInFlight;

    usersSyncInFlight = (async () => {
        try {
            const kvUsers = await remoteKVGet<LocalUser[]>('users');
            if (kvUsers && Array.isArray(kvUsers) && kvUsers.length > 0) {
                ensureDataDir();
                const file = getUsersFile();
                fs.writeFileSync(file, JSON.stringify(kvUsers, null, 2), 'utf-8');
                usersCache = kvUsers;
                usersMtime = fs.statSync(file).mtimeMs;
                lastUsersSyncAt = Date.now();
            } else if (kvUsers === null || (Array.isArray(kvUsers) && kvUsers.length === 0)) {
                const local = readUsers();
                if (local.length > 0) {
                    await remoteKVSet('users', local);
                }
                lastUsersSyncAt = Date.now();
            }
        } catch (err) {
            console.warn('[local-auth] Failed to sync users from KV:', err);
        } finally {
            usersSyncInFlight = null;
        }
    })();

    return usersSyncInFlight;
}

async function writeUsers(users: LocalUser[]): Promise<void> {
    ensureDataDir();
    const file = getUsersFile();
    usersCache = users;
    lastUsersSyncAt = Date.now();
    try {
        fs.writeFileSync(file, JSON.stringify(users, null, 2), 'utf-8');
        usersMtime = fs.statSync(file).mtimeMs;
    } catch (err) {
        console.warn(`[local-auth] Warning: Could not write users to ${file}:`, err);
    }
    if (isRemoteKVConfigured()) {
        await remoteKVSet('users', users).catch(err => console.warn('[local-auth] Error setting users in KV:', err));
    }
}

// ── Seed test accounts ────────────────────────────────────────────────────────
export async function seedTestUser(): Promise<void> {
    if (process.env.DISABLE_TEST_ACCOUNT === 'true') return;
    await syncUsersFromKV(true);
    const users = readUsers();
    let changed = false;

    if (!users.some(u => u.email === 'test@test.no')) {
        const passwordHash = await bcrypt.hash('test', 10);
        users.push({
            id: crypto.randomUUID(),
            email: 'test@test.no',
            name: 'Test Bruker',
            firstName: 'Test',
            lastName: 'Bruker',
            avatarUrl: `https://api.dicebear.com/8.x/initials/svg?seed=Test%20Bruker&backgroundColor=5B89A8`,
            passwordHash,
            createdAt: new Date().toISOString(),
            isAdmin: true,
            isEditorial: false,
        });
        changed = true;
        console.log('[auth] Seeded test@test.no (admin)');
    }

    if (!users.some(u => u.email === 'redaksjon@test.no')) {
        const editorialHash = await bcrypt.hash('redaksjon', 10);
        users.push({
            id: crypto.randomUUID(),
            email: 'redaksjon@test.no',
            name: 'Testredaksjonen',
            firstName: 'Testredaksjonen',
            lastName: 'Presse',
            headline: 'Ekstern redaksjon og mediepartner',
            organization: 'Testredaksjonen',
            bio: 'Testkonto for ekstern redaksjon med tilgang til Ytres medielisensieringsportal.',
            avatarUrl: 'https://api.dicebear.com/8.x/initials/svg?seed=TR&backgroundColor=123458',
            passwordHash: editorialHash,
            createdAt: new Date().toISOString(),
            isAdmin: false,
            isEditorial: true,
            isVerifier: false,
        });
        changed = true;
        console.log('[auth] Seeded redaksjon@test.no (editorial)');
    }

    if (!users.some(u => u.email === 'debattvert@test.no')) {
        const verifierHash = await bcrypt.hash('debattvert', 10);
        users.push({
            id: crypto.randomUUID(),
            email: 'debattvert@test.no',
            name: 'Debattvert Test',
            firstName: 'Debattvert',
            lastName: 'Test',
            headline: 'Frivillig debattvert på Ytre',
            bio: 'Testkonto for debattvert med tilgang til verifiseringskøen.',
            avatarUrl: 'https://api.dicebear.com/8.x/initials/svg?seed=DT&backgroundColor=4A6F88',
            passwordHash: verifierHash,
            createdAt: new Date().toISOString(),
            isAdmin: false,
            isEditorial: false,
            isVerifier: true,
        });
        changed = true;
        console.log('[auth] Seeded debattvert@test.no (verifier)');
    }

    if (changed) {
        await writeUsers(users);
    }
}

// ── User operations ───────────────────────────────────────────────────────────
export async function createUser(
    firstName: string, middleName: string | undefined, lastName: string, email: string, password: string
): Promise<LocalUser> {
    await seedTestUser();
    const users = readUsers();
    const normalized = email.trim().toLowerCase();
    if (users.some(u => u.email === normalized)) {
        throw new Error('E-postadressen er allerede i bruk.');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');
    const user: LocalUser = {
        id: crypto.randomUUID(),
        email: normalized,
        name: fullName,
        firstName: firstName.trim(),
        middleName: middleName?.trim() || undefined,
        lastName: lastName.trim(),
        avatarUrl: `https://api.dicebear.com/8.x/initials/svg?seed=${encodeURIComponent(fullName)}&backgroundColor=5B89A8`,
        passwordHash,
        createdAt: new Date().toISOString(),
        isAdmin: false,
        isEditorial: false,
        isVerifier: false,
    };
    users.push(user);
    await writeUsers(users);
    return user;
}

export async function updateUser(userId: string, data: Partial<LocalUser>): Promise<LocalUser> {
    await syncUsersFromKV(true);
    const users = readUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) throw new Error('Fant ikke bruker.');

    // Don't allow updating sensitive fields via this helper
    const {
        passwordHash: _,
        email: __,
        id: ___,
        isAdmin: ____,
        isEditorial: _____,
        isVerifier: ______,
        ...updateData
    } = data;

    users[idx] = { ...users[idx], ...updateData };
    await writeUsers(users);
    return users[idx];
}

export async function adminUpdateUserRoles(
    userId: string,
    roles: { isAdmin?: boolean; isEditorial?: boolean; isVerifier?: boolean }
): Promise<Omit<LocalUser, 'passwordHash'> | null> {
    await syncUsersFromKV(true);
    const users = readUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return null;

    const updated: LocalUser = {
        ...users[idx],
        ...(roles.isAdmin !== undefined ? { isAdmin: Boolean(roles.isAdmin) } : {}),
        ...(roles.isEditorial !== undefined ? { isEditorial: Boolean(roles.isEditorial) } : {}),
        ...(roles.isVerifier !== undefined ? { isVerifier: Boolean(roles.isVerifier) } : {}),
    };
    users[idx] = updated;
    await writeUsers(users);
    const { passwordHash: _, ...safe } = updated;
    return safe;
}

export async function authenticateUser(
    email: string, password: string
): Promise<LocalUser | null> {
    await seedTestUser(); // ensure test account always exists when enabled
    const users = readUsers();
    const user = users.find(u => u.email === email.trim().toLowerCase());
    if (!user) return null;
    const valid = await bcrypt.compare(password, user.passwordHash);
    return valid ? user : null;
}

export function getAllUsers(): Omit<LocalUser, 'passwordHash'>[] {
    return readUsers().map(({ passwordHash: _, ...u }) => u);
}

export function getUserById(id: string): LocalUser | null {
    return readUsers().find(u => u.id === id) || null;
}

export function getUserByEmail(email: string): LocalUser | null {
    const normalized = email.trim().toLowerCase();
    return readUsers().find(u => u.email.toLowerCase() === normalized) || null;
}

export function getPublicUserProfile(idOrName: string): PublicUserProfile | null {
    const users = readUsers();
    const real = users.find(u => u.id === idOrName);
    if (real) {
        return {
            id: real.id,
            name: real.name,
            avatarUrl: real.avatarUrl,
            bio: real.bio,
            headline: real.headline,
            location: real.location,
            organization: real.organization,
            website: real.website,
            createdAt: real.createdAt,
        };
    }

    const mock = getMockAuthorProfile(idOrName);
    if (mock) {
        return {
            id: mock.id,
            name: mock.name,
            avatarUrl: mock.avatarUrl,
            bio: mock.bio,
            headline: mock.headline,
            location: mock.location,
            organization: mock.organization,
            website: mock.website,
            createdAt: mock.createdAt,
        };
    }

    const byName = users.find(u => u.name.toLowerCase() === idOrName.toLowerCase());
    if (byName) {
        return {
            id: byName.id,
            name: byName.name,
            avatarUrl: byName.avatarUrl,
            bio: byName.bio,
            headline: byName.headline,
            location: byName.location,
            organization: byName.organization,
            website: byName.website,
            createdAt: byName.createdAt,
        };
    }

    return null;
}

// ── JWT helpers ───────────────────────────────────────────────────────────────
export async function signToken(user: LocalUser): Promise<string> {
    const safeAvatarUrl =
        user.avatarUrl && !user.avatarUrl.startsWith('data:') && user.avatarUrl.length < 512
            ? user.avatarUrl
            : undefined;

    return new SignJWT({
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: safeAvatarUrl,
        theme: user.theme,
        font: user.font,
        isAdmin: user.isAdmin,
        isEditorial: Boolean(user.isEditorial),
        isVerifier: Boolean(user.isVerifier),
    })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('7d')
        .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<SessionUser | null> {
    try {
        const { payload } = await jwtVerify(token, JWT_SECRET);
        return payload as unknown as SessionUser;
    } catch {
        return null;
    }
}

export async function getSession(): Promise<SessionUser | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-token')?.value;
    if (!token) return null;
    return verifyToken(token);
}
