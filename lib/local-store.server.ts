/**
 * SERVER-ONLY local stores for posts and comments.
 * Data is persisted in data/posts.json and data/comments.json.
 */

import fs from 'fs';
import path from 'path';
import { getAllUsers, syncUsersFromKV } from './local-auth.server';
import { getDataDir } from './data-dir.server';
import {
    isRemoteKVConfigured,
    remoteKVGet,
    remoteKVSet,
    remoteKVUpsertPostRow,
    remoteKVDeletePostRow,
} from './remote-kv.server';
import type { AiDisclosure } from './constants';

// ── Types ─────────────────────────────────────────────────────────────────────
export type GeoLevel = 'global' | 'national' | 'fylke' | 'kommune';

export interface GeoRegion {
    level: GeoLevel;
    id: string;
    name: string;
}

export type ReplyStance = 'motinnlegg' | 'tilsvar' | 'stotte';

export interface PostReplyTarget {
    postId: string;
    slug: string;
    title: string;
    authorName: string;
    stance?: ReplyStance;
}

export interface VerificationVote {
    verifierId: string;
    verifierName: string;
    decision: 'approve' | 'reject';
    reason?: 'reklame' | 'personhets' | 'hatytring' | 'annet';
    note?: string;
    createdAt: string;
}

export interface LocalPost {
    id: string;
    slug: string;
    title: string;
    subtitle?: string;
    content: string;
    category: string;
    image_url?: string;
    imageCaption?: string;
    photographer?: string;
    status: 'published' | 'draft' | 'pending' | 'rejected' | 'unlisted';
    view_count: number;
    flag_count: number;
    is_featured: boolean;
    createdAt: string;
    updatedAt?: string;
    authorId: string;
    authorName: string;
    regions?: GeoRegion[];
    audience?: string[];
    angle?: string;
    readingLevel?: string;
    sources?: string[];
    organization?: string;
    position?: string;
    orgLevel?: string;
    coAuthors?: string[];
    allowLicensing?: boolean;
    replyTo?: PostReplyTarget;
    aiDisclosure?: AiDisclosure;
    verificationVotes?: VerificationVote[];
    escalatedToAdmin?: boolean;
    escalationReason?: string;
    reactions?: Record<string, string[]>; // { reactionType: [userId1, userId2] }
}

export interface LocalComment {
    id: string;
    postId: string;
    parentId?: string; // For nesting
    content: string;
    createdAt: string;
    authorId: string;
    authorName: string;
    reactions?: Record<string, string[]>;
}

export interface LocalVideo {
    id: string;
    title: string;
    description?: string;
    videoUrl: string; // The link provided by the user (YT, Vimeo, TikTok, direct mp4, etc.)
    status: 'published' | 'pending' | 'rejected';
    view_count: number;
    createdAt: string;
    updatedAt?: string;
    authorId: string;
    authorName: string;
    reactions?: Record<string, string[]>;
}

export interface SiteSettings {
    isVideoFeatureEnabled: boolean;
    showMockPosts: boolean;
}

const DEFAULT_SETTINGS: SiteSettings = {
    isVideoFeatureEnabled: false,
    showMockPosts: true,
};

