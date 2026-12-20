'use client';

import { useEffect } from 'react';

/**
 * Fires a view increment and (for signed-in readers) reading-history
 * log request after spending `delay` milliseconds on the article page.
 */
export function ViewTracker({
    postId,
    slug,
    delay = 3500,
}: {
    postId: string;
    slug?: string;
    delay?: number;
}) {
    useEffect(() => {
        const t = setTimeout(() => {
            fetch('/api/posts/view', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: postId, slug }),
            }).catch(() => { /* silently ignore */ });
        }, delay);
        return () => clearTimeout(t);
    }, [postId, slug, delay]);

    return null;
}
