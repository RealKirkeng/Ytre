import type { Post } from '@/components/ArticleCard';

export interface MockAuthorProfile {
    id: string;
    name: string;
    avatarUrl?: string;
    bio?: string;
    headline?: string;
    location?: string;
    organization?: string;
    website?: string;
    createdAt: string;
}

const MOCK_AUTHORS: Record<string, MockAuthorProfile> = {
    martine_e: {
        id: 'mock-martine_e',
        name: 'martine_e',
        headline: 'Elev og skribent',
        location: 'Oslo',
        bio: 'Skriver om skolepolitikk, vurdering og hvordan hverdagen faktisk oppleves fra klasserommet.',
        createdAt: '2026-01-12T10:00:00.000Z',
    },
    oskarl: {
        id: 'mock-oskarl',
        name: 'oskarl',
        headline: 'Student',
        location: 'Viken',
        bio: 'Opptatt av unges psykiske helse, skjermkultur og hvordan vi snakker om vanskelige temaer.',
        createdAt: '2026-01-15T12:00:00.000Z',
    },
    sofiak: {
        id: 'mock-sofiak',
        name: 'sofiak',
        headline: 'Samfunnsengasjert debattant',
        location: 'Oslo',
        bio: 'Skriver om demokrati, medbestemmelse og hvorfor flere unge stemmer trengs i norsk politikk.',
        createdAt: '2026-01-18T09:00:00.000Z',
    },
    erikb: {
        id: 'mock-erikb',
        name: 'erikb',
        headline: 'Klima- og samfunnsskribent',
        location: 'Innlandet',
        bio: 'Tar for seg klima, fremtidstro og hvordan vi kan gå fra bekymring til praktisk handling.',
        createdAt: '2026-01-20T14:00:00.000Z',
    },
    lindam: {
        id: 'mock-lindam',
        name: 'lindam',
        headline: 'Ungdomsskoleelev',
        location: 'Vestland',
        bio: 'Skriver om læringsglede, leksefri skole og en bedre balanse mellom skole og fritid.',
        createdAt: '2026-01-22T08:00:00.000Z',
    },
    akselh: {
        id: 'mock-akselh',
        name: 'akselh',
        headline: 'Statsvitenskapsstudent',
        location: 'Agder',
        bio: 'Utforsker politisk deltakelse blant unge og hvorfor debatten ofte foregår utenfor partiene.',
        createdAt: '2026-01-25T16:00:00.000Z',
    },
    tobiasr: {
        id: 'mock-tobiasr',
        name: 'tobiasr',
        headline: 'Lærling og skribent',
        location: 'Rogaland',
        bio: 'Skriver ærlig om ensomhet, vennskap og forventninger til unge menn i dagens samfunn.',
        createdAt: '2026-01-27T11:00:00.000Z',
    },
    idah: {
        id: 'mock-idah',
        name: 'idah',
        headline: 'Mediestudent',
        location: 'Troms og Finnmark',
        bio: 'Skriver om sosiale medier, influencer-kultur, kroppspress og digitalt ansvar.',
        createdAt: '2026-01-29T15:00:00.000Z',
    },
};