// ── File helpers ──────────────────────────────────────────────────────────────
function ensureDir() {
    const dir = getDataDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readJSON<T>(file: string, fallback: T): T {
    ensureDir();
    if (!fs.existsSync(file)) return fallback;
    try { return JSON.parse(fs.readFileSync(file, 'utf-8')); }
    catch { return fallback; }
}

function writeJSON<T>(file: string, data: T): void {
    try {
        ensureDir();
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
        console.warn(`[local-store] Warning: Could not write file ${file}:`, err);
    }
}

function getPostsFile() { return path.join(getDataDir(), 'posts.json'); }
function getCommentsFile() { return path.join(getDataDir(), 'comments.json'); }
function getSettingsFile() { return path.join(getDataDir(), 'settings.json'); }
function getVideosFile() { return path.join(getDataDir(), 'videos.json'); }

function getFileMtime(filePath: string): number {
    try {
        if (!fs.existsSync(filePath)) return 0;
        return fs.statSync(filePath).mtimeMs;
    } catch {
        return 0;
    }
}

// ── In-Memory Caches with Auto-Mtime Invalidation ─────────────────────────────
let postsMtime = 0;
let postsCache: LocalPost[] | null = null;

let commentsMtime = 0;
let commentsCache: LocalComment[] | null = null;

let settingsMtime = 0;
let settingsCache: SiteSettings | null = null;

let videosMtime = 0;
let videosCache: LocalVideo[] | null = null;

function getCachedPosts(): LocalPost[] {
    const file = getPostsFile();
    const currentMtime = getFileMtime(file);
    if (postsCache === null || currentMtime !== postsMtime) {
        postsCache = readJSON<LocalPost[]>(file, []);
        postsMtime = currentMtime;
    }
    return postsCache;
}

const KV_READ_TTL_MS = 5000;
const lastSyncAt: Record<'posts' | 'comments' | 'settings' | 'videos', number> = {
    posts: 0,
    comments: 0,
    settings: 0,
    videos: 0,
};
const inFlightSync: Partial<Record<'posts' | 'comments' | 'settings' | 'videos', Promise<void>>> = {};

const pendingWrites: Promise<boolean>[] = [];

function queueRemoteTask(task: Promise<boolean>): void {
    if (!isRemoteKVConfigured()) return;
    pendingWrites.push(
        task.catch(err => {
            console.warn('[local-store] Error in remote task:', err);
            return false;
        })
    );
}

function queueRemoteSave<T>(key: string, data: T, opts?: { skipPostsTableSync?: boolean }): void {
    if (!isRemoteKVConfigured()) return;
    queueRemoteTask(
        remoteKVSet(key, data, opts).catch(err => {
            console.warn(`[local-store] Error saving "${key}" to remote:`, err);
            return false;
        })
    );
}

export async function flushStoreToKV(): Promise<boolean> {
    if (!isRemoteKVConfigured()) return true;
    if (pendingWrites.length === 0) return true;
    const batch = pendingWrites.splice(0, pendingWrites.length);
    const results = await Promise.allSettled(batch);
    return results.every(r => r.status === 'fulfilled' && r.value === true);
}

export async function syncPostsFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt.posts < KV_READ_TTL_MS) return;
    if (inFlightSync.posts) return inFlightSync.posts;

    const run = (async () => {
        try {
            const kvPosts = await remoteKVGet<LocalPost[]>('posts');
            if (kvPosts !== null && Array.isArray(kvPosts)) {
                const file = getPostsFile();
                writeJSON(file, kvPosts);
                postsCache = kvPosts;
                postsMtime = getFileMtime(file);
                lastSyncAt.posts = Date.now();
            } else if (kvPosts === null) {
                // If KV has no 'posts' entry yet, seed it with current local posts
                const local = getCachedPosts();
                if (local.length > 0) {
                    await remoteKVSet('posts', local);
                }
                lastSyncAt.posts = Date.now();
            }
        } catch (err) {
            console.warn('[local-store] Failed to sync posts from KV:', err);
        } finally {
            inFlightSync.posts = undefined;
        }
    })();

    inFlightSync.posts = run;
    return run;
}

export async function syncCommentsFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt.comments < KV_READ_TTL_MS) return;
    if (inFlightSync.comments) return inFlightSync.comments;

    const run = (async () => {
        try {
            const kvComments = await remoteKVGet<LocalComment[]>('comments');
            if (kvComments !== null && Array.isArray(kvComments)) {
                const file = getCommentsFile();
                writeJSON(file, kvComments);
                commentsCache = kvComments;
                commentsMtime = getFileMtime(file);
                lastSyncAt.comments = Date.now();
            } else if (kvComments === null) {
                const local = getCachedComments();
                if (local.length > 0) {
                    await remoteKVSet('comments', local);
                }
                lastSyncAt.comments = Date.now();
            }
        } catch (err) {
            console.warn('[local-store] Failed to sync comments from KV:', err);
        } finally {
            inFlightSync.comments = undefined;
        }
    })();

    inFlightSync.comments = run;
    return run;
}

