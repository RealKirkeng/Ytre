import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyToken } from '@/lib/local-auth.server';
import {
    createPost,
    updatePost,
    deletePost,
    getPostById,
    getPostBySlug,
    getEnrichedPosts,
    syncStoreFromKV,
    syncPostsFromKV,
    flushStoreToKV,
    type PostReplyTarget,
    type ReplyStance,
} from '@/lib/local-store.server';
import { processBase64Image, processContentImages } from '@/lib/image-upload.server';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { syncEngagementFromKV, getFollowerIds } from '@/lib/engagement-store.server';
import type { AiDisclosure, AiDisclosureLevel } from '@/lib/constants';

const VALID_STATUSES = ['published', 'pending', 'rejected', 'draft', 'unlisted'] as const;
const AUTHOR_ALLOWED_STATUSES = ['unlisted', 'draft', 'pending'] as const;
const VALID_STANCES: ReplyStance[] = ['motinnlegg', 'tilsvar', 'stotte'];
const VALID_AI_LEVELS: AiDisclosureLevel[] = ['none', 'proofread', 'assisted', 'generated'];

export const runtime = 'nodejs';

function generateSlug(title: string): string {
    return title
        .toLowerCase()
        .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-').replace(/-+/g, '-').trim().slice(0, 80)
        + '-' + Math.random().toString(36).slice(2, 7);
}

function sanitizeReplyTo(raw: any): PostReplyTarget | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const postId = typeof raw.postId === 'string' ? raw.postId.trim() : '';
    const slug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
    const authorName = typeof raw.authorName === 'string' ? raw.authorName.trim().slice(0, 80) : 'Anonym';
    if (!postId || !slug || !title) return undefined;
    const stance: ReplyStance = VALID_STANCES.includes(raw.stance) ? raw.stance : 'tilsvar';
    return { postId, slug, title, authorName, stance };
}

function sanitizeAiDisclosure(raw: any): AiDisclosure | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const level: AiDisclosureLevel | undefined = VALID_AI_LEVELS.includes(raw.level) ? raw.level : undefined;
    if (!level) return undefined;
    if (level === 'none') return { level: 'none' };
    const tool = typeof raw.tool === 'string' ? raw.tool.trim().slice(0, 80) : '';
    const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : '';
    return {
        level,
        ...(tool ? { tool } : {}),
        ...(note ? { note } : {}),
        humanReviewed: Boolean(raw.humanReviewed),
    };
}

// GET — list posts (published) or author's own posts
export async function GET(req: NextRequest) {
    await syncStoreFromKV();
    const category = req.nextUrl.searchParams.get('category') ?? undefined;
    const region = req.nextUrl.searchParams.get('region') ?? undefined;
    const authorId = req.nextUrl.searchParams.get('authorId') ?? undefined;
    const orgLevel = req.nextUrl.searchParams.get('orgLevel') ?? undefined;

    // Auth for authorId access (seeing non-published posts)
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    const isOwnerOrAdmin = user && (user.id === authorId || user.isAdmin);

    let enriched = getEnrichedPosts({
        category,
        region,
        authorId,
        includeUnpublished: Boolean(isOwnerOrAdmin),
    });

    if (orgLevel) {
        enriched = enriched.filter(p => p.orgLevel === orgLevel);
    }

    return NextResponse.json(enriched);
}