export const MOCK_POSTS: Post[] = [
    {
        id: '1',
        authorId: 'mock-martine_e',
        title: 'Er karakterer egentlig rettferdige?',
        slug: 'er-karakterer-rettferdige',
        category: 'school',
        created_at: '2026-02-25T14:00:00.000Z',
        flag_count: 0,
        view_count: 247,
        is_featured: true,
        allowLicensing: true,
        image_url: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=800&q=80',
        profiles: { username: 'martine_e' },
        authorName: 'martine_e',
        comment_count: 14,
        regions: [{ level: 'fylke', id: 'oslo', name: 'Oslo' }],
        content: `Karaktersystemet vårt er designet for å måle kunnskap, men gjør det egentlig det? Mange elever opplever at karakterer er mer et mål på memoreringsevne enn faktisk forståelse.

I en verden der kreativitet og kritisk tenkning stadig blir viktigere, bør vi spørre oss: er tallkarakterer utdatert?

Studier viser at karakterpress fører til økt stress og angst blant unge. Saken er satt på dagsorden av flere skolepolitikere, men lite har endret seg de siste ti årene.

## Hva sier forskningen?

Forskning på alternativ vurdering viser lovende resultater. Skoler som har innført mappevurdering rapporterer om mer engasjerte elever og bedre læringsutbytte på lengre sikt.

## Hva kan vi gjøre?

Det handler ikke nødvendigvis om å fjerne karakterer helt, men om å supplere dem med mer meningsfull tilbakemelding som faktisk hjelper elevene videre.`,
    },
    {
        id: '2',
        authorId: 'mock-oskarl',
        title: 'Ungdommens psykiske helse i sosiale mediers tid',
        slug: 'psykisk-helse-sosiale-medier',
        category: 'mental_health',
        created_at: '2026-02-25T12:00:00.000Z',
        flag_count: 0,
        view_count: 189,
        is_featured: true,
        image_url: 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=800&q=80',
        profiles: { username: 'oskarl' },
        authorName: 'oskarl',
        comment_count: 28,
        regions: [{ level: 'fylke', id: 'viken', name: 'Viken' }],
        content: `Vi bruker i snitt over 4 timer daglig på sosiale medier. Hva gjør dette med psyken vår?

Forskning peker på sammenhenger mellom høyt forbruk av visuelle plattformer og økt risiko for nedstemthet, sammenligningspress og søvnproblemer blant unge.

## Den doble naturen

Sosiale medier er verken bare godt eller bare vondt. For mange gir de tilhørighet, fellesskap og en stemme de ikke finner andre steder. Samtidig er algoritmene laget for å holde oss igjen så lenge som mulig.

## Hva trenger vi?

Digital kompetanse og ærlige samtaler om hvordan plattformene påvirker oss bør inn i skolen på lik linje med lesing og skriving. Vi trenger verktøy, ikke bare pekefingre.`,
    },
    {
        id: '3',
        authorId: 'mock-sofiak',
        title: 'Bør stemmealderen senkes til 16?',
        slug: 'stemmealer-16',
        category: 'politics',
        created_at: '2026-02-25T10:00:00.000Z',
        flag_count: 0,
        view_count: 134,
        is_featured: false,
        allowLicensing: true,
        image_url: 'https://images.unsplash.com/photo-1540910419892-4a36d2c3266c?w=800&q=80',
        profiles: { username: 'sofiak' },
        authorName: 'sofiak',
        comment_count: 42,
        regions: [{ level: 'fylke', id: 'oslo', name: 'Oslo' }],
        content: `Flere land i Europa har allerede senket stemmealderen til 16 år. Østerrike og Skottland er blant de fremste eksemplene.

16-åringer kan jobbe, betale skatt og blir i stor grad påvirket av beslutninger om skole, kollektivtransport og klima. Likevel har de ikke direkte innflytelse ved valgurnene.

## Argumentene for

Erfaringer viser at førstegangsvelgere som får stemme mens de fortsatt går på videregående, ofte har høyere valgdeltakelse og tar med seg vanen videre inn i voksenlivet.

## Argumentene mot

Motstanderne peker på at modenhet og politisk oversikt varierer i denne alderen, og mener at stemmeretten bør følge myndighetsalderen på 18 år. Debatten fortjener å tas på alvor fra begge sider.`,
    },
    {
        id: '4',
        authorId: 'mock-erikb',
        title: 'Klimaangst: en rasjonell respons?',
        slug: 'klimaangst-rasjonell',
        category: 'society',
        created_at: '2026-02-25T08:00:00.000Z',
        flag_count: 0,
        view_count: 98,
        is_featured: false,
        image_url: 'https://images.unsplash.com/photo-1569163139599-0f4517e36f51?w=800&q=80',
        profiles: { username: 'erikb' },
        authorName: 'erikb',
        comment_count: 9,
        regions: [{ level: 'fylke', id: 'innlandet', name: 'Innlandet' }],
        content: `Stadig flere unge rapporterer om uro og bekymring knyttet til fremtidens klima. Men bør vi egentlig omtale det som en lidelse, eller er det en forståelig reaksjon på alvorlig kunnskap?

Når nyhetsbildet preges av hetebølger, flom og advarsler fra forskere, er det naturlig at generasjonen som skal leve lengst med konsekvensene kjenner på alvoret.

## Fra håpløshet til handling

Forskjellen mellom handlingslammende frykt og konstruktivt engasjement handler ofte om opplevelsen av å kunne påvirke. Når unge føler at deres stemme betyr noe i lokalmiljøet og politikken, blir uroen lettere å bære.

## Et felles ansvar

Vi kan ikke legge hele byrden på unge skuldre. Voksne beslutningstakere må vise at de faktisk tar fremtiden på alvor, slik at håp ikke bare blir et pent ord i taler.`,
    },
    {
        id: '5',
        authorId: 'mock-lindam',
        title: 'Leksefri skole – drøm eller virkelighet?',
        slug: 'leksefri-skole',
        category: 'school',
        created_at: '2026-02-25T06:00:00.000Z',
        flag_count: 0,
        view_count: 71,
        is_featured: false,
        profiles: { username: 'lindam' },
        authorName: 'lindam',
        comment_count: 7,
        regions: [{ level: 'fylke', id: 'vestland', name: 'Vestland' }],
        content: `Færre lekser er allerede vedtatt i flere norske kommuner, og debatten dukker opp igjen hvert eneste skoleår. Spørsmålet er om lekser faktisk gjør oss flinkere, eller om de først og fremst skaper større forskjeller.

Elever kommer hjem til svært ulike forutsetninger. Noen har rolige arbeidsplasser og foreldre som kan hjelpe til med matte og norsk, mens andre må klare alt helt på egen hånd.

## Hva sier erfaringene?

Skoler som har prøvd heldagsskole eller reduserte lekser forteller at flere elever deltar aktivt i timene, og at konflikter rundt kjøkkenbordet hjemme blir færre.

## Kvalitet framfor mengde

Kanskje trenger vi ikke et absolutt forbud mot alt hjemmearbeid, men tydeligere krav til at oppgavene skal gi reell læring – ikke bare fylle ettermiddagene.`,
    },
    {
        id: '6',
        authorId: 'mock-akselh',
        title: 'Gen Z og politisk apati – myte eller realitet?',
        slug: 'gen-z-politisk-apati',
        category: 'politics',
        created_at: '2026-02-25T04:00:00.000Z',
        flag_count: 0,
        view_count: 155,
        is_featured: false,
        allowLicensing: true,
        profiles: { username: 'akselh' },
        authorName: 'akselh',
        comment_count: 17,
        regions: [{ level: 'fylke', id: 'agder', name: 'Agder' }],
        content: `Valgdeltakelsen blant de aller yngste har ofte vært lavere enn blant eldre velgergrupper. Likevel blir det for enkelt å stemple en hel generasjon som uinteressert i politikk.

Engasjementet ser bare annerledes ut enn før. Mange unge bryr seg dypt om enkeltsaker som boligpriser, skole, likestilling og ytringsfrihet, og diskuterer dem hver dag i digitale fellesskap.

## Avstanden til partipolitikken

Når partier oppleves som tungrodde eller fjerne fra unges hverdag, finner engasjementet nye veier. Nettopp derfor er åpne, lavterskel debattarenaer så viktige.

## Hvordan snur vi trenden?

Politiske miljøer må slutte å snakke om unge som «fremtidens velgere» og heller invitere dem inn som medborgere akkurat nå.`,
    },
    {
        id: '7',
        authorId: 'mock-tobiasr',
        title: 'Ensomhet blant menn: et tabu vi ikke snakker om',
        slug: 'ensomhet-menn-tabu',
        category: 'mental_health',
        created_at: '2026-02-25T02:00:00.000Z',
        flag_count: 0,
        view_count: 213,
        is_featured: false,
        profiles: { username: 'tobiasr' },
        authorName: 'tobiasr',
        comment_count: 33,
        regions: [{ level: 'fylke', id: 'rogaland', name: 'Rogaland' }],
        content: `Statistikk viser at mange gutter og menn i alle aldre opplever ensomhet, men likevel er langt mindre tilbøyelige til å fortelle om det eller be om hjelp.

Vi er blitt flinkere til å snakke åpent om psykisk helse de siste årene, men mange menn føler fortsatt at det forventes at de skal «ta seg sammen» og løse problemene i stillhet.

## Mer enn å bare prate

For mange unge menn bygges nære vennskap gjennom å gjøre ting sammen – trening, spill, arbeid eller frivillighet. Derfor må gode møteplasser romme flere måter å være sosial på.

## Små steg betyr mye

Å sende en ekstra melding til en kompis eller stille et ærlig spørsmål kan gjøre større forskjell enn vi tror. Åpenhet er ikke et tegn på svakhet, men på mot.`,
    },
    {
        id: '8',
        authorId: 'mock-idah',
        title: 'Influencer-kulturen og kropp: hvem har ansvar?',
        slug: 'influencer-kropp-ansvar',
        category: 'society',
        created_at: '2026-02-25T00:00:00.000Z',
        flag_count: 0,
        view_count: 89,
        is_featured: false,
        profiles: { username: 'idah' },
        authorName: 'idah',
        comment_count: 5,
        regions: [{ level: 'fylke', id: 'troms_finnmark', name: 'Troms og Finnmark' }],
        content: `Når profiler med hundretusener av unge følgere reklamerer for skjønnhetsprodukter, dietter eller kosmetiske inngrep, oppstår et viktig spørsmål: hvor går grensen for ytringsfrihet og kommersielt ansvar?

Lovkravet om merking av retusjert reklame var et steg i riktig retning, men virkeligheten i sosiale medier beveger seg langt raskere enn lovverket.

## Mellom rollemodell og merkevare

Mange influencere hevder de bare er vanlige mennesker som deler livet sitt. Men når man lever av å påvirke andres valg og selvbilde, følger det også et ansvar med rekkevidden.

## Bedre medieforståelse

Vi trenger både tydeligere retningslinjer for markedsføring rettet mot unge og mer bevissthet hos oss selv som publikum. Å stille kritiske spørsmål til hva vi ser i feeden, er første steg.`,
    },
];

export function getMockPostBySlug(slug: string): Post | undefined {
    return MOCK_POSTS.find(p => p.slug === slug);
}

export function getMockAuthorProfile(idOrUsername: string): MockAuthorProfile | null {
    const clean = idOrUsername.startsWith('mock-') ? idOrUsername.slice(5) : idOrUsername;
    return MOCK_AUTHORS[clean] ?? null;
}
