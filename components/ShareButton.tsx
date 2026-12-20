'use client';

import { useState } from 'react';
import { Share2, Check } from 'lucide-react';

export function ShareButton({ title }: { title: string }) {
    const [copied, setCopied] = useState(false);

    const handleShare = async () => {
        const url = window.location.href;
        if (typeof navigator !== 'undefined' && navigator.share) {
            try {
                await navigator.share({ title, url });
                return;
            } catch {
                // User cancelled or share failed — fall through to copy only if unsupported
                return;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Fallback for older browsers
            const input = document.createElement('input');
            input.value = url;
            document.body.appendChild(input);
            input.select();
            document.execCommand('copy');
            document.body.removeChild(input);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    return (
        <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-sand-dark/40 bg-white text-xs font-medium text-ink-400 hover:text-ink hover:border-sand-dark transition-colors shadow-sm cursor-pointer"
            title="Del artikkel"
        >
            {copied ? (
                <>
                    <Check className="w-3.5 h-3.5 text-green-600" />
                    <span className="text-green-700">Kopiert!</span>
                </>
            ) : (
                <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Del</span>
                </>
            )}
        </button>
    );
}
