import {
    CATEGORY_LABEL,
    READING_LEVEL_LABEL,
    ORG_LEVEL_LABEL,
    AUDIENCE_LABEL,
    type AiDisclosure,
    getAiDisclosureMeta,
    formatPhotoCredit,
} from '@/lib/constants';
import { countArticleWords, estimateReadingMinutes } from '@/lib/text-utils';

export interface EditorialArticle {
    id: string;
    slug: string;
    title: string;
    subtitle?: string;
    content: string;
    excerpt: string;
    category: string;
    createdAt: string;
    authorId: string;
    authorName: string;
    coAuthors?: string[];
    organization?: string;
    position?: string;
    orgLevel?: string;
    image_url?: string;
    imageCaption?: string;
    photographer?: string;
    regions?: { level: string; id: string; name: string }[];
    audience?: string[];
    angle?: string;
    readingLevel?: string;
    sources?: string[];
    allowLicensing: boolean;
    aiDisclosure?: AiDisclosure;
    view_count: number;
    replyTo?: {
        postId: string;
        slug: string;
        title: string;
        authorName: string;
        stance?: 'motinnlegg' | 'tilsvar' | 'stotte';
    };
    accessType: 'open' | 'approved_request' | 'request_required';
    isDemo?: boolean;
}

export interface ExtractedMediaItem {
    kind: 'cover' | 'inline';
    src: string;
    caption?: string;
    photographer?: string;
    credit: string;
    alt?: string;
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeYaml(value: string): string {
    return JSON.stringify(value);
}

function formatDateNb(iso: string): string {
    try {
        return new Date(iso).toLocaleDateString('nb-NO', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        });
    } catch {
        return iso;
    }
}

export function buildCanonicalUrl(slug: string): string {
    return `https://ytre.no/posts/${slug}`;
}

export function buildCanonicalTag(slug: string): string {
    return `<link rel="canonical" href="${buildCanonicalUrl(slug)}" />`;
}

export function buildByline(article: EditorialArticle): string {
    const names = [article.authorName, ...(article.coAuthors || []).filter(Boolean)];
    let authorText = names[0] || 'Anonym';
    if (names.length === 2) {
        authorText = `${names[0]} og ${names[1]}`;
    } else if (names.length > 2) {
        authorText = `${names.slice(0, -1).join(', ')} og ${names[names.length - 1]}`;
    }
    const roleParts = [article.position, article.organization].filter(Boolean).join(', ');
    return roleParts ? `${authorText} (${roleParts})` : authorText;
}

export function buildCreditLine(article: EditorialArticle): string {
    const dateStr = formatDateNb(article.createdAt);
    const url = buildCanonicalUrl(article.slug);
    return `Opprinnelig publisert på Ytre (ytre.no) den ${dateStr}. Gjengitt med tillatelse gjennom Ytre Medielisensiering. Originalartikkel: ${url}`;
}

export function extractAllMedia(article: EditorialArticle): ExtractedMediaItem[] {
    const items: ExtractedMediaItem[] = [];

    if (article.image_url) {
        items.push({
            kind: 'cover',
            src: article.image_url,
            caption: article.imageCaption,
            photographer: article.photographer,
            credit: formatPhotoCredit(article.photographer) || 'Ikke oppgitt (sjekk rettigheter før bruk)',
            alt: article.imageCaption || article.title,
        });
    }

    if (article.content) {
        const regex = /:::image:(\{[\s\S]*?\}):::/g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(article.content)) !== null) {
            try {
                const data = JSON.parse(match[1]);
                if (data?.src) {
                    items.push({
                        kind: 'inline',
                        src: data.src,
                        caption: data.caption,
                        photographer: data.photographer,
                        credit: formatPhotoCredit(data.photographer) || 'Ikke oppgitt (sjekk rettigheter før bruk)',
                        alt: data.alt || data.caption || 'Artikkelbilde',
                    });
                }
            } catch {
                // ignore malformed inline image block
            }
        }
    }

    return items;
}

