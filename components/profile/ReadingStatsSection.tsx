'use client';

import { useState, useMemo } from 'react';
import {
    Award,
    BookOpen,
    Clock,
    Compass,
    Flame,
    Sparkles,
    Trophy,
    BarChart3,
    Calendar,
} from 'lucide-react';
import {
    computeReadingStats,
    type ReadingPeriod,
    type ReadLogItem,
    type ReadingAchievement,
} from '@/lib/reading-stats';

const PERIODS: Array<{ id: ReadingPeriod; label: string }> = [
    { id: '7d', label: '7 dager' },
    { id: '30d', label: '30 dager' },
    { id: 'year', label: 'I år' },
    { id: 'all', label: 'Totalt' },
];

function AchievementIcon({ icon, unlocked }: { icon: ReadingAchievement['icon']; unlocked: boolean }) {
    const cls = `w-4 h-4 shrink-0 ${unlocked ? 'text-fjord' : 'text-ink-300'}`;
    switch (icon) {
        case 'sparkles':
            return <Sparkles className={cls} />;
        case 'book':
            return <BookOpen className={cls} />;
        case 'trophy':
            return <Trophy className={cls} />;
        case 'compass':
            return <Compass className={cls} />;
        case 'clock':
            return <Clock className={cls} />;
        case 'flame':
        default:
            return <Flame className={cls} />;
    }
}