// POST — submit article (saved as 'pending', awaiting admin approval)
export async function POST(req: NextRequest) {
    try {
        await syncPostsFromKV(true);
        const token = req.cookies.get('auth-token')?.value;
        const user = token ? await verifyToken(token) : null;
        if (!user) return NextResponse.json({ error: 'Du må logge inn for å sende inn innlegg.' }, { status: 401 });

        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Ugyldig data sendt til serveren.' }, { status: 400 });
        }

        const {
            title, subtitle, content, category, image_url, regions, audience, angle,
            readingLevel, sources, imageCaption, photographer, organization, position,
            orgLevel, coAuthors, allowLicensing, replyTo, aiDisclosure, status: requestedStatus,
        } = body;
        const targetStatus: 'draft' | 'pending' = requestedStatus === 'draft' ? 'draft' : 'pending';
        const rawTitle = typeof title === 'string' ? title.trim() : '';
        const rawContent = typeof content === 'string' ? content.trim() : '';
        const strippedLen = rawContent.replace(/:::image:\{[\s\S]*?\}:::/g, '').trim().length;

        if (targetStatus === 'draft') {
            if (!rawTitle && !rawContent) {
                return NextResponse.json({ error: 'Skriv en tittel eller litt tekst før du lagrer utkastet.' }, { status: 400 });
            }
        } else {
            if (!rawTitle) return NextResponse.json({ error: 'Tittel er påkrevd.' }, { status: 400 });
            if (!rawContent) return NextResponse.json({ error: 'Innhold er påkrevd.' }, { status: 400 });
            if (!category) return NextResponse.json({ error: 'Kategori er påkrevd.' }, { status: 400 });
            if (strippedLen < 50) return NextResponse.json({ error: 'Artikkelen er for kort (min. 50 tegn).' }, { status: 400 });
        }

        let processedImageUrl = image_url;
        try {
            processedImageUrl = await processBase64Image(image_url, 'post');
        } catch (err) {
            console.warn('[POST /api/posts] Could not process cover image file on disk:', err);
        }

        let processedContent = rawContent;
        try {
            processedContent = rawContent ? await processContentImages(rawContent) : '';
        } catch (err) {
            console.warn('[POST /api/posts] Could not process inline images on disk:', err);
        }

        const cleanReplyTo = sanitizeReplyTo(replyTo);
        const cleanAiDisclosure = sanitizeAiDisclosure(aiDisclosure);
        const effectiveTitle = rawTitle || 'Uten tittel';

        const post = createPost({
            slug: generateSlug(effectiveTitle),
            title: effectiveTitle,
            subtitle: subtitle?.trim() || undefined,
            content: processedContent,
            category: category || '',
            image_url: processedImageUrl || undefined,
            regions: regions || undefined,
            audience: audience || undefined,
            angle: angle || undefined,
            readingLevel: readingLevel || undefined,
            sources: sources || undefined,
            imageCaption: imageCaption || undefined,
            photographer: photographer || undefined,
            organization: organization || undefined,
            position: position || undefined,
            orgLevel: orgLevel || undefined,
            coAuthors: Array.isArray(coAuthors) && coAuthors.length > 0 ? coAuthors : undefined,
            allowLicensing: Boolean(allowLicensing),
            replyTo: cleanReplyTo,
            aiDisclosure: cleanAiDisclosure,
            status: targetStatus,
            authorId: user.id,
            authorName: user.name,
        });

        const ok = await flushStoreToKV();
        if (!ok) {
            return NextResponse.json(
                { error: 'Kunne ikke lagre artikkelen i databasen. Prøv igjen om et øyeblikk.' },
                { status: 503 }
            );
        }
        if (targetStatus === 'pending') {
            revalidatePath('/');
            revalidatePath('/admin');
        }
        return NextResponse.json({ slug: post.slug, id: post.id, status: targetStatus }, { status: 201 });
    } catch (err: any) {
        console.error('[POST /api/posts fatal error]:', err);
        return NextResponse.json(
            { error: err.message || 'En uventet feil oppstod under lagring av artikkelen.' },
            { status: 500 }
        );
    }
}

// DELETE — admin or post author
export async function DELETE(req: NextRequest) {
    await syncPostsFromKV(true);
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    try {
        const post = getPostById(id);
        if (!post) return NextResponse.json({ error: 'Innlegg ikke funnet.' }, { status: 404 });

        if (!user.isAdmin && post.authorId !== user.id) {
            return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
        }

        const deleted = deletePost(id);
        if (!deleted) return NextResponse.json({ error: 'Innlegg ikke funnet.' }, { status: 404 });
        const ok = await flushStoreToKV();
        if (!ok) {
            return NextResponse.json({ error: 'Kunne ikke synkronisere sletting med databasen.' }, { status: 503 });
        }
        revalidatePath('/');
        revalidatePath(`/posts/${post.slug}`);
        revalidatePath(`/skribent/${post.authorId}`);
        if (post.replyTo?.slug) revalidatePath(`/posts/${post.replyTo.slug}`);
        revalidatePath('/category/[slug]', 'page');
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ error: 'Feil ved sletting.' }, { status: 500 });
    }
}

