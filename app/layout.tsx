import type { Metadata, Viewport } from 'next';
import { Inter, Outfit, Open_Sans, Atkinson_Hyperlegible, Comic_Neue } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Providers } from '@/components/Providers';
import { Suspense } from 'react';
import { getSession } from '@/lib/local-auth.server';
import { getSettings } from '@/lib/local-store.server';
import { PageTransition } from '@/components/PageTransition';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit', display: 'swap' });
const openSans = Open_Sans({ subsets: ['latin'], variable: '--font-opensans', display: 'swap', preload: false });
const atkinson = Atkinson_Hyperlegible({ weight: ['400', '700'], subsets: ['latin'], variable: '--font-atkinson', display: 'swap', preload: false });
const comicNeue = Comic_Neue({ weight: ['400', '700'], subsets: ['latin'], variable: '--font-comic', display: 'swap', preload: false });

export const metadata: Metadata = {
    metadataBase: new URL('https://ytre.no'),
    title: {
        template: '%s | Ytre',
        default: 'Ytre | Din stemme, din debatt',
    },
    description: 'Norges nye plattform for unge stemmer under 30. Publiser kronikker, delta i samfunnsdebatten og del dine perspektiver trygt og fritt.',
    keywords: ['debatt', 'ytringsfrihet', 'unge meninger', 'Norge', 'kronikk', 'samfunnsdebatt', 'politikk', 'meninger', 'Ytre'],
    openGraph: {
        type: 'website',
        locale: 'nb_NO',
        url: 'https://ytre.no',
        siteName: 'Ytre',
        title: 'Ytre | Din stemme, din debatt',
        description: 'Norges nye debattplattform for unge stemmer. Les, skriv, engasjer deg.',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Ytre | Din stemme, din debatt',
        description: 'Bli med i Norges nye debattplattform for unge.',
    },
    alternates: {
        types: {
            'application/rss+xml': [{ url: '/feed.xml', title: 'Ytre RSS-feed' }],
        },
    },
    robots: {
        index: true,
        follow: true,
        googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1,
        },
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#FDFBFA' },
        { media: '(prefers-color-scheme: dark)', color: '#12100E' },
    ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
    const session = await getSession();
    const settings = getSettings();
    const themeClass = session?.theme ? `theme-${session.theme}` : 'theme-original';

    let fontClass = 'font-sans-active'; // default
    let optionalFontVar = '';
    if (session?.font === 'serif') fontClass = 'font-serif-active';
    else if (session?.font === 'opensans') { fontClass = 'font-opensans-active'; optionalFontVar = openSans.variable; }
    else if (session?.font === 'hyperlegible') { fontClass = 'font-hyperlegible-active'; optionalFontVar = atkinson.variable; }
    else if (session?.font === 'comic') { fontClass = 'font-comic-active'; optionalFontVar = comicNeue.variable; }

    return (
        <html lang="nb" className={`${inter.variable} ${outfit.variable} ${optionalFontVar} ${themeClass} ${fontClass}`}>
            <body>
                {/* Animated background orbs — fixed behind everything */}
                <div className="bg-canvas" aria-hidden="true">
                    <div className="orb3" />
                </div>

                <Providers>
                    <div className="page-content">
                        <Suspense>
                            <Navbar initialVideoEnabled={settings.isVideoFeatureEnabled} />
                        </Suspense>
                        <main><PageTransition>{children}</PageTransition></main>
                    </div>
                </Providers>
            </body>
        </html>
    );
}
