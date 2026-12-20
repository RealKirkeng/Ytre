import { CATEGORY_LABEL } from './constants';

export type ReadingPeriod = '7d' | '30d' | 'year' | 'all';

export interface ReadLogItem {
    postId: string;
    slug: string;
    title: string;
    category: string;
    authorId: string;
    authorName: string;
    wordCount: number;
    readingMinutes: number;
    readAt: string;
}

export interface ReadingAchievement {
    id: string;
    title: string;
    description: string;
    current: number;
    target: number;
    unlocked: boolean;
    progressPct: number;
    icon: 'sparkles' | 'book' | 'trophy' | 'compass' | 'clock' | 'flame';
}

export interface CategoryStat {
    category: string;
    label: string;
    count: number;
    pct: number;
}

export interface ReadingStatsSummary {
    period: ReadingPeriod;
    articlesRead: number;
    totalMinutes: number;
    totalWords: number;
    uniqueCategories: number;
    uniqueAuthors: number;
    activeDays: number;
    topCategory: CategoryStat | null;
    categoryBreakdown: CategoryStat[];
    currentStreakDays: number;
    longestStreakDays: number;
    readerLevel: {
        name: string;
        nextLevelName: string | null;
        nextTarget: number | null;
        progressPct: number;
    };
    achievements: ReadingAchievement[];
    yearSummary: {
        year: number;
        articlesRead: number;
        totalMinutes: number;
        totalWords: number;
        uniqueCategories: number;
        topCategoryLabel: string | null;
    };
}

function osloDayKey(d: Date): string {
    try {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(d);
    } catch {
        return d.toISOString().slice(0, 10);
    }
}

function addDays(dayKey: string, delta: number): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
    return dt.toISOString().slice(0, 10);
}

function computeStreaks(history: ReadLogItem[], now: Date): { current: number; longest: number } {
    if (history.length === 0) return { current: 0, longest: 0 };
    const daySet = new Set(history.map(item => osloDayKey(new Date(item.readAt))));
    const days = Array.from(daySet).sort();

    let longest = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
        if (addDays(days[i - 1], 1) === days[i]) {
            run += 1;
            if (run > longest) longest = run;
        } else {
            run = 1;
        }
    }

    const today = osloDayKey(now);
    const yesterday = addDays(today, -1);
    let current = 0;
    if (daySet.has(today) || daySet.has(yesterday)) {
        let cursor = daySet.has(today) ? today : yesterday;
        while (daySet.has(cursor)) {
            current += 1;
            cursor = addDays(cursor, -1);
        }
    }

    return { current, longest };
}

function dedupeUniquePosts(entries: ReadLogItem[]): ReadLogItem[] {
    const seen = new Set<string>();
    const out: ReadLogItem[] = [];
    for (const item of entries) {
        const key = item.postId || item.slug;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }
    return out;
}

function aggregateCategories(items: ReadLogItem[]): CategoryStat[] {
    if (items.length === 0) return [];
    const counts = new Map<string, number>();
    for (const item of items) {
        const cat = item.category || 'society';
        counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([category, count]) => ({
            category,
            label: CATEGORY_LABEL[category] || category,
            count,
            pct: Math.round((count / items.length) * 100),
        }));
}

function getReaderLevel(totalArticles: number) {
    if (totalArticles >= 30) {
        return { name: 'Samfunnsstemme', nextLevelName: null, nextTarget: null, progressPct: 100 };
    }
    if (totalArticles >= 15) {
        return {
            name: 'Debattkjenner',
            nextLevelName: 'Samfunnsstemme',
            nextTarget: 30,
            progressPct: Math.min(100, Math.round(((totalArticles - 15) / 15) * 100)),
        };
    }
    if (totalArticles >= 5) {
        return {
            name: 'Aktiv leser',
            nextLevelName: 'Debattkjenner',
            nextTarget: 15,
            progressPct: Math.min(100, Math.round(((totalArticles - 5) / 10) * 100)),
        };
    }
    return {
        name: 'Nysgjerrig leser',
        nextLevelName: 'Aktiv leser',
        nextTarget: 5,
        progressPct: Math.min(100, Math.round((totalArticles / 5) * 100)),
    };
}

