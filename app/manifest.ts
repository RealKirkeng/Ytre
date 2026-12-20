import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'Ytre - Din stemme, din debatt',
        short_name: 'Ytre',
        description: 'Norges nye plattform for unge stemmer under 30.',
        start_url: '/',
        display: 'standalone',
        background_color: '#F8F5F0',
        theme_color: '#123458',
        lang: 'nb',
        icons: [
            {
                src: '/icon-192.png',
                sizes: '192x192',
                type: 'image/png',
            },
            {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
            },
        ],
    };
}
