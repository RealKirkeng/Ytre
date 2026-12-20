export function stripMarkdown(text: string): string {
    if (!text) return '';
    return text
        .replace(/:::image:\{[\s\S]*?\}:::/g, ' ')
        .replace(/^---+$/gm, ' ')
        .replace(/^#{1,6}\s+.*$/gm, '')
        .replace(/^>\s?/gm, '')
        .replace(/^\s*[-*]\s+/gm, '')
        .replace(/^\s*\d+\.\s+/gm, '')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
        .replace(/<\/?u>/gi, '')
        .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
        .replace(/__([\s\S]*?)__/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/_([^_\n]+)_/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

export function countArticleWords(content: string): number {
    if (!content) return 0;
    const plain = content
        .replace(/:::image:\{[\s\S]*?\}:::/g, ' ')
        .replace(/^---+$/gm, ' ')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^>\s?/gm, '')
        .replace(/^\s*[-*]\s+/gm, '')
        .replace(/^\s*\d+\.\s+/gm, '')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
        .replace(/<\/?u>/gi, '')
        .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
        .replace(/__([\s\S]*?)__/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/_([^_\n]+)_/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .trim();
    if (!plain) return 0;
    return plain.split(/\s+/).filter(Boolean).length;
}

export function estimateReadingMinutes(wordCount: number): number {
    if (wordCount <= 0) return 0;
    return Math.max(1, Math.ceil(wordCount / 200));
}