export async function syncSettingsFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt.settings < KV_READ_TTL_MS) return;
    if (inFlightSync.settings) return inFlightSync.settings;

    const run = (async () => {
        try {
            const kvSettings = await remoteKVGet<SiteSettings>('settings');
            if (kvSettings !== null && typeof kvSettings === 'object') {
                const merged = { ...DEFAULT_SETTINGS, ...kvSettings };
                const file = getSettingsFile();
                writeJSON(file, merged);
                settingsCache = merged;
                settingsMtime = getFileMtime(file);
                lastSyncAt.settings = Date.now();
            } else if (kvSettings === null) {
                const local = getCachedSettings();
                await remoteKVSet('settings', local);
                lastSyncAt.settings = Date.now();
            }
        } catch (err) {
            console.warn('[local-store] Failed to sync settings from KV:', err);
        } finally {
            inFlightSync.settings = undefined;
        }
    })();

    inFlightSync.settings = run;
    return run;
}

export async function syncVideosFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    if (!force && Date.now() - lastSyncAt.videos < KV_READ_TTL_MS) return;
    if (inFlightSync.videos) return inFlightSync.videos;

    const run = (async () => {
        try {
            const kvVideos = await remoteKVGet<LocalVideo[]>('videos');
            if (kvVideos !== null && Array.isArray(kvVideos)) {
                const file = getVideosFile();
                writeJSON(file, kvVideos);
                videosCache = kvVideos;
                videosMtime = getFileMtime(file);
                lastSyncAt.videos = Date.now();
            } else if (kvVideos === null) {
                const local = getCachedVideos();
                if (local.length > 0) {
                    await remoteKVSet('videos', local);
                }
                lastSyncAt.videos = Date.now();
            }
        } catch (err) {
            console.warn('[local-store] Failed to sync videos from KV:', err);
        } finally {
            inFlightSync.videos = undefined;
        }
    })();

    inFlightSync.videos = run;
    return run;
}

export async function syncStoreFromKV(force = false): Promise<void> {
    if (!isRemoteKVConfigured()) return;
    await Promise.allSettled([
        syncPostsFromKV(force),
        syncCommentsFromKV(force),
        syncUsersFromKV(force),
        syncSettingsFromKV(force),
    ]);
}

function setCachedPosts(
    posts: LocalPost[],
    tableOp?: { type: 'upsert'; post: LocalPost } | { type: 'delete'; id: string }
): void {
    const file = getPostsFile();
    writeJSON(file, posts);
    postsMtime = getFileMtime(file);
    postsCache = posts;
    lastSyncAt.posts = Date.now();
    if (tableOp) {
        queueRemoteSave('posts', posts, { skipPostsTableSync: true });
        if (tableOp.type === 'upsert') {
            queueRemoteTask(remoteKVUpsertPostRow(tableOp.post));
        } else {
            queueRemoteTask(remoteKVDeletePostRow(tableOp.id));
        }
    } else {
        queueRemoteSave('posts', posts);
    }
}

function getCachedComments(): LocalComment[] {
    const file = getCommentsFile();
    const currentMtime = getFileMtime(file);
    if (commentsCache === null || currentMtime !== commentsMtime) {
        commentsCache = readJSON<LocalComment[]>(file, []);
        commentsMtime = currentMtime;
    }
    return commentsCache;
}

function setCachedComments(comments: LocalComment[]): void {
    const file = getCommentsFile();
    writeJSON(file, comments);
    commentsMtime = getFileMtime(file);
    commentsCache = comments;
    lastSyncAt.comments = Date.now();
    queueRemoteSave('comments', comments);
}

function getCachedSettings(): SiteSettings {
    const file = getSettingsFile();
    const currentMtime = getFileMtime(file);
    if (settingsCache === null || currentMtime !== settingsMtime) {
        settingsCache = { ...DEFAULT_SETTINGS, ...readJSON<Partial<SiteSettings>>(file, {}) };
        settingsMtime = currentMtime;
    }
    return settingsCache;
}

