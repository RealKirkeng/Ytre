'use client';

import { FeaturedCard, StandardCard, AdCard } from './ArticleCard';
import type { Post } from './ArticleCard';

export function MasonryGrid({ posts }: { posts: Post[] }) {
    if (!posts.length) {
        return (
            <div className="text-center py-24">
                <div className="text-5xl mb-4">📭</div>
                <p className="font-display text-xl font-bold text-ink mb-1">Ingen innlegg ennå</p>
                <p className="text-ink-300 text-sm">Bli den første til å publisere!</p>
            </div>
        );
    }

    // Build a single flat list of items interspersed with ads.
    // Organic distribution: first ad after 4 posts, then roughly every 7-9 posts.
    type Item = Post | 'ad';
    const items: Item[] = [];
    let nextAdIndex = 4;

    posts.forEach((p, i) => {
        if (i === nextAdIndex) {
            items.push('ad');
            const step = 7 + (i % 3);
            nextAdIndex += step;
        }
        items.push(p);
    });

    // Single responsive grid — avoids mounting every card twice in the DOM.
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
            {items.map((item, i) => {
                if (item === 'ad') return <AdCard key={`ad-${i}`} />;
                const post = item as Post;
                if (i === 0 || i === 1) return <FeaturedCard key={post.id} post={post} index={i} />;
                return <StandardCard key={post.id} post={post} index={i} />;
            })}
        </div>
    );
}
