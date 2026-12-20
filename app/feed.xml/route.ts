import { NextRequest, NextResponse } from 'next/server';
import { getEnrichedPosts, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { MOCK_POSTS } from '@/lib/mock-posts';
import { CATEGORY_LABEL } from '@/lib/constants';
import { stripMarkdown } from '@/lib/text-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

export async function GET(req: NextRequest) {
    await syncStoreFromKV();
    const onlyLicensing = req.nextUrl.searchParams.get('lisens') === '1';
    const category = req.nextUrl.searchParams.get('category')?.trim() || '';
    const baseUrl = 'https://ytre.no';

    const realPosts = getEnrichedPosts({ category: category || undefined });
    const showMock = getSettings().showMockPosts !== false;
    const seenSlugs = new Set<string>();
    const combined: any[] = [];

    for (const p of realPosts) {
        seenSlugs.add(p.slug);
        combined.push(p);
    }
    if (showMock) {
        for (const mp of MOCK_POSTS) {
            if (category && mp.category !== category) continue;
            if (seenSlugs.has(mp.slug)) continue;
            seenSlugs.add(mp.slug);
            combined.push(mp);
        }
    }

    const filtered = onlyLicensing ? combined.filter(p => Boolean(p.allowLicensing)) : combined;
    filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const items = filtered.slice(0, 50);

    const feedTitle = onlyLicensing ? 'Ytre - Lisensierbare artikler' : 'Ytre - Siste debattinnlegg';
    const feedDesc = onlyLicensing
        ? 'Artikler fra Ytre med aktivert medielisensiering for viderepublisering.'
        : 'Norges nye plattform for unge stemmer under 30. Siste kronikker og tilsvar.';
    const selfUrl = `${baseUrl}/feed.xml${onlyLicensing ? '?lisens=1' : category ? `?category=${encodeURIComponent(category)}` : ''}`;

    const itemsXml = items
        .map(p => {
            const url = `${baseUrl}/posts/${encodeURIComponent(p.slug)}`;
            const author = p.profiles?.username || p.authorName || 'Anonym';
            const catLabel = CATEGORY_LABEL[p.category] || p.category || 'Debatt';
            const cleaned = stripMarkdown(p.content || '');
            const desc = (p.subtitle ? `${p.subtitle} ` : '') + cleaned.slice(0, 260) + (cleaned.length > 260 ? '...' : '');
            const pubDate = new Date(p.created_at || Date.now()).toUTCString();
            return `    <item>
      <title>${escapeXml(p.title || 'Uten tittel')}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <dc:creator>${escapeXml(author)}</dc:creator>
      <category>${escapeXml(catLabel)}</category>
      <description>${escapeXml(desc.trim())}</description>
    </item>`;
        })
        .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${baseUrl}</link>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(feedDesc)}</description>
    <language>nb</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml}
  </channel>
</rss>`;

    return new NextResponse(xml, {
        status: 200,
        headers: {
            'Content-Type': 'application/rss+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
        },
    });
}