function setCachedSettings(settings: SiteSettings): void {
    const file = getSettingsFile();
    writeJSON(file, settings);
    settingsMtime = getFileMtime(file);
    settingsCache = settings;
    lastSyncAt.settings = Date.now();
    queueRemoteSave('settings', settings);
}

function getCachedVideos(): LocalVideo[] {
    const file = getVideosFile();
    const currentMtime = getFileMtime(file);
    if (videosCache === null || currentMtime !== videosMtime) {
        videosCache = readJSON<LocalVideo[]>(file, []);
        videosMtime = currentMtime;
    }
    return videosCache;
}

function setCachedVideos(videos: LocalVideo[]): void {
    const file = getVideosFile();
    writeJSON(file, videos);
    videosMtime = getFileMtime(file);
    videosCache = videos;
    lastSyncAt.videos = Date.now();
    queueRemoteSave('videos', videos);
}

// ── Settings operations ───────────────────────────────────────────────────────
export function getSettings(): SiteSettings {
    const data = getCachedSettings();
    return { ...DEFAULT_SETTINGS, ...data };
}

export function updateSettings(updates: Partial<SiteSettings>): SiteSettings {
    const current = getSettings();
    const next = { ...current, ...updates };
    setCachedSettings(next);
    return next;
}

// ── Post operations ───────────────────────────────────────────────────────────
export function getPosts(category?: string, region?: string): LocalPost[] {
    let all = getCachedPosts().filter(p => p.status === 'published');
    if (category) {
        all = all.filter(p => p.category === category);
    }
    if (region) {
        all = all.filter(p => p.regions?.some(r => r.id === region));
    }
    return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export interface EnrichedPost extends Omit<LocalPost, 'createdAt'> {
    created_at: string;
    comment_count: number;
    reply_count?: number;
    profiles: {
        username: string;
        avatar_url?: string;
    };
}

export function getEnrichedPosts(filter?: {
    category?: string;
    region?: string;
    authorId?: string;
    includeUnpublished?: boolean;
}): EnrichedPost[] {
    const posts = getCachedPosts();
    const comments = getCachedComments();
    const users = getAllUsers();

    const userMap = new Map<string, { username: string; avatarUrl?: string }>();
    for (let i = 0; i < users.length; i++) {
        const u = users[i];
        userMap.set(u.id, { username: u.name, avatarUrl: u.avatarUrl });
    }

    const commentCountMap = new Map<string, number>();
    for (let i = 0; i < comments.length; i++) {
        const c = comments[i];
        commentCountMap.set(c.postId, (commentCountMap.get(c.postId) || 0) + 1);
    }

    const replyCountById = new Map<string, number>();
    const replyCountBySlug = new Map<string, number>();
    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        if (p.status !== 'published' || !p.replyTo) continue;
        if (p.replyTo.postId) {
            replyCountById.set(p.replyTo.postId, (replyCountById.get(p.replyTo.postId) || 0) + 1);
        }
        if (p.replyTo.slug) {
            replyCountBySlug.set(p.replyTo.slug, (replyCountBySlug.get(p.replyTo.slug) || 0) + 1);
        }
    }

    const result: EnrichedPost[] = [];
    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        if (!filter?.includeUnpublished && p.status !== 'published') continue;
        if (filter?.authorId && p.authorId !== filter.authorId) continue;
        if (filter?.category && p.category !== filter.category) continue;
        if (filter?.region && !p.regions?.some(r => r.id === filter.region || r.level === filter.region)) continue;

        const author = userMap.get(p.authorId);
        const replyCount = Math.max(replyCountById.get(p.id) || 0, replyCountBySlug.get(p.slug) || 0);
        result.push({
            ...p,
            image_url: p.image_url || undefined,
            created_at: p.createdAt,
            profiles: {
                username: author?.username || p.authorName || 'Anonym',
                avatar_url: author?.avatarUrl
            },
            comment_count: commentCountMap.get(p.id) || 0,
            reply_count: replyCount,
        });
    }

    return result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function getRepliesForPost(postId: string, slug?: string): EnrichedPost[] {
    const posts = getCachedPosts();
    const comments = getCachedComments();
    const users = getAllUsers();

    const userMap = new Map<string, { username: string; avatarUrl?: string }>();
    for (let i = 0; i < users.length; i++) {
        const u = users[i];
        userMap.set(u.id, { username: u.name, avatarUrl: u.avatarUrl });
    }

    const commentCountMap = new Map<string, number>();
    for (let i = 0; i < comments.length; i++) {
        const c = comments[i];
        commentCountMap.set(c.postId, (commentCountMap.get(c.postId) || 0) + 1);
    }

    return posts
        .filter(p => p.status === 'published' && p.replyTo && (p.replyTo.postId === postId || (slug && p.replyTo.slug === slug)))
        .map(p => {
            const author = userMap.get(p.authorId);
            return {
                ...p,
                image_url: p.image_url || undefined,
                created_at: p.createdAt,
                profiles: {
                    username: author?.username || p.authorName || 'Anonym',
                    avatar_url: author?.avatarUrl,
                },
                comment_count: commentCountMap.get(p.id) || 0,
            };
        })
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

export function getPostSlugMap(): Map<string, { slug: string; title: string }> {
    const map = new Map<string, { slug: string; title: string }>();
    const posts = getCachedPosts();
    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        map.set(p.id, { slug: p.slug, title: p.title });
    }
    return map;
}

