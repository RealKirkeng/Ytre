import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, seedTestUser } from '@/lib/local-auth.server';
import { getEnrichedPosts, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import {
    syncLicensingFromKV,
    getApprovedPostIdsForRequester,
    getLicensingRequestsByRequester,
    getLicensingUsageLogs,
} from '@/lib/licensing-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { stripMarkdown } from '@/lib/text-utils';
import type { EditorialArticle } from '@/lib/editorial-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    await seedTestUser();
    const token = req.cookies.get('auth-token')?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user) {
        return NextResponse.json({ error: 'Du må logge inn.' }, { status: 401 });
    }
    if (!user.isEditorial && !user.isAdmin) {
        return NextResponse.json({ error: 'Kun redaksjonskontoer og administratorer har tilgang.' }, { status: 403 });
    }

    await Promise.all([syncStoreFromKV(), syncLicensingFromKV(true)]);

    const realPosts = getEnrichedPosts();
    const seenSlugs = new Set<string>();
    const combined: Array<{ raw: any; isDemo: boolean }> = [];

    for (const p of realPosts) {
        seenSlugs.add(p.slug);
        combined.push({ raw: p, isDemo: false });
    }
    if (getSettings().showMockPosts !== false) {
        for (const mp of MOCK_POSTS) {
            if (seenSlugs.has(mp.slug)) continue;
            seenSlugs.add(mp.slug);
            combined.push({ raw: mp, isDemo: true });
        }
    }

    const approvedIds = getApprovedPostIdsForRequester(user.id);
    const requests = getLicensingRequestsByRequester(user.id);
    const usageLogs = getLicensingUsageLogs({ requesterId: user.id });

    const articles: EditorialArticle[] = combined.map(({ raw, isDemo }) => {
        const isOpen = Boolean(raw.allowLicensing);
        const isApproved = approvedIds.has(raw.id);
        const accessType: EditorialArticle['accessType'] = isOpen
            ? 'open'
            : isApproved
            ? 'approved_request'
            : 'request_required';

        const cleaned = stripMarkdown(raw.content || '');
        const excerpt = cleaned.slice(0, 220) + (cleaned.length > 220 ? '…' : '');
        const authorName = raw.profiles?.username || raw.authorName || 'Anonym';
        const authorId = raw.authorId || `mock-${authorName}`;

        return {
            id: raw.id,
            slug: raw.slug,
            title: raw.title,
            subtitle: raw.subtitle || undefined,
            // Only expose full raw syndication body when licensed or explicitly approved
            content: accessType === 'request_required' ? '' : (raw.content || ''),
            excerpt,
            category: raw.category,
            createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
            authorId,
            authorName,
            coAuthors: raw.coAuthors || undefined,
            organization: raw.organization || undefined,
            position: raw.position || undefined,
            orgLevel: raw.orgLevel || undefined,
            image_url: raw.image_url || undefined,
            imageCaption: raw.imageCaption || undefined,
            photographer: raw.photographer || undefined,
            regions: raw.regions || undefined,
            audience: raw.audience || undefined,
            angle: raw.angle || undefined,
            readingLevel: raw.readingLevel || undefined,
            sources: raw.sources || undefined,
            allowLicensing: isOpen,
            aiDisclosure: raw.aiDisclosure || undefined,
            view_count: raw.view_count || 0,
            replyTo: raw.replyTo || undefined,
            accessType,
            isDemo,
        };
    });

    const stats = {
        availableCount: articles.filter(a => a.accessType === 'open' || a.accessType === 'approved_request').length,
        openCount: articles.filter(a => a.accessType === 'open').length,
        approvedCount: articles.filter(a => a.accessType === 'approved_request').length,
        requestableCount: articles.filter(a => a.accessType === 'request_required').length,
        pendingRequests: requests.filter(r => r.status === 'pending').length,
        usageCount: usageLogs.length,
    };

    return NextResponse.json({
        articles,
        requests,
        usageLogs,
        stats,
    });
}
