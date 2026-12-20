'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { X, SendHorizontal, Loader2, Newspaper } from 'lucide-react';
import type { EditorialArticle } from '@/lib/editorial-export';
import { CATEGORY_LABEL } from '@/lib/constants';

const USE_PRESETS = ['Nettavis', 'Papiravis', 'Nyhetsbrev', 'Debattspalte'];

export function RequestLicenseModal({
    article,
    defaultPublicationName,
    defaultContact,
    onClose,
    onSubmitted,
    showToast,
}: {
    article: EditorialArticle;
    defaultPublicationName: string;
    defaultContact: string;
    onClose: () => void;
    onSubmitted: () => void;
    showToast: (msg: string, isError?: boolean) => void;
}) {
    const [publicationName, setPublicationName] = useState(defaultPublicationName);
    const [intendedUse, setIntendedUse] = useState('Nettavis');
    const [message, setMessage] = useState(
        `Hei ${article.authorName}! Vi synes innlegget ditt «${article.title}» er veldig aktuelt, og ønsker å spørre om tillatelse til å viderepublisere det med full byline og henvisning til Ytre.`
    );
    const [contactInfo, setContactInfo] = useState(defaultContact);
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const res = await fetch('/api/licensing/requests', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    postId: article.id,
                    publicationName: publicationName.trim(),
                    intendedUse: intendedUse.trim(),
                    message: message.trim(),
                    contactInfo: contactInfo.trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data?.error || 'Kunne ikke sende forespørsel.', true);
                return;
            }
            showToast(
                data.notifiedAuthor
                    ? 'Forespørsel sendt! Skribenten har fått varsel i varslingssentralen.'
                    : 'Forespørsel sendt og lagret i oversikten (demoartikkel).'
            );
            onSubmitted();
            onClose();
        } catch {
            showToast('Nettverksfeil. Prøv igjen.', true);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />
            <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl border shadow-2xl p-6 sm:p-7 space-y-5"
                style={{ backgroundColor: 'var(--popover-bg)', borderColor: 'var(--card-border)' }}
            >
                <div className="flex items-start justify-between gap-3 border-b border-sand-dark/25 pb-3.5">
                    <div>
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fjord mb-1">
                            <Newspaper className="w-3.5 h-3.5" />
                            <span>Be om medielisensiering</span>
                        </p>
                        <h2 className="font-display text-xl font-bold text-ink leading-snug">
                            Spør om lov til å låne artikkelen
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-full hover:bg-sand text-ink-300 hover:text-ink"
                        aria-label="Lukk"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Target article summary */}
                <div className="rounded-2xl bg-sand/45 border border-sand-dark/30 p-3.5 space-y-1">
                    <p className="text-[11px] font-semibold text-ink-300">
                        {CATEGORY_LABEL[article.category] || article.category} · av {article.authorName} ·{' '}
                        {new Date(article.createdAt).toLocaleDateString('nb-NO')}
                    </p>
                    <p className="font-display font-bold text-ink text-sm sm:text-base">{article.title}</p>
                    {article.isDemo && (
                        <p className="text-[11px] text-amber-700 pt-1">
                            Merk: Dette er en demoartikkel uten ekte skribentkonto. Forespørselen lagres likevel i portalen for testing.
                        </p>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-ink-400 mb-1.5">
                            Redaksjon / publikasjon
                        </label>
                        <input
                            type="text"
                            value={publicationName}
                            onChange={e => setPublicationName(e.target.value)}
                            required
                            maxLength={100}
                            placeholder="F.eks. Lokalavisen eller Unge Stemmer Magasin"
                            className="input-nordic w-full text-sm"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-ink-400 mb-1.5">
                            Planlagt bruk
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                            {USE_PRESETS.map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setIntendedUse(preset)}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                                        intendedUse === preset
                                            ? 'btn-universal border-transparent'
                                            : 'bg-white border-sand-dark/40 text-ink-400 hover:text-ink'
                                    }`}
                                >
                                    {preset}
                                </button>
                            ))}
                        </div>
                        <input
                            type="text"
                            value={intendedUse}
                            onChange={e => setIntendedUse(e.target.value)}
                            required
                            maxLength={120}
                            placeholder="Beskriv kort publiseringsflate…"
                            className="input-nordic w-full text-sm"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-ink-400 mb-1.5">
                            Melding til skribenten
                        </label>
                        <textarea
                            value={message}
                            onChange={e => setMessage(e.target.value)}
                            required
                            rows={4}
                            maxLength={600}
                            className="input-nordic w-full text-sm resize-none leading-relaxed"
                        />
                        <p className="text-[11px] text-ink-300 mt-1 text-right">{message.length} / 600</p>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-ink-400 mb-1.5">
                            Kontaktinformasjon (valgfritt)
                        </label>
                        <input
                            type="text"
                            value={contactInfo}
                            onChange={e => setContactInfo(e.target.value)}
                            maxLength={120}
                            placeholder="E-post eller telefonnummer"
                            className="input-nordic w-full text-sm"
                        />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 px-5 py-2.5 rounded-xl border border-sand-dark/50 bg-white text-sm font-semibold text-ink-400 hover:text-ink hover:bg-sand/60"
                        >
                            Avbryt
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="btn-universal flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60"
                        >
                            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <SendHorizontal className="w-4 h-4" />}
                            <span>Send forespørsel</span>
                        </button>
                    </div>
                </form>
            </motion.div>
        </div>
    );
}