function inlineMarkdownToHtml(text: string): string {
    const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[\s\S]+?\*\*|<u>[\s\S]+?<\/u>|\*[^*\n]+\*)/g;
    let out = '';
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            out += escapeHtml(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (linkMatch) {
            const [, label, href] = linkMatch;
            if (/^https?:\/\//i.test(href)) {
                out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inlineMarkdownToHtml(label)}</a>`;
            } else {
                out += escapeHtml(label);
            }
        } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
            out += `<strong>${inlineMarkdownToHtml(token.slice(2, -2))}</strong>`;
        } else if (token.startsWith('<u>') && token.endsWith('</u>') && token.length > 7) {
            out += `<u>${inlineMarkdownToHtml(token.slice(3, -4))}</u>`;
        } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
            out += `<em>${inlineMarkdownToHtml(token.slice(1, -1))}</em>`;
        } else {
            out += escapeHtml(token);
        }
        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
        out += escapeHtml(text.slice(lastIndex));
    }

    return out;
}

function inlineMarkdownToPlain(text: string): string {
    return text
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
        .replace(/<\/?u>/gi, '')
        .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1');
}

function formatAiSummaryText(ai?: AiDisclosure): string {
    if (!ai || ai.level === 'none') return '';
    const meta = getAiDisclosureMeta(ai.level);
    if (!meta) return '';
    const parts = [`AI-deklarasjon (EU AI Act art. 50): ${meta.label}`, meta.articleNotice];
    if (ai.tool) parts.push(`Verktøy: ${ai.tool}`);
    if (ai.note) parts.push(`Merknad: ${ai.note}`);
    if (ai.humanReviewed) parts.push('Gjennomgått og kvalitetssikret av forfatteren.');
    return parts.join('\n');
}

export function buildPlainTextExport(article: EditorialArticle): string {
    const lines: string[] = [];
    lines.push(article.title);
    if (article.subtitle) {
        lines.push('', article.subtitle);
    }
    lines.push('', `Av: ${buildByline(article)}`);
    lines.push(`Publisert på Ytre: ${formatDateNb(article.createdAt)}`);
    lines.push(`Kategori: ${CATEGORY_LABEL[article.category] || article.category}`);

    if (article.image_url) {
        const credit = formatPhotoCredit(article.photographer);
        const cap = [article.imageCaption, credit].filter(Boolean).join(' · ');
        lines.push(`Forsidebilde: ${cap || article.image_url}`);
    }

    const aiSummary = formatAiSummaryText(article.aiDisclosure);
    if (aiSummary) {
        lines.push('', `[${aiSummary.replace(/\n/g, ' | ')}]`);
    }

    lines.push('', '---', '');

    const blocks = (article.content || '').replace(/\r\n/g, '\n').split(/\n\n+/).filter(Boolean);
    const bodyBlocks: string[] = [];

    for (const block of blocks) {
        const trimmed = block.trim();
        if (!trimmed) continue;

        if (trimmed.startsWith(':::image:') && trimmed.endsWith(':::')) {
            try {
                const data = JSON.parse(trimmed.slice(9, -3));
                const credit = formatPhotoCredit(data.photographer);
                const desc = [data.caption, credit].filter(Boolean).join(' · ');
                bodyBlocks.push(`[Bilde${desc ? `: ${desc}` : ''}]${data.src && !data.src.startsWith('data:') ? ` (${data.src})` : ''}`);
            } catch {
                // ignore malformed block
            }
            continue;
        }

        if (/^---+$/.test(trimmed)) {
            bodyBlocks.push('***');
            continue;
        }

        if (trimmed.startsWith('## ')) {
            bodyBlocks.push(inlineMarkdownToPlain(trimmed.slice(3)).toUpperCase());
            continue;
        }

        if (trimmed.startsWith('### ')) {
            bodyBlocks.push(inlineMarkdownToPlain(trimmed.slice(4)));
            continue;
        }

        const blockLines = trimmed.split('\n').filter(Boolean);
        if (blockLines.every(l => /^>\s?/.test(l))) {
            bodyBlocks.push(blockLines.map(l => `"${inlineMarkdownToPlain(l.replace(/^>\s?/, ''))}"`).join('\n'));
            continue;
        }

        if (blockLines.every(l => /^[-*]\s+/.test(l))) {
            bodyBlocks.push(blockLines.map(l => `- ${inlineMarkdownToPlain(l.replace(/^[-*]\s+/, ''))}`).join('\n'));
            continue;
        }

        if (blockLines.every(l => /^\d+\.\s+/.test(l))) {
            bodyBlocks.push(blockLines.map(l => inlineMarkdownToPlain(l)).join('\n'));
            continue;
        }

        bodyBlocks.push(inlineMarkdownToPlain(trimmed));
    }

    lines.push(bodyBlocks.join('\n\n'));

    if (article.sources && article.sources.length > 0) {
        lines.push('', 'KILDER:');
        article.sources.forEach(s => lines.push(`- ${s}`));
    }

    lines.push('', '---', buildCreditLine(article));
    return lines.join('\n');
}

export function buildHtmlExport(article: EditorialArticle): string {
    const canonicalUrl = buildCanonicalUrl(article.slug);
    const byline = buildByline(article);
    const dateIso = article.createdAt;
    const dateNb = formatDateNb(article.createdAt);
    const coverCredit = formatPhotoCredit(article.photographer);
    const aiMeta = getAiDisclosureMeta(article.aiDisclosure?.level);

    const parts: string[] = [];
    parts.push(`<!-- Kanonisk lenke (anbefalt i <head>): ${buildCanonicalTag(article.slug)} -->`);
    parts.push(`<article data-source="Ytre" data-original-url="${escapeHtml(canonicalUrl)}">`);
    parts.push(`  <header>`);
    parts.push(`    <h1>${escapeHtml(article.title)}</h1>`);
    if (article.subtitle) {
        parts.push(`    <p class="lead">${escapeHtml(article.subtitle)}</p>`);
    }
    parts.push(
        `    <p class="byline">Av ${escapeHtml(byline)} · <time datetime="${escapeHtml(dateIso)}">${escapeHtml(dateNb)}</time> · Opprinnelig publisert på <a href="${escapeHtml(canonicalUrl)}" rel="canonical">Ytre</a></p>`
    );
    parts.push(`  </header>`);

    if (article.image_url) {
        const capParts = [
            article.imageCaption ? escapeHtml(article.imageCaption) : '',
            coverCredit ? `<span class="photo-credit">${escapeHtml(coverCredit)}</span>` : '',
        ].filter(Boolean);
        parts.push(`  <figure>`);
        parts.push(`    <img src="${escapeHtml(article.image_url)}" alt="${escapeHtml(article.imageCaption || article.title)}" />`);
        if (capParts.length > 0) {
            parts.push(`    <figcaption>${capParts.join(' · ')}</figcaption>`);
        }
        parts.push(`  </figure>`);
    }

    if (aiMeta && article.aiDisclosure && article.aiDisclosure.level !== 'none') {
        const extras: string[] = [];
        if (article.aiDisclosure.tool) extras.push(`Verktøy: ${escapeHtml(article.aiDisclosure.tool)}.`);
        if (article.aiDisclosure.note) extras.push(`Merknad: ${escapeHtml(article.aiDisclosure.note)}.`);
        if (article.aiDisclosure.humanReviewed) extras.push('Gjennomgått og kvalitetssikret av forfatteren.');
        parts.push(`  <aside aria-label="AI-deklarasjon">`);
        parts.push(`    <p><strong>AI-deklarasjon (EU AI Act art. 50): ${escapeHtml(aiMeta.label)}.</strong> ${escapeHtml(aiMeta.articleNotice)}${extras.length ? ` ${extras.join(' ')}` : ''}</p>`);
        parts.push(`  </aside>`);
    }

    const blocks = (article.content || '').replace(/\r\n/g, '\n').split(/\n\n+/).filter(Boolean);
    for (const block of blocks) {
        const trimmed = block.trim();
        if (!trimmed) continue;

        if (trimmed.startsWith(':::image:') && trimmed.endsWith(':::')) {
            try {
                const data = JSON.parse(trimmed.slice(9, -3));
                const credit = formatPhotoCredit(data.photographer);
                const capParts = [
                    data.caption ? escapeHtml(data.caption) : '',
                    credit ? `<span class="photo-credit">${escapeHtml(credit)}</span>` : '',
                ].filter(Boolean);
                parts.push(`  <figure>`);
                parts.push(`    <img src="${escapeHtml(data.src || '')}" alt="${escapeHtml(data.alt || data.caption || 'Artikkelbilde')}" />`);
                if (capParts.length > 0) {
                    parts.push(`    <figcaption>${capParts.join(' · ')}</figcaption>`);
                }
                parts.push(`  </figure>`);
            } catch {
                // skip malformed block
            }
            continue;
        }

        if (/^---+$/.test(trimmed)) {
            parts.push(`  <hr />`);
            continue;
        }

        if (trimmed.startsWith('## ')) {
            parts.push(`  <h2>${inlineMarkdownToHtml(trimmed.slice(3))}</h2>`);
            continue;
        }

        if (trimmed.startsWith('### ')) {
            parts.push(`  <h3>${inlineMarkdownToHtml(trimmed.slice(4))}</h3>`);
            continue;
        }

        const blockLines = trimmed.split('\n').filter(Boolean);
        if (blockLines.every(l => /^>\s?/.test(l))) {
            const inner = blockLines.map(l => inlineMarkdownToHtml(l.replace(/^>\s?/, ''))).join('<br />');
            parts.push(`  <blockquote>${inner}</blockquote>`);
            continue;
        }

        if (blockLines.every(l => /^[-*]\s+/.test(l))) {
            parts.push(`  <ul>`);
            blockLines.forEach(l => parts.push(`    <li>${inlineMarkdownToHtml(l.replace(/^[-*]\s+/, ''))}</li>`));
            parts.push(`  </ul>`);
            continue;
        }

        if (blockLines.every(l => /^\d+\.\s+/.test(l))) {
            parts.push(`  <ol>`);
            blockLines.forEach(l => parts.push(`    <li>${inlineMarkdownToHtml(l.replace(/^\d+\.\s+/, ''))}</li>`));
            parts.push(`  </ol>`);
            continue;
        }

        const inner = blockLines.map(l => inlineMarkdownToHtml(l)).join('<br />');
        parts.push(`  <p>${inner}</p>`);
    }

    if (article.sources && article.sources.length > 0) {
        parts.push(`  <section class="sources">`);
        parts.push(`    <h2>Kilder</h2>`);
        parts.push(`    <ul>`);
        article.sources.forEach(s => {
            if (/^https?:\/\//i.test(s.trim())) {
                parts.push(`      <li><a href="${escapeHtml(s.trim())}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.trim())}</a></li>`);
            } else {
                parts.push(`      <li>${escapeHtml(s)}</li>`);
            }
        });
        parts.push(`    </ul>`);
        parts.push(`  </section>`);
    }

    parts.push(`  <footer class="credit">`);
    parts.push(
        `    <p>Opprinnelig publisert på <a href="${escapeHtml(canonicalUrl)}">Ytre (ytre.no)</a> den ${escapeHtml(dateNb)}. Gjengitt med tillatelse gjennom Ytre Medielisensiering.</p>`
    );
    parts.push(`  </footer>`);
    parts.push(`</article>`);

    return parts.join('\n');
}

