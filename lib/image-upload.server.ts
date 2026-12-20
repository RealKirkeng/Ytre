import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

function findEnv(candidates: string[], suffixFallback?: string[]): string | undefined {
    for (const name of candidates) {
        const val = process.env[name];
        if (val && val.trim().length > 0) return val.trim();
    }
    if (suffixFallback) {
        for (const suffix of suffixFallback) {
            for (const [k, v] of Object.entries(process.env)) {
                if (k.endsWith(suffix) && v && v.trim().length > 0) {
                    return v.trim();
                }
            }
        }
    }
    return undefined;
}

async function uploadToSupabaseStorage(
    buffer: Buffer,
    mimeType: string,
    filePath: string
): Promise<string | null> {
    const url = findEnv(
        [
            'NEXT_PUBLIC_SUPABASE_URL',
            'SUPABASE_URL',
            'NEXT_PUBLIC_STORAGE_SUPABASE_URL',
            'STORAGE_SUPABASE_URL',
        ],
        ['SUPABASE_URL']
    );
    const key = findEnv(
        [
            'SUPABASE_SERVICE_ROLE_KEY',
            'STORAGE_SUPABASE_SERVICE_ROLE_KEY',
            'NEXT_PUBLIC_SUPABASE_ANON_KEY',
            'SUPABASE_ANON_KEY',
            'NEXT_PUBLIC_STORAGE_SUPABASE_ANON_KEY',
            'STORAGE_SUPABASE_ANON_KEY',
        ],
        ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']
    );
    if (!url || !url.startsWith('http') || !key) return null;

    const cleanUrl = url.replace(/\/$/, '');
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'ytre-media';

    try {
        const res = await fetch(`${cleanUrl}/storage/v1/object/${bucket}/${filePath}`, {
            method: 'POST',
            headers: {
                apikey: key,
                Authorization: `Bearer ${key}`,
                'Content-Type': mimeType,
                'x-upsert': 'true',
            },
            body: new Uint8Array(buffer),
        });
        if (!res.ok) {
            console.warn(`[image-upload] Supabase Storage upload returned HTTP ${res.status}`);
            return null;
        }
        return `${cleanUrl}/storage/v1/object/public/${bucket}/${filePath}`;
    } catch (err) {
        console.warn('[image-upload] Supabase Storage upload failed:', err);
        return null;
    }
}

/**
 * Checks if a string is a base64 Data URL image.
 * Tries uploading to Supabase Storage first; falls back to disk locally or data URL on serverless.
 */
export async function processBase64Image(imageUrl: string | undefined, prefix: string = 'image'): Promise<string | undefined> {
    if (!imageUrl) return undefined;
    if (imageUrl.startsWith('data:image/')) {
        const match = imageUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (!match) return imageUrl;

        const mimeType = match[1];
        const base64Data = match[2];

        let extension = mimeType.split('/')[1] || 'png';
        extension = extension.split('+')[0].split(';')[0];
        if (extension === 'jpeg') extension = 'jpg';

        const fileName = `${prefix}-${crypto.randomUUID()}-${Date.now()}.${extension}`;
        const buffer = Buffer.from(base64Data, 'base64');

        // 1. Prefer Supabase Storage when configured and bucket exists
        const storageUrl = await uploadToSupabaseStorage(buffer, mimeType, `${prefix}/${fileName}`);
        if (storageUrl) return storageUrl;

        // 2. On serverless platforms without bucket ready, keep compressed data URL directly
        if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
            return imageUrl;
        }

        // 3. Local filesystem fallback for development
        try {
            const uploadDir = path.join(process.cwd(), 'public', 'uploads');
            await fs.promises.mkdir(uploadDir, { recursive: true });
            await fs.promises.writeFile(path.join(uploadDir, fileName), buffer);
            return `/uploads/${fileName}`;
        } catch (err) {
            console.warn('[processBase64Image] Could not write image file to disk, using data URL fallback:', err);
            return imageUrl;
        }
    }
    return imageUrl;
}

/**
 * Finds all inline :::image:{"src":"data:image/...",...}::: in content,
 * uploads or saves base64 data, and replaces src with the resolved URL/path.
 */
export async function processContentImages(content: string): Promise<string> {
    if (!content || !content.includes(':::image:')) return content;

    const regex = /:::image:(\{[\s\S]*?\}):::/g;
    let match: RegExpExecArray | null;
    let result = content;
    const matches: string[] = [];

    while ((match = regex.exec(content)) !== null) {
        matches.push(match[1]);
    }

    for (const jsonStr of matches) {
        try {
            const data = JSON.parse(jsonStr);
            if (data.src && data.src.startsWith('data:image/')) {
                const savedPath = await processBase64Image(data.src, 'inline');
                if (savedPath) {
                    data.src = savedPath;
                    const oldShortcode = `:::image:${jsonStr}:::`;
                    const newShortcode = `:::image:${JSON.stringify(data)}:::`;
                    result = result.replace(oldShortcode, newShortcode);
                }
            }
        } catch {
            // ignore parse errors
        }
    }

    return result;
}