// PATCH — admin can update anything; author can edit their own post and de-list/resubmit
export async function PATCH(req: NextRequest) {
    await syncPostsFromKV(true);
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Ikke logget inn.' }, { status: 401 });

    const {
        id, title, content, category, subtitle, image_url, imageCaption, photographer,
        regions, audience, angle, readingLevel, sources, status,
        organization, position, orgLevel, coAuthors, allowLicensing, aiDisclosure, replyTo,
    } = await req.json();
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    try {
        const post = getPostById(id);
        if (!post) return NextResponse.json({ error: 'Innlegg ikke funnet.' }, { status: 404 });

        // Authors can only edit their own posts
        if (!user.isAdmin && post.authorId !== user.id) {
            return NextResponse.json({ error: 'Ikke tilgang.' }, { status: 403 });
        }

        const prevStatus = post.status;

        const updates: Record<string, any> = {};
        if (title !== undefined) updates.title = typeof title === 'string' ? title.trim() : '';
        if (content !== undefined) {
            const trimmedContent = typeof content === 'string' ? content.trim() : '';
            updates.content = trimmedContent ? await processContentImages(trimmedContent) : '';
        }
        if (category !== undefined) updates.category = category;
        if (subtitle !== undefined) updates.subtitle = typeof subtitle === 'string' ? subtitle.trim() : '';

        if (image_url === '' || image_url === null) {
            updates.image_url = undefined;
        } else if (image_url !== undefined) {
            updates.image_url = await processBase64Image(image_url, 'post');
        }

        if (imageCaption !== undefined) updates.imageCaption = typeof imageCaption === 'string' ? imageCaption.trim() || undefined : undefined;
        if (photographer !== undefined) updates.photographer = typeof photographer === 'string' ? photographer.trim() || undefined : undefined;
        if (regions !== undefined) updates.regions = regions;
        if (audience !== undefined) updates.audience = audience;
        if (angle !== undefined) updates.angle = angle || undefined;
        if (readingLevel !== undefined) updates.readingLevel = readingLevel || undefined;
        if (sources !== undefined) updates.sources = sources;
        if (organization !== undefined) updates.organization = typeof organization === 'string' ? organization.trim() || undefined : undefined;
        if (position !== undefined) updates.position = typeof position === 'string' ? position.trim() || undefined : undefined;
        if (orgLevel !== undefined) updates.orgLevel = orgLevel || undefined;
        if (coAuthors !== undefined) updates.coAuthors = coAuthors;
        if (allowLicensing !== undefined) updates.allowLicensing = allowLicensing;
        if (aiDisclosure !== undefined) updates.aiDisclosure = sanitizeAiDisclosure(aiDisclosure);
        if (replyTo !== undefined) updates.replyTo = replyTo === null ? undefined : sanitizeReplyTo(replyTo);

        if (status !== undefined) {
            if (!VALID_STATUSES.includes(status)) {
                return NextResponse.json({ error: 'Ugyldig status.' }, { status: 400 });
            }
            if (prevStatus === 'draft' && status === 'pending') {
                const nextTitle = (updates.title ?? post.title ?? '').trim();
                const nextCategory = (updates.category ?? post.category ?? '').trim();
                const nextContent = (updates.content ?? post.content ?? '').trim();
                const strippedLen = nextContent.replace(/:::image:\{[\s\S]*?\}:::/g, '').trim().length;
                if (!nextTitle || nextTitle === 'Uten tittel') {
                    return NextResponse.json({ error: 'Legg til en tittel før innsending.' }, { status: 400 });
                }
                if (!nextCategory) {
                    return NextResponse.json({ error: 'Velg en kategori før innsending.' }, { status: 400 });
                }
                if (strippedLen < 50) {
                    return NextResponse.json({ error: 'Artikkelen er for kort (min. 50 tegn).' }, { status: 400 });
                }
            }
            if (user.isAdmin) {
                updates.status = status;
            } else if (AUTHOR_ALLOWED_STATUSES.includes(status)) {
                updates.status = status;
            } else {
                return NextResponse.json(
                    { error: 'Kun redaksjonen kan publisere eller avvise artikler direkte.' },
                    { status: 403 }
                );
            }
        }

        const updated = updatePost(id, updates);
        if (!updated) return NextResponse.json({ error: 'Kunne ikke oppdatere.' }, { status: 500 });

        const ok = await flushStoreToKV();
        if (!ok) {
            return NextResponse.json(
                { error: 'Kunne ikke lagre endringene i databasen. Prøv igjen.' },
                { status: 503 }
            );
        }

        // Send in-app notifications on admin moderation transitions
        if (user.isAdmin && updates.status && updates.status !== prevStatus) {
            let shouldFlushNotifs = false;
            await syncNotificationsFromKV(true);

            if (updated.status === 'published') {
                if (updated.authorId && updated.authorId !== user.id) {
                    createNotification({
                        userId: updated.authorId,
                        type: 'post_published',
                        title: 'Artikkelen din er publisert!',
                        message: `«${updated.title}» er nå live på Ytre.`,
                        href: `/posts/${updated.slug}`,
                    });
                    shouldFlushNotifs = true;
                }
                if (updated.replyTo?.slug) {
                    const parent =
                        (updated.replyTo.postId ? getPostById(updated.replyTo.postId) : null) ||
                        getPostBySlug(updated.replyTo.slug, true);
                    if (parent && parent.authorId && parent.authorId !== updated.authorId) {
                        const stanceLabel =
                            updated.replyTo.stance === 'motinnlegg'
                                ? 'Nytt motinnlegg'
                                : updated.replyTo.stance === 'stotte'
                                ? 'Nytt støttende innlegg'
                                : 'Nytt tilsvar';
                        createNotification({
                            userId: parent.authorId,
                            type: 'rebuttal',
                            title: `${stanceLabel} til saken din`,
                            message: `${updated.authorName} svarte på «${parent.title}» med «${updated.title}».`,
                            href: `/posts/${updated.slug}`,
                            actorName: updated.authorName,
                        });
                        shouldFlushNotifs = true;
                    }
                    revalidatePath(`/posts/${updated.replyTo.slug}`);
                }
                if (updated.authorId) {
                    await syncEngagementFromKV();
                    const followerIds = getFollowerIds(updated.authorId);
                    for (const followerId of followerIds) {
                        if (followerId === user.id) continue;
                        createNotification({
                            userId: followerId,
                            type: 'followed_post',
                            title: `${updated.authorName} publiserte et nytt innlegg`,
                            message: `«${updated.title}»`,
                            href: `/posts/${updated.slug}`,
                            actorName: updated.authorName,
                            dedupeKey: `followed_post:${updated.id}:${followerId}`,
                        });
                        shouldFlushNotifs = true;
                    }
                }
            } else if (updated.status === 'rejected' && updated.authorId && updated.authorId !== user.id) {
                createNotification({
                    userId: updated.authorId,
                    type: 'post_rejected',
                    title: 'Artikkelen ble ikke godkjent',
                    message: `«${updated.title}» ble avvist av redaksjonen. Se din profil for mer informasjon.`,
                    href: '/profil',
                });
                shouldFlushNotifs = true;
            } else if (updated.status === 'unlisted' && updated.authorId && updated.authorId !== user.id) {
                createNotification({
                    userId: updated.authorId,
                    type: 'post_unlisted',
                    title: 'Artikkelen er avpublisert',
                    message: `«${updated.title}» er midlertidig skjult fra forsiden.`,
                    href: '/profil',
                });
                shouldFlushNotifs = true;
            }

            if (shouldFlushNotifs) {
                await flushNotificationsToKV();
            }
        }

        revalidatePath('/');
        revalidatePath(`/posts/${updated.slug}`);
        revalidatePath(`/skribent/${updated.authorId}`);
        if (updated.replyTo?.slug) revalidatePath(`/posts/${updated.replyTo.slug}`);
        revalidatePath('/category/[slug]', 'page');
        return NextResponse.json(updated);
    } catch {
        return NextResponse.json({ error: 'Feil ved oppdatering.' }, { status: 500 });
    }
}