export function buildMarkdownExport(article: EditorialArticle): string {
    const canonicalUrl = buildCanonicalUrl(article.slug);
    const aiMeta = getAiDisclosureMeta(article.aiDisclosure?.level);
    const frontmatter: string[] = [
        '---',
        `title: ${escapeYaml(article.title)}`,
        ...(article.subtitle ? [`subtitle: ${escapeYaml(article.subtitle)}`] : []),
        `slug: ${escapeYaml(article.slug)}`,
        `canonical_url: ${escapeYaml(canonicalUrl)}`,
        `published_at: ${escapeYaml(article.createdAt)}`,
        `author: ${escapeYaml(article.authorName)}`,
        ...(article.coAuthors?.length ? [`co_authors: ${JSON.stringify(article.coAuthors)}`] : []),
        ...(article.organization ? [`organization: ${escapeYaml(article.organization)}`] : []),
        ...(article.position ? [`position: ${escapeYaml(article.position)}`] : []),
        `category: ${escapeYaml(CATEGORY_LABEL[article.category] || article.category)}`,
        ...(article.photographer ? [`photographer: ${escapeYaml(formatPhotoCredit(article.photographer))}`] : []),
        `ai_disclosure: ${escapeYaml(aiMeta?.label || 'Ingen AI brukt')}`,
        `license: "Ytre Medielisensiering"`,
        '---',
        '',
    ];

    const body = (article.content || '').replace(/:::image:(\{[\s\S]*?\}):::/g, (_m, jsonStr) => {
        try {
            const data = JSON.parse(jsonStr);
            const credit = formatPhotoCredit(data.photographer);
            const caption = [data.caption, credit].filter(Boolean).join(' · ');
            const src = data.src && !data.src.startsWith('data:') ? data.src : 'inline-image';
            return `![${data.alt || data.caption || 'Artikkelbilde'}](${src})${caption ? `\n*${caption}*` : ''}`;
        } catch {
            return '';
        }
    });

    const parts = [frontmatter.join('\n'), body.trim()];

    if (article.sources && article.sources.length > 0) {
        parts.push('\n## Kilder\n' + article.sources.map(s => `- ${s}`).join('\n'));
    }

    parts.push(`\n---\n\n*${buildCreditLine(article)}*`);
    return parts.join('\n');
}

