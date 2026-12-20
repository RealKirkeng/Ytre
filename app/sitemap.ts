import { MetadataRoute } from 'next';
import { getEnrichedPosts, syncStoreFromKV } from '@/lib/local-store.server';
import { CATEGORY_SLUG } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = 'https://ytre.no';
    await syncStoreFromKV();

    const today = new Date().toISOString().split('T')[0];

    // Static routes
    const routes: MetadataRoute.Sitemap = [
        '',
        '/skriv',
        '/om-oss',
        '/kontakt',
        '/retningslinjer',
        '/medielisensiering',
        '/bli-verifiserer',
        '/juridisk',
        '/personvern',
        '/vilkar',
    ].map((route) => ({
        url: `${baseUrl}${route}`,
        lastModified: today,
        changeFrequency: route === '' ? 'daily' : 'weekly',
        priority: route === '' ? 1.0 : 0.7,
    }));

    // Category routes
    const categoryRoutes: MetadataRoute.Sitemap = Object.values(CATEGORY_SLUG).map((slug) => ({
        url: `${baseUrl}/category/${slug}`,
        lastModified: today,
        changeFrequency: 'daily',
        priority: 0.7,
    }));

    // Dynamic routes (Published Posts)
    const posts = getEnrichedPosts();
    const postRoutes: MetadataRoute.Sitemap = posts.map((post) => ({
        url: `${baseUrl}/posts/${post.slug}`,
        lastModified: post.updatedAt
            ? new Date(post.updatedAt).toISOString().split('T')[0]
            : new Date(post.created_at).toISOString().split('T')[0],
        changeFrequency: 'weekly',
        priority: 0.8,
    }));

    // Public writer profiles for authors with published posts
    const authorIds = Array.from(new Set(posts.map(p => p.authorId).filter(Boolean)));
    const authorRoutes: MetadataRoute.Sitemap = authorIds.map((authorId) => ({
        url: `${baseUrl}/skribent/${encodeURIComponent(authorId)}`,
        lastModified: today,
        changeFrequency: 'weekly',
        priority: 0.6,
    }));

    return [...routes, ...categoryRoutes, ...postRoutes, ...authorRoutes];
}