export function getPostBySlug(slug: string, includeUnpublished = false): LocalPost | null {
    return getCachedPosts().find(p => p.slug === slug && (includeUnpublished || p.status === 'published')) ?? null;
}

export function getEnrichedPostBySlug(slug: string, includeUnpublished = false): EnrichedPost | null {
    const post = getPostBySlug(slug, includeUnpublished);
    if (!post) return null;
    const comments = getCachedComments();
    const users = getAllUsers();
    const author = users.find(u => u.id === post.authorId);
    let count = 0;
    for (let i = 0; i < comments.length; i++) {
        if (comments[i].postId === post.id) count++;
    }
    return {
        ...post,
        image_url: post.image_url || undefined,
        created_at: post.createdAt,
        profiles: {
            username: author?.name || post.authorName || 'Anonym',
            avatar_url: author?.avatarUrl
        },
        comment_count: count
    };
}

export function getPostById(id: string): LocalPost | null {
    return getCachedPosts().find(p => p.id === id) ?? null;
}

export function createPost(data: Omit<LocalPost, 'id' | 'view_count' | 'flag_count' | 'is_featured' | 'createdAt'>): LocalPost {
    const posts = getCachedPosts();
    const post: LocalPost = {
        id: crypto.randomUUID(),
        view_count: 0, flag_count: 0, is_featured: false,
        createdAt: new Date().toISOString(),
        reactions: {},
        ...data,
    };
    posts.unshift(post);
    setCachedPosts(posts, { type: 'upsert', post });
    return post;
}

export function incrementViewCount(id: string): void {
    const posts = getCachedPosts();
    const p = posts.find(x => x.id === id);
    if (p) {
        p.view_count++;
        setCachedPosts(posts, { type: 'upsert', post: p });
    }
}

