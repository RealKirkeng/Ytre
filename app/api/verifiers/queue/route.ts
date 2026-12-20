import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyToken, seedTestUser } from '@/lib/local-auth.server';
import {
    syncStoreFromKV,
    syncPostsFromKV,
    getAllPostsAdmin,
    getPostById,
    getPostBySlug,
    updatePost,
    flushStoreToKV,
    type VerificationVote,
} from '@/lib/local-store.server';
import { checkContent } from '@/lib/moderation';
import {
    syncNotificationsFromKV,
    createNotification,
    flushNotificationsToKV,
} from '@/lib/notifications-store.server';
import { syncEngagementFromKV, getFollowerIds } from '@/lib/engagement-store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REASON_LABELS: Record<string, string> = {
    reklame: 'direkte reklame eller salgspitch',
    personhets: 'personhets eller sjikane',
    hatytring: 'ulovlige hatytringer eller trusler',
    annet: 'brudd på retningslinjene',
};

export async function GET(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    if (!user.isVerifier && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun debattverter og administratorer har tilgang.' }, { status: 403 });
    }

    await syncStoreFromKV();
    const pendingPosts = getAllPostsAdmin().filter(p => p.status === 'pending');

    const items = pendingPosts.map(p => {
        const votes = p.verificationVotes || [];
        const approveCount = votes.filter(v => v.decision === 'approve').length;
        const rejectCount = votes.filter(v => v.decision === 'reject').length;
        const myVote = votes.find(v => v.verifierId === user.id) || null;
        return {
            id: p.id,
            slug: p.slug,
            title: p.title,
            subtitle: p.subtitle,
            content: p.content,
            category: p.category,
            image_url: p.image_url,
            imageCaption: p.imageCaption,
            photographer: p.photographer,
            authorId: p.authorId,
            authorName: p.authorName,
            createdAt: p.createdAt,
            aiDisclosure: p.aiDisclosure,
            moderation: checkContent(p.title, p.content),
            votes,
            approveCount,
            rejectCount,
            myVote,
            isOwnPost: p.authorId === user.id,
            escalatedToAdmin: Boolean(p.escalatedToAdmin),
            escalationReason: p.escalationReason || null,
        };
    });

    const stats = {
        pendingTotal: items.length,
        readyForReview: items.filter(i => !i.myVote && !i.isOwnPost && !i.escalatedToAdmin).length,
        escalatedCount: items.filter(i => i.escalatedToAdmin).length,
        myReviewedCount: items.filter(i => Boolean(i.myVote)).length,
    };

    return NextResponse.json({ items, stats });
}

export async function POST(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    if (!user.isVerifier && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun debattverter og administratorer kan vurdere innlegg.' }, { status: 403 });
    }

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ugyldig data.' }, { status: 400 });
    }

    const postId = typeof body?.postId === 'string' ? body.postId.trim() : '';
    const decision = body?.decision;
    const reason = ['reklame', 'personhets', 'hatytring', 'annet'].includes(body?.reason)
        ? (body.reason as VerificationVote['reason'])
        : undefined;
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : '';

    if (!postId || (decision !== 'approve' && decision !== 'reject')) {
        return NextResponse.json({ error: 'Ugyldig vurdering.' }, { status: 400 });
    }

    await syncPostsFromKV(true);
    const post = getPostById(postId);
    if (!post) return NextResponse.json({ error: 'Fant ikke artikkelen.' }, { status: 404 });
    if (post.status !== 'pending') {
        return NextResponse.json({ error: 'Denne artikkelen er ikke lenger i køen.' }, { status: 400 });
    }
    if (post.authorId === user.id) {
        return NextResponse.json({ error: 'Du kan ikke verifisere ditt eget innlegg.' }, { status: 403 });
    }

    const existingVotes = post.verificationVotes || [];
    if (existingVotes.some(v => v.verifierId === user.id)) {
        return NextResponse.json({ error: 'Du har allerede vurdert dette innlegget.' }, { status: 409 });
    }

    const vote: VerificationVote = {
        verifierId: user.id,
        verifierName: user.name,
        decision,
        ...(decision === 'reject' && reason ? { reason } : {}),
        ...(note ? { note } : {}),
        createdAt: new Date().toISOString(),
    };

    const votes = [...existingVotes, vote];
    const approvals = votes.filter(v => v.decision === 'approve').length;
    const rejections = votes.filter(v => v.decision === 'reject').length;
    const moderation = checkContent(post.title, post.content);
    const hasRiskFlag = !moderation.isClean;

    let outcome: 'recorded' | 'published' | 'rejected' | 'escalated' = 'recorded';
    const updates: Record<string, any> = { verificationVotes: votes };
    let shouldNotify = false;

    if (approvals >= 1 && rejections >= 1) {
        updates.escalatedToAdmin = true;
        updates.escalationReason = 'Uenighet mellom debattverter (krever redaksjonell vurdering)';
        outcome = 'escalated';
    } else if (hasRiskFlag && approvals >= 3 && rejections === 0) {
        updates.escalatedToAdmin = true;
        updates.escalationReason = '3 godkjenninger, men automatisk risikoflagg krever admin-gjennomgang';
        outcome = 'escalated';
    } else if (!hasRiskFlag && approvals >= 3 && rejections === 0) {
        updates.status = 'published';
        updates.escalatedToAdmin = false;
        updates.escalationReason = undefined;
        outcome = 'published';
        shouldNotify = true;
    } else if (rejections >= 2 && approvals === 0) {
        updates.status = 'rejected';
        updates.escalatedToAdmin = false;
        outcome = 'rejected';
        shouldNotify = true;
    }

    const updated = updatePost(postId, updates);
    if (!updated) {
        return NextResponse.json({ error: 'Kunne ikke lagre vurderingen.' }, { status: 500 });
    }

    const ok = await flushStoreToKV();
    if (!ok) {
        return NextResponse.json({ error: 'Kunne ikke synkronisere vurderingen.' }, { status: 503 });
    }

    if (shouldNotify) {
        await syncNotificationsFromKV(true);
        if (outcome === 'published') {
            if (updated.authorId) {
                createNotification({
                    userId: updated.authorId,
                    type: 'post_published',
                    title: 'Artikkelen din er publisert!',
                    message: `«${updated.title}» ble godkjent av 3 debattverter og er nå live på Ytre.`,
                    href: `/posts/${updated.slug}`,
                });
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
                }
            }
            revalidatePath('/');
            revalidatePath(`/posts/${updated.slug}`);
            revalidatePath(`/skribent/${updated.authorId}`);
            revalidatePath('/category/[slug]', 'page');
        } else if (outcome === 'rejected' && updated.authorId) {
            const reasons = Array.from(
                new Set(
                    votes
                        .filter(v => v.decision === 'reject' && v.reason)
                        .map(v => REASON_LABELS[v.reason!] || v.reason!)
                )
            );
            const reasonText = reasons.length ? ` Grunn: ${reasons.join(', ')}.` : '';
            createNotification({
                userId: updated.authorId,
                type: 'post_rejected',
                title: 'Artikkelen ble ikke godkjent',
                message: `«${updated.title}» fikk 2 avvisninger fra debattverter.${reasonText}`,
                href: '/profil',
            });
        }
        await flushNotificationsToKV();
    }

    return NextResponse.json({
        post: updated,
        outcome,
        approvals,
        rejections,
    });
}