export function ReadingStatsSection({ readHistory }: { readHistory: ReadLogItem[] }) {
    const [period, setPeriod] = useState<ReadingPeriod>('30d');

    const stats = useMemo(
        () => computeReadingStats(readHistory, period),
        [readHistory, period]
    );

    const unlockedCount = stats.achievements.filter(a => a.unlocked).length;

    return (
        <section className="space-y-5">
            {/* Main reading stats card */}
            <div className="bg-white rounded-3xl border border-sand-dark/40 p-5 sm:p-6 shadow-card space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h2 className="font-display font-bold text-ink text-lg flex items-center gap-2">
                            <Award className="w-5 h-5 text-fjord shrink-0" />
                            <span>Leselyst og prestasjoner</span>
                        </h2>
                        <p className="text-xs text-ink-300 mt-0.5">
                            Se hvor mye du har lest i perioden du velger.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 bg-sand/70 p-1 rounded-xl border border-sand-dark/30 w-fit">
                        {PERIODS.map(p => {
                            const active = period === p.id;
                            return (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setPeriod(p.id)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                        active
                                            ? 'btn-universal shadow-sm'
                                            : 'text-ink-400 hover:text-ink'
                                    }`}
                                >
                                    {p.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Reader level & streak */}
                <div className="rounded-2xl bg-sand/50 border border-sand-dark/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-fjord/10 text-fjord border border-fjord/20">
                                {stats.readerLevel.name}
                            </span>
                            {stats.currentStreakDays > 0 && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                    <Flame className="w-3 h-3" />
                                    {stats.currentStreakDays} {stats.currentStreakDays === 1 ? 'dag' : 'dager'} på rad
                                </span>
                            )}
                        </div>
                        <div className="w-full h-2 rounded-full bg-sand-dark/30 overflow-hidden">
                            <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                    width: `${stats.readerLevel.progressPct}%`,
                                    backgroundColor: 'var(--btn-color)',
                                }}
                            />
                        </div>
                        <p className="text-[11px] text-ink-300 mt-1.5">
                            {stats.readerLevel.nextLevelName && stats.readerLevel.nextTarget
                                ? `${stats.articlesRead} av ${stats.readerLevel.nextTarget} artikler mot nivå «${stats.readerLevel.nextLevelName}»`
                                : 'Du har nådd høyeste lesenivå i denne perioden!'}
                        </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                        <p className="text-lg font-black text-ink">
                            {unlockedCount}/{stats.achievements.length}
                        </p>
                        <p className="text-[11px] text-ink-300">merker låst opp</p>
                    </div>
                </div>

                {/* KPI tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5">
                        <p className="text-2xl font-black text-ink">{stats.articlesRead}</p>
                        <p className="text-[11px] text-ink-300 mt-0.5">Artikler lest</p>
                    </div>
                    <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5">
                        <p className="text-2xl font-black text-ink">{stats.totalMinutes} min</p>
                        <p className="text-[11px] text-ink-300 mt-0.5">Estimert lesetid</p>
                    </div>
                    <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5">
                        <p className="text-2xl font-black text-ink">{stats.totalWords.toLocaleString('nb-NO')}</p>
                        <p className="text-[11px] text-ink-300 mt-0.5">Ord lest</p>
                    </div>
                    <div className="rounded-2xl border border-sand-dark/30 bg-sand/30 p-3.5">
                        <p className="text-2xl font-black text-ink">{stats.activeDays}</p>
                        <p className="text-[11px] text-ink-300 mt-0.5">Aktive dager</p>
                    </div>
                </div>

                {/* Category breakdown */}
                {stats.categoryBreakdown.length > 0 && (
                    <div className="pt-2 space-y-2.5">
                        <p className="text-xs font-bold uppercase tracking-wider text-ink-300 flex items-center gap-1.5">
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>Temaer du har lest mest</span>
                        </p>
                        <div className="space-y-2">
                            {stats.categoryBreakdown.map(cat => (
                                <div key={cat.category} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium text-ink">{cat.label}</span>
                                        <span className="text-ink-300">
                                            {cat.count} {cat.count === 1 ? 'sak' : 'saker'} ({cat.pct}%)
                                        </span>
                                    </div>
                                    <div className="w-full h-1.5 rounded-full bg-sand-dark/30 overflow-hidden">
                                        <div
                                            className="h-full rounded-full transition-all duration-500"
                                            style={{
                                                width: `${cat.pct}%`,
                                                backgroundColor: 'var(--btn-color)',
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {stats.articlesRead === 0 && (
                    <div className="rounded-2xl border border-dashed border-sand-dark/60 bg-sand/30 p-5 text-center">
                        <p className="text-sm font-medium text-ink-400">
                            Ingen registrerte lesinger i denne perioden ennå.
                        </p>
                        <p className="text-xs text-ink-300 mt-1">
                            Åpne en artikkel på Ytre i noen sekunder, så dukker den opp her automatisk.
                        </p>
                    </div>
                )}

                {/* Achievements grid */}
                <div className="pt-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-300 mb-3">
                        Prestasjoner for perioden
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {stats.achievements.map(a => (
                            <div
                                key={a.id}
                                className={`rounded-2xl border p-3.5 transition-all ${
                                    a.unlocked
                                        ? 'bg-fjord/5 border-fjord/30'
                                        : 'bg-sand/25 border-sand-dark/30 opacity-85'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <AchievementIcon icon={a.icon} unlocked={a.unlocked} />
                                        <p className="text-xs font-bold text-ink truncate">{a.title}</p>
                                    </div>
                                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                                        a.unlocked
                                            ? 'bg-green-50 text-green-700 border border-green-200'
                                            : 'bg-sand text-ink-300 border border-sand-dark/40'
                                    }`}>
                                        {a.unlocked ? 'Oppnådd' : `${a.current}/${a.target}`}
                                    </span>
                                </div>
                                <p className="text-[11px] text-ink-300 mb-2">{a.description}</p>
                                <div className="w-full h-1.5 rounded-full bg-sand-dark/30 overflow-hidden">
                                    <div
                                        className="h-full rounded-full transition-all duration-500"
                                        style={{
                                            width: `${a.progressPct}%`,
                                            backgroundColor: a.unlocked ? '#16a34a' : 'var(--btn-color)',
                                        }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Yearly Recap preview foundation */}
            <div className="bg-white rounded-3xl border border-sand-dark/40 p-5 sm:p-6 shadow-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fjord bg-fjord/10 border border-fjord/20 px-2.5 py-0.5 rounded-full">
                                <Calendar className="w-3 h-3" />
                                Kommer årlig
                            </span>
                            <h3 className="font-display font-bold text-ink text-base">
                                Ytre-året {stats.yearSummary.year}
                            </h3>
                        </div>
                        <p className="text-xs sm:text-sm text-ink-400 leading-relaxed max-w-xl">
                            Vi samler inn lesehistorikken din trygt på kontoen din slik at du senere kan få et personlig årsoppsummering-kort ved årsskiftet med dine mest leste temaer og lengste leseserie.
                        </p>
                    </div>
                    <div className="shrink-0 rounded-2xl bg-sand/60 border border-sand-dark/30 px-4 py-3 text-xs space-y-1 min-w-[180px]">
                        <div className="flex justify-between gap-4">
                            <span className="text-ink-300">Lest i {stats.yearSummary.year}</span>
                            <strong className="text-ink">{stats.yearSummary.articlesRead} saker</strong>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-ink-300">Lesetid</span>
                            <strong className="text-ink">{stats.yearSummary.totalMinutes} min</strong>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-ink-300">Kategorier</span>
                            <strong className="text-ink">{stats.yearSummary.uniqueCategories}</strong>
                        </div>
                        {stats.yearSummary.topCategoryLabel && (
                            <div className="flex justify-between gap-4 pt-1 border-t border-sand-dark/25">
                                <span className="text-ink-300">Favoritt</span>
                                <strong className="text-fjord truncate">{stats.yearSummary.topCategoryLabel}</strong>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