export function computeReadingStats(
    history: ReadLogItem[],
    period: ReadingPeriod,
    now: Date = new Date()
): ReadingStatsSummary {
    const sorted = [...history].sort(
        (a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime()
    );
    const currentYear = Number(osloDayKey(now).slice(0, 4));

    const filtered = sorted.filter(item => {
        const dt = new Date(item.readAt);
        const ageMs = now.getTime() - dt.getTime();
        if (period === '7d') return ageMs <= 7 * 24 * 60 * 60 * 1000;
        if (period === '30d') return ageMs <= 30 * 24 * 60 * 60 * 1000;
        if (period === 'year') return Number(osloDayKey(dt).slice(0, 4)) === currentYear;
        return true;
    });

    const uniquePosts = dedupeUniquePosts(filtered);
    const articlesRead = uniquePosts.length;
    const totalMinutes = uniquePosts.reduce((sum, r) => sum + Math.max(1, r.readingMinutes || 1), 0);
    const totalWords = uniquePosts.reduce((sum, r) => sum + Math.max(0, r.wordCount || 0), 0);
    const uniqueCategories = new Set(uniquePosts.map(r => r.category).filter(Boolean)).size;
    const uniqueAuthors = new Set(uniquePosts.map(r => r.authorId || r.authorName).filter(Boolean)).size;
    const activeDays = new Set(filtered.map(r => osloDayKey(new Date(r.readAt)))).size;

    const categoryBreakdown = aggregateCategories(uniquePosts);
    const topCategory = categoryBreakdown[0] || null;
    const streaks = computeStreaks(sorted, now);

    // Year summary always uses the current calendar year for the future Yearly Recap preview
    const yearEntries = sorted.filter(item => Number(osloDayKey(new Date(item.readAt)).slice(0, 4)) === currentYear);
    const yearUnique = dedupeUniquePosts(yearEntries);
    const yearCats = aggregateCategories(yearUnique);

    const makeAchievement = (
        id: string,
        title: string,
        description: string,
        current: number,
        target: number,
        icon: ReadingAchievement['icon']
    ): ReadingAchievement => ({
        id,
        title,
        description,
        current: Math.min(current, target),
        target,
        unlocked: current >= target,
        progressPct: Math.min(100, Math.round((current / target) * 100)),
        icon,
    });

    const achievements: ReadingAchievement[] = [
        makeAchievement('first_read', 'Første gnist', 'Les din første artikkel', articlesRead, 1, 'sparkles'),
        makeAchievement('bookworm', 'Lesehest', 'Les 5 unike artikler', articlesRead, 5, 'book'),
        makeAchievement('engaged', 'Samfunnsengasjert', 'Les 15 unike artikler', articlesRead, 15, 'trophy'),
        makeAchievement('broad', 'Breddeperspektiv', 'Utforsk 4 ulike kategorier', uniqueCategories, 4, 'compass'),
        makeAchievement('deep_dive', 'Fordypning', 'Bruk minst 30 min på lesing', totalMinutes, 30, 'clock'),
        makeAchievement('steady', 'Fast leser', 'Les på 3 ulike dager', activeDays, 3, 'flame'),
    ];

    return {
        period,
        articlesRead,
        totalMinutes,
        totalWords,
        uniqueCategories,
        uniqueAuthors,
        activeDays,
        topCategory,
        categoryBreakdown,
        currentStreakDays: streaks.current,
        longestStreakDays: streaks.longest,
        readerLevel: getReaderLevel(articlesRead),
        achievements,
        yearSummary: {
            year: currentYear,
            articlesRead: yearUnique.length,
            totalMinutes: yearUnique.reduce((sum, r) => sum + Math.max(1, r.readingMinutes || 1), 0),
            totalWords: yearUnique.reduce((sum, r) => sum + Math.max(0, r.wordCount || 0), 0),
            uniqueCategories: new Set(yearUnique.map(r => r.category).filter(Boolean)).size,
            topCategoryLabel: yearCats[0]?.label || null,
        },
    };
}
