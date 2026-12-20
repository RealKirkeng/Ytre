export function stripMarkdown(text: string): string {
    if (!text) return '';
    return text
        .replace(/:::image:\{[\s\S]*?\}:::/g, ' ')
        .replace(/^#{1,6}\s+.*$/gm, '')
        .replace(/^>\s?/gm, '')
        .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
        .replace(/__([\s\S]*?)__/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/_([^_\n]+)_/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}