export function buildMetadataJsonExport(article: EditorialArticle): string {
    const wordCount = countArticleWords(article.content || '');
    const readingMinutes = estimateReadingMinutes(wordCount);
    const media = extractAllMedia(article);
    const aiMeta = getAiDisclosureMeta(article.aiDisclosure?.level);

    const payload = {
        schemaVersion: '1.0',
        platform: 'Ytre',
        exportedAt: new Date().toISOString(),
        license: {
            type: article.accessType === 'open' ? 'open_media_license' : 'approved_editorial_request',
            label: article.accessType === 'open' ? 'Ytre Medielisensiering (Åpen)' : 'Ytre Medielisensiering (Godkjent forespørsel)',
            canonicalUrl: buildCanonicalUrl(article.slug),
            canonicalTag: buildCanonicalTag(article.slug),
            requiredCredit: buildCreditLine(article),
            rules: [
                'Byline skal beholdes uendret.',
                'Kreditering og lenke til originalartikkelen på Ytre skal inkluderes.',
                'Fotografkreditering skal vises ved all bruk av bilder.',
                'Meningsinnholdet kan ikke endres uten samtykke fra skribenten.',
            ],
        },
        article: {
            id: article.id,
            slug: article.slug,
            title: article.title,
            subtitle: article.subtitle || null,
            category: {
                id: article.category,
                label: CATEGORY_LABEL[article.category] || article.category,
            },
            publishedAt: article.createdAt,
            wordCount,
            estimatedReadingMinutes: readingMinutes,
            angle: article.angle || null,
            readingLevel: article.readingLevel
                ? { id: article.readingLevel, label: READING_LEVEL_LABEL[article.readingLevel] || article.readingLevel }
                : null,
            regions: article.regions || [],
            audience: (article.audience || []).map(id => ({ id, label: AUDIENCE_LABEL[id] || id })),
            replyTo: article.replyTo || null,
        },
        author: {
            id: article.authorId,
            name: article.authorName,
            coAuthors: article.coAuthors || [],
            byline: buildByline(article),
            organization: article.organization || null,
            position: article.position || null,
            orgLevel: article.orgLevel
                ? { id: article.orgLevel, label: ORG_LEVEL_LABEL[article.orgLevel] || article.orgLevel }
                : null,
        },
        media,
        sources: article.sources || [],
        aiDisclosure: {
            level: article.aiDisclosure?.level || 'none',
            label: aiMeta?.label || 'Ingen AI brukt',
            regulation: 'EU AI Act art. 50',
            tool: article.aiDisclosure?.tool || null,
            note: article.aiDisclosure?.note || null,
            humanReviewed: Boolean(article.aiDisclosure?.humanReviewed),
        },
        content: {
            plainText: buildPlainTextExport(article),
            markdown: buildMarkdownExport(article),
            html: buildHtmlExport(article),
        },
    };

    return JSON.stringify(payload, null, 2);
}
