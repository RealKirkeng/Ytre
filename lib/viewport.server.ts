import { headers } from 'next/headers';

export async function getInitialColumns(): Promise<1 | 2 | 3> {
    const h = await headers();
    const chMobile = h.get('sec-ch-ua-mobile');
    if (chMobile === '?1') return 1;

    const ua = h.get('user-agent') || '';
    if (/iPad|Tablet|PlayBook|Silk|(android(?!.*mobile))/i.test(ua)) return 2;
    if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return 1;
    return 3;
}
