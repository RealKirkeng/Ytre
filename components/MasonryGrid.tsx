'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { FeaturedCard, StandardCard, AdCard } from './ArticleCard';
import type { Post } from './ArticleCard';

type Item = Post | 'ad';
type ColumnEntry = { item: Item; globalIndex: number };

const GAP_PX = 20;

function estimateItemHeight(item: Item, globalIndex: number): number {
    if (item === 'ad') return 125;

    const post = item;
    if (globalIndex === 0 || globalIndex === 1) {
        const imageHeight = post.image_url ? 208 : 0;
        const base = 100;
        const titleLines = Math.min(4, Math.max(1, Math.ceil((post.title?.length || 20) / 20)));
        const titleHeight = titleLines * 38 + 12;
        const summaryLen = Math.min((post.excerpt || post.content || '').length, 180);
        const summaryLines = Math.min(3, Math.max(1, Math.ceil(summaryLen / 45)));
        const summaryHeight = summaryLines * 22 + 16;
        const footerHeight = post.allowLicensing ? 78 : 52;
        return imageHeight + base + titleHeight + summaryHeight + footerHeight;
    }

    const imageHeight = post.image_url ? 160 : 0;
    const base = 80;
    const titleLines = Math.min(2, Math.max(1, Math.ceil((post.title?.length || 15) / 28)));
    const titleHeight = titleLines * 25 + 8;
    const summaryLen = Math.min((post.excerpt || post.content || '').length, 100);
    const summaryLines = Math.min(2, Math.max(1, Math.ceil(summaryLen / 45)));
    const summaryHeight = summaryLines * 22 + 16;
    const footerHeight = 44;
    return imageHeight + base + titleHeight + summaryHeight + footerHeight;
}

function renderCard(item: Item, globalIndex: number) {
    if (item === 'ad') return <AdCard key={`ad-${globalIndex}`} />;
    const post = item;
    if (globalIndex === 0 || globalIndex === 1) {
        return <FeaturedCard key={post.id} post={post} index={globalIndex} />;
    }
    return <StandardCard key={post.id} post={post} index={globalIndex} />;
}

export function MasonryGrid({
    posts,
    initialColumns = 3,
    pageSize = 15,
    batchSize = 12,
}: {
    posts: Post[];
    initialColumns?: 1 | 2 | 3;
    pageSize?: number;
    batchSize?: number;
}) {
    const [columnCount, setColumnCount] = useState<1 | 2 | 3>(initialColumns);
    const [visibleCount, setVisibleCount] = useState<number>(pageSize);
    const sentinelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setVisibleCount(pageSize);
    }, [posts, pageSize]);

    useEffect(() => {
        const mqDesktop = window.matchMedia('(min-width: 1024px)');
        const mqTablet = window.matchMedia('(min-width: 640px)');

        const update = () => {
            const next: 1 | 2 | 3 = mqDesktop.matches ? 3 : mqTablet.matches ? 2 : 1;
            setColumnCount(prev => (prev === next ? prev : next));
        };

        update();
        mqDesktop.addEventListener('change', update);
        mqTablet.addEventListener('change', update);

        return () => {
            mqDesktop.removeEventListener('change', update);
            mqTablet.removeEventListener('change', update);
        };
    }, []);

    const visiblePosts = useMemo(() => posts.slice(0, visibleCount), [posts, visibleCount]);
    const remaining = Math.max(0, posts.length - visiblePosts.length);

    useEffect(() => {
        if (remaining <= 0) return;
        if (typeof IntersectionObserver === 'undefined') {
            setVisibleCount(posts.length);
            return;
        }
        const el = sentinelRef.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                observer.disconnect();
                setVisibleCount(c => Math.min(posts.length, c + batchSize));
            },
            { rootMargin: '500px 0px', threshold: 0 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [remaining, visibleCount, batchSize, posts.length]);

    // Build a single flat list of items interspersed with ads.
    // Organic distribution: first ad after 4 posts, then roughly every 7-9 posts.
    const items = useMemo<Item[]>(() => {
        const list: Item[] = [];
        let nextAdIndex = 4;

        visiblePosts.forEach((p, i) => {
            if (i === nextAdIndex) {
                list.push('ad');
                const step = 7 + (i % 3);
                nextAdIndex += step;
            }
            list.push(p);
        });

        return list;
    }, [visiblePosts]);

    const columns = useMemo<ColumnEntry[][]>(() => {
        if (columnCount === 1) return [];

        const cols: ColumnEntry[][] = Array.from({ length: columnCount }, () => []);
        const colHeights = new Array<number>(columnCount).fill(0);

        items.forEach((item, globalIndex) => {
            let targetCol = 0;
            if (globalIndex < columnCount) {
                // Keep the top row aligned left-to-right in chronological order.
                targetCol = globalIndex;
            } else {
                let minHeight = colHeights[0];
                for (let c = 1; c < columnCount; c++) {
                    if (colHeights[c] < minHeight) {
                        minHeight = colHeights[c];
                        targetCol = c;
                    }
                }
            }

            cols[targetCol].push({ item, globalIndex });
            colHeights[targetCol] += estimateItemHeight(item, globalIndex) + GAP_PX;
        });

        return cols;
    }, [items, columnCount]);

    if (!posts.length) {
        return (
            <div className="text-center py-24">
                <div className="text-5xl mb-4">📭</div>
                <p className="font-display text-xl font-bold text-ink mb-1">Ingen innlegg ennå</p>
                <p className="text-ink-300 text-sm">Bli den første til å publisere!</p>
            </div>
        );
    }

    const sentinel = remaining > 0 ? (
        <div
            ref={sentinelRef}
            aria-live="polite"
            className="mt-8 py-4 flex items-center justify-center gap-2 text-xs text-ink-300"
        >
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Laster flere artikler...</span>
        </div>
    ) : null;

    // Mobile single column: zero packing overhead, natural chronological scrolling.
    if (columnCount === 1) {
        return (
            <>
                <div className="flex flex-col gap-4">
                    {items.map((item, i) => renderCard(item, i))}
                </div>
                {sentinel}
            </>
        );
    }

    // Tablet (2 cols) / Desktop (3 cols): shortest-column fluid masonry, single DOM mount.
    return (
        <>
            <div className={columnCount === 3 ? 'grid grid-cols-3 gap-5 items-start' : 'grid grid-cols-2 gap-5 items-start'}>
                {columns.map((col, colIdx) => (
                    <div key={colIdx} className="flex flex-col gap-5 min-w-0">
                        {col.map(({ item, globalIndex }) => renderCard(item, globalIndex))}
                    </div>
                ))}
            </div>
            {sentinel}
        </>
    );
}
