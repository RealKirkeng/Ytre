export const CATEGORIES = [
    { id: 'school', label: '📚 Skole' },
    { id: 'politics', label: '🗳️ Politikk' },
    { id: 'mental_health', label: '🧠 Psykisk helse' },
    { id: 'society', label: '🌍 Samfunn' },
    { id: 'environment', label: '🌱 Miljø' },
    { id: 'technology', label: '💻 Teknologi' },
    { id: 'infrastructure', label: '🏗️ Infrastruktur' },
    { id: 'culture', label: '🎭 Kultur' },
    { id: 'economy', label: '💰 Økonomi' },
    { id: 'rights', label: '⚖️ Rettigheter' },
];

export const CATEGORY_LABEL: Record<string, string> = {
    school: 'Skole',
    politics: 'Politikk',
    mental_health: 'Psykisk helse',
    society: 'Samfunn',
    environment: 'Miljø',
    technology: 'Teknologi',
    infrastructure: 'Infrastruktur',
    culture: 'Kultur',
    economy: 'Økonomi',
    rights: 'Rettigheter',
};

export const CATEGORY_ICON: Record<string, string> = {
    school: '📚',
    politics: '🗳️',
    mental_health: '🧠',
    society: '🌍',
    environment: '🌱',
    technology: '💻',
    infrastructure: '🏗️',
    culture: '🎭',
    economy: '💰',
    rights: '⚖️',
};

export const CATEGORY_SLUG: Record<string, string> = {
    school: 'skole',
    politics: 'politikk',
    mental_health: 'psykisk-helse',
    society: 'samfunn',
    environment: 'miljo',
    technology: 'teknologi',
    infrastructure: 'infrastruktur',
    culture: 'kultur',
    economy: 'okonomi',
    rights: 'rettigheter',
};

export const SLUG_TO_DB_CATEGORY: Record<string, string> = {
    'skole': 'school',
    'politikk': 'politics',
    'psykisk-helse': 'mental_health',
    'samfunn': 'society',
    'miljo': 'environment',
    'teknologi': 'technology',
    'infrastruktur': 'infrastructure',
    'kultur': 'culture',
    'okonomi': 'economy',
    'rettigheter': 'rights',
    // English fallbacks
    'school': 'school',
    'politics': 'politics',
    'mental_health': 'mental_health',
    'society': 'society',
    'environment': 'environment',
    'technology': 'technology',
    'infrastructure': 'infrastructure',
    'culture': 'culture',
    'economy': 'economy',
    'rights': 'rights',
};

export const AUDIENCES = [
    { id: 'everyone', label: '👥 Alle' },
    { id: 'students', label: '🎓 Studenter & elever' },
    { id: 'parents', label: '👨‍👩‍👧 Foreldre' },
    { id: 'politicians', label: '🏛️ Politikere' },
    { id: 'professionals', label: '💼 Fagfolk' },
    { id: 'youth', label: '🌟 Ungdom 13–18' },
    { id: 'local', label: '📍 Lokalbefolkning' },
];

export const AUDIENCE_LABEL: Record<string, string> = {
    everyone: 'Alle',
    students: 'Studenter & elever',
    parents: 'Foreldre',
    politicians: 'Politikere',
    professionals: 'Fagfolk',
    youth: 'Ungdom 13–18',
    local: 'Lokalbefolkning',
};

export const PERSPECTIVES = [
    '🟢 For', '🔴 Mot', '⚖️ Nøytral analyse', '🔵 Personlig erfaring',
    '🟡 Kritisk', '🟣 Visjonær', '🟠 Løsningsorientert',
];

export const READING_LEVELS = [
    { id: 'simple', label: '☀️ Enkel – alle kan lese' },
    { id: 'medium', label: '📖 Middels – krever litt kunnskap' },
    { id: 'advanced', label: '🎓 Avansert – faglig dybde' },
];

export const READING_LEVEL_LABEL: Record<string, string> = {
    simple: 'Enkel',
    medium: 'Middels',
    advanced: 'Avansert',
};

export const ORGANIZATION_LEVELS = [
    { id: 'political_party', label: '🗳️ Politisk parti' },
    { id: 'union', label: '🤝 Fagforening' },
    { id: 'interest_group', label: '📣 Interesseorganisasjon' },
    { id: 'business', label: '💼 Næringsliv' },
    { id: 'ethnic_group', label: '🌍 Folkegruppe / Minoritet' },
    { id: 'media', label: '📰 Media' },
    { id: 'other', label: '📌 Annet' },
];

export const ORG_LEVEL_LABEL: Record<string, string> = {
    political_party: 'Politisk parti',
    union: 'Fagforening',
    interest_group: 'Interesseorganisasjon',
    business: 'Næringsliv',
    ethnic_group: 'Folkegruppe / Minoritet',
    media: 'Media',
    other: 'Annet',
};

export type AiDisclosureLevel = 'none' | 'proofread' | 'assisted' | 'generated';

export interface AiDisclosure {
    level: AiDisclosureLevel;
    tool?: string;
    note?: string;
    humanReviewed?: boolean;
}

export interface AiDisclosureOption {
    id: AiDisclosureLevel;
    label: string;
    shortLabel: string;
    description: string;
    articleNotice: string;
    badgeClass: string;
    requiresDisclosure: boolean;
}

export const AI_DISCLOSURE_OPTIONS: AiDisclosureOption[] = [
    {
        id: 'none',
        label: 'Ingen AI brukt',
        shortLabel: 'Uten AI',
        description: 'Teksten er skrevet helt av forfatteren uten bruk av generativ AI.',
        articleNotice: '',
        badgeClass: 'bg-sand text-ink-400 border-sand-dark/40',
        requiresDisclosure: false,
    },
    {
        id: 'proofread',
        label: 'Finpusset med AI',
        shortLabel: 'Finpusset med AI',
        description: 'Egen tekst der AI kun er brukt til språkvask, rettskriving eller struktur.',
        articleNotice: 'Forfatteren opplyser at teksten er skrevet selv, men språklig finpusset eller korrigert med hjelp av kunstig intelligens.',
        badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
        requiresDisclosure: true,
    },
    {
        id: 'assisted',
        label: 'Delvis skrevet med AI',
        shortLabel: 'Delvis med AI',
        description: 'Utkast, ideer eller enkelte avsnitt er laget med AI og redigert av forfatteren.',
        articleNotice: 'Forfatteren opplyser at deler av denne artikkelen er utarbeidet med hjelp av kunstig intelligens og redigert av forfatteren.',
        badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        requiresDisclosure: true,
    },
    {
        id: 'generated',
        label: 'Helt skrevet med AI',
        shortLabel: 'Skrevet med AI',
        description: 'Teksten er hovedsakelig eller fullstendig generert ved bruk av kunstig intelligens.',
        articleNotice: 'Denne artikkelen er hovedsakelig eller fullstendig generert med kunstig intelligens.',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
        requiresDisclosure: true,
    },
];

export function getAiDisclosureMeta(level?: string): AiDisclosureOption | undefined {
    if (!level) return undefined;
    return AI_DISCLOSURE_OPTIONS.find(opt => opt.id === level);
}

export function formatPhotoCredit(photographer?: string): string {
    if (!photographer) return '';
    const clean = photographer.trim().replace(/^foto\s*:\s*/i, '').trim();
    return clean ? `Foto: ${clean}` : '';
}
