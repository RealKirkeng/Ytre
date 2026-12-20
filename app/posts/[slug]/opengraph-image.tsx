import fs from 'fs';
import path from 'path';
import { ImageResponse } from 'next/og';
import { getEnrichedPostBySlug, getSettings, syncStoreFromKV } from '@/lib/local-store.server';
import { getMockPostBySlug } from '@/lib/mock-posts';
import { CATEGORY_LABEL, getAiDisclosureMeta } from '@/lib/constants';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';

export const runtime = 'nodejs';
export const alt = 'Ytre artikkel';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

let cachedLogoDataUri: string | null | undefined;
function getLogoDataUri(): string | null {
    if (cachedLogoDataUri !== undefined) return cachedLogoDataUri;
    try {
        const buf = fs.readFileSync(path.join(process.cwd(), 'public', 'ytre-logo.png'));
        cachedLogoDataUri = `data:image/png;base64,${buf.toString('base64')}`;
    } catch {
        cachedLogoDataUri = null;
    }
    return cachedLogoDataUri;
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    await syncStoreFromKV();
    const local = getEnrichedPostBySlug(slug, false);
    const showMock = getSettings().showMockPosts !== false;
    const mock = !local && showMock ? getMockPostBySlug(slug) : undefined;
    const post: any = local || mock;
    const logoDataUri = getLogoDataUri();

    if (!post) {
        return new ImageResponse(
            (
                <div
                    style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        backgroundColor: '#F8F5F0',
                        padding: '56px',
                        fontFamily: 'sans-serif',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                        {logoDataUri ? (
                            <img src={logoDataUri} width={48} height={48} alt="" style={{ objectFit: 'contain', marginRight: '14px' }} />
                        ) : (
                            <div
                                style={{
                                    width: '48px',
                                    height: '48px',
                                    borderRadius: '999px',
                                    backgroundColor: '#123458',
                                    color: '#FFFFFF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '26px',
                                    fontWeight: 700,
                                    marginRight: '14px',
                                }}
                            >
                                Y
                            </div>
                        )}
                        <div style={{ fontSize: '30px', fontWeight: 700, color: '#1A1612', display: 'flex' }}>Ytre</div>
                    </div>
                    <div style={{ fontSize: '56px', fontWeight: 800, color: '#1A1612', display: 'flex' }}>
                        Din stemme, din debatt
                    </div>
                    <div style={{ fontSize: '24px', color: '#6B645C', display: 'flex' }}>ytre.no</div>
                </div>
            ),
            size
        );
    }

    const title: string = post.title || 'Ytre';
    const subtitle: string = post.subtitle || '';
    const categoryLabel: string = CATEGORY_LABEL[post.category] || post.category || 'Debatt';
    const authorName: string = post.profiles?.username || post.authorName || 'Anonym';
    const orgPart: string = post.organization ? ` (${post.organization})` : '';
    const authorDisplay = `${authorName}${orgPart}`;
    const wordCount = countArticleWords(post.content || '');
    const mins = estimateReadingMinutes(wordCount) || 1;
    const aiMeta = post.aiDisclosure && post.aiDisclosure.level !== 'none'
        ? getAiDisclosureMeta(post.aiDisclosure.level)
        : undefined;

    const titleSize = title.length > 72 ? 42 : title.length > 48 ? 48 : 56;
    const initials = (authorName[0] || 'Y').toUpperCase();

    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    backgroundColor: '#F8F5F0',
                    fontFamily: 'sans-serif',
                }}
            >
                {/* Top brand bar */}
                <div style={{ width: '100%', height: '10px', backgroundColor: '#123458', display: 'flex' }} />

                <div
                    style={{
                        flex: 1,
                        display: 'flex',
                        padding: '44px 52px',
                    }}
                >
                    <div
                        style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            backgroundColor: '#FFFFFF',
                            border: '2px solid #E8E2D9',
                            borderRadius: '28px',
                            padding: '48px 54px',
                        }}
                    >
                        {/* Top row: Brand + Category + AI chip */}
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center' }}>
                                {logoDataUri ? (
                                    <img src={logoDataUri} width={44} height={44} alt="" style={{ objectFit: 'contain', marginRight: '12px' }} />
                                ) : (
                                    <div
                                        style={{
                                            width: '44px',
                                            height: '44px',
                                            borderRadius: '999px',
                                            backgroundColor: '#123458',
                                            color: '#FFFFFF',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: '24px',
                                            fontWeight: 800,
                                            marginRight: '12px',
                                        }}
                                    >
                                        Y
                                    </div>
                                )}
                                <div style={{ fontSize: '26px', fontWeight: 700, color: '#1A1612', display: 'flex' }}>
                                    Ytre
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center' }}>
                                <div
                                    style={{
                                        fontSize: '20px',
                                        fontWeight: 700,
                                        color: '#123458',
                                        backgroundColor: '#EDF2F7',
                                        border: '1px solid #CBD5E1',
                                        borderRadius: '999px',
                                        padding: '8px 20px',
                                        display: 'flex',
                                    }}
                                >
                                    {categoryLabel}
                                </div>
                                {aiMeta && (
                                    <div
                                        style={{
                                            fontSize: '18px',
                                            fontWeight: 700,
                                            color: '#92400E',
                                            backgroundColor: '#FEF3C7',
                                            border: '1px solid #FCD34D',
                                            borderRadius: '999px',
                                            padding: '8px 18px',
                                            marginLeft: '10px',
                                            display: 'flex',
                                        }}
                                    >
                                        {aiMeta.shortLabel}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Middle: Title + subtitle */}
                        <div style={{ display: 'flex', flexDirection: 'column', marginTop: '20px', marginBottom: '20px' }}>
                            <div
                                style={{
                                    fontSize: `${titleSize}px`,
                                    fontWeight: 800,
                                    color: '#1A1612',
                                    lineHeight: 1.15,
                                    display: 'flex',
                                }}
                            >
                                {title.length > 105 ? `${title.slice(0, 102)}...` : title}
                            </div>
                            {subtitle && (
                                <div
                                    style={{
                                        fontSize: '25px',
                                        color: '#6B645C',
                                        lineHeight: 1.35,
                                        marginTop: '16px',
                                        display: 'flex',
                                    }}
                                >
                                    {subtitle.length > 130 ? `${subtitle.slice(0, 127)}...` : subtitle}
                                </div>
                            )}
                        </div>

                        {/* Bottom row: Author + reading time + domain */}
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                borderTop: '2px solid #F2ECE3',
                                paddingTop: '24px',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center' }}>
                                <div
                                    style={{
                                        width: '48px',
                                        height: '48px',
                                        borderRadius: '999px',
                                        backgroundColor: '#123458',
                                        color: '#FFFFFF',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '22px',
                                        fontWeight: 700,
                                        marginRight: '14px',
                                    }}
                                >
                                    {initials}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    <div style={{ fontSize: '22px', fontWeight: 700, color: '#1A1612', display: 'flex' }}>
                                        {authorDisplay}
                                    </div>
                                    <div style={{ fontSize: '18px', color: '#8A8177', display: 'flex', marginTop: '2px' }}>
                                        {`ca. ${mins} min lesing`}
                                    </div>
                                </div>
                            </div>

                            <div style={{ fontSize: '22px', fontWeight: 700, color: '#5B89A8', display: 'flex' }}>
                                ytre.no
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        ),
        size
    );
}