export function getAllPostsAdmin(): LocalPost[] {
    return [...getCachedPosts()].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getPendingPosts(): LocalPost[] {
    return getCachedPosts()
        .filter(p => p.status === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getPostsByAuthor(authorId: string): LocalPost[] {
    return getCachedPosts()
        .filter(p => p.authorId === authorId)
        .map(p => ({
            ...p,
            image_url: p.image_url || undefined
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function updateAuthorPostsAvatar(_authorId: string, _avatarUrl: string): void {
    // No-op: author avatar should never overwrite article cover images
}

export function updatePost(id: string, updates: Partial<Pick<LocalPost, 'title' | 'subtitle' | 'content' | 'category' | 'status' | 'regions' | 'image_url' | 'imageCaption' | 'photographer' | 'audience' | 'angle' | 'readingLevel' | 'sources' | 'organization' | 'position' | 'orgLevel' | 'allowLicensing' | 'reactions'>>): LocalPost | null {
    const posts = getCachedPosts();
    const idx = posts.findIndex(p => p.id === id);
    if (idx === -1) return null;
    posts[idx] = { ...posts[idx], ...updates, updatedAt: new Date().toISOString() };
    setCachedPosts(posts, { type: 'upsert', post: posts[idx] });
    return posts[idx];
}

export function deletePost(id: string): boolean {
    const posts = getCachedPosts();
    const after = posts.filter(p => p.id !== id);
    if (posts.length === after.length) return false;
    setCachedPosts(after, { type: 'delete', id });
    return true;
}

export function incrementPostFlagCount(postIdOrSlug: string): void {
    const posts = getCachedPosts();
    const p = posts.find(x => x.id === postIdOrSlug || x.slug === postIdOrSlug);
    if (p) {
        p.flag_count = (p.flag_count || 0) + 1;
        setCachedPosts(posts, { type: 'upsert', post: p });
    }
}

// ── Comment operations ────────────────────────────────────────────────────────
export function getComments(postId: string): LocalComment[] {
    return getCachedComments()
        .filter(c => c.postId === postId)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export function getCommentsByAuthor(authorId: string): LocalComment[] {
    return getCachedComments()
        .filter(c => c.authorId === authorId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createComment(data: Omit<LocalComment, 'id' | 'createdAt'>): LocalComment {
    const comments = getCachedComments();
    const comment: LocalComment = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        reactions: {},
        ...data,
    };
    comments.push(comment);
    setCachedComments(comments);
    return comment;
}

export function getAllCommentsAdmin(): LocalComment[] {
    return [...getCachedComments()].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function getCommentById(id: string): LocalComment | null {
    return getCachedComments().find(c => c.id === id) ?? null;
}

export function deleteComment(id: string): boolean {
    const comments = getCachedComments();
    if (!comments.some(c => c.id === id)) return false;

    const toDelete = new Set<string>([id]);
    let changed = true;
    while (changed) {
        changed = false;
        for (const c of comments) {
            if (c.parentId && toDelete.has(c.parentId) && !toDelete.has(c.id)) {
                toDelete.add(c.id);
                changed = true;
            }
        }
    }

    setCachedComments(comments.filter(c => !toDelete.has(c.id)));
    return true;
}

// ── Video operations ──────────────────────────────────────────────────────────
export function getAllVideos(): LocalVideo[] {
    return getCachedVideos()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getVideos(): LocalVideo[] {
    return getCachedVideos()
        .filter(v => v.status === 'published')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getPendingVideos(): LocalVideo[] {
    return getCachedVideos()
        .filter(v => v.status === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createVideo(data: Omit<LocalVideo, 'id' | 'view_count' | 'createdAt'>): LocalVideo {
    const videos = getCachedVideos();
    const video: LocalVideo = {
        id: crypto.randomUUID(),
        view_count: 0,
        createdAt: new Date().toISOString(),
        reactions: {},
        ...data,
    };
    videos.unshift(video);
    setCachedVideos(videos);
    return video;
}

export function updateVideo(id: string, updates: Partial<LocalVideo>): LocalVideo | null {
    const videos = getCachedVideos();
    const idx = videos.findIndex(v => v.id === id);
    if (idx === -1) return null;
    videos[idx] = { ...videos[idx], ...updates, updatedAt: new Date().toISOString() };
    setCachedVideos(videos);
    return videos[idx];
}

export function incrementVideoViewCount(id: string): void {
    const videos = getCachedVideos();
    const v = videos.find(x => x.id === id);
    if (v) { v.view_count++; setCachedVideos(videos); }
}

export function deleteVideo(id: string): void {
    const videos = getCachedVideos();
    setCachedVideos(videos.filter(v => v.id !== id));
}
