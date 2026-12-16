import { Button } from '@/components/atoms/button';
import {
  RECRUITER_PERSONAS,
  type RecruiterPersonaId,
} from '@/config/recruiter-personas';
import { cn } from '@/utils/cn';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

const RANDOM_SELECTION = 'random';

type RecruiterSelection = RecruiterPersonaId | typeof RANDOM_SELECTION;

function pickRandomPersonaId(): RecruiterPersonaId {
  const index = Math.floor(Math.random() * RECRUITER_PERSONAS.length);
  return RECRUITER_PERSONAS[index].id;
}

interface RecruiterSelectPageProps {
  onStart: (id: RecruiterPersonaId) => void;
}

/**
 * Full page where the candidate picks who will run the interview.
 * Nothing is selected until they click a card, so the start button stays
 * disabled, with a line under it that says why.
 */
export function RecruiterSelectPage({ onStart }: RecruiterSelectPageProps) {
  const { t } = useTranslation('app');
  const titleId = useId();
  const startHintId = useId();
  const [selectedId, setSelectedId] = useState<RecruiterSelection | null>(null);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col bg-surface px-6 py-8 text-left">
      <h1 className="text-2xl font-bold text-text">{t('simulations.title')}</h1>
      <p className="mt-1 text-text-weak">{t('simulations.description')}</p>
      <h2 id={titleId} className="mt-8 text-xl font-semibold text-text">
        {t('recruiter.personas.title')}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-text-weak">
        {t('recruiter.personas.hint')}
      </p>

      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="mt-6 flex w-full flex-col gap-6"
      >
        <div className="grid w-full gap-4 md:grid-cols-3">
          {RECRUITER_PERSONAS.map((persona) => {
            const selected = selectedId === persona.id;
            return (
              <label
                key={persona.id}
                aria-label={persona.name}
                className={cn(
                  'cursor-pointer rounded-card border p-4 text-left',
                  'focus-within:ring-accent focus-within:ring-2',
                  selected
                    ? 'border-accent bg-accent-weaker shadow-[inset_0_0_0_1px_var(--color-accent)]'
                    : 'border-border bg-background hover:bg-surface-hover',
                )}
              >
                <input
                  type="radio"
                  name="recruiter-persona"
                  className="sr-only"
                  value={persona.id}
                  checked={selected}
                  onChange={() => setSelectedId(persona.id)}
                />
                <span className="flex flex-wrap items-baseline gap-2">
                  <span className="text-lg font-semibold text-text">
                    {persona.name}
                  </span>
                  <span className="text-xs uppercase tracking-wide text-text-weak">
                    {t(persona.levelKey)}
                  </span>
                </span>
                <span className="mt-2 block text-sm text-text">
                  {t(persona.roleKey)}
                </span>
                <span className="mt-2 block text-sm text-text-weak">
                  {t(persona.descriptionKey)}
                </span>
              </label>
            );
          })}
        </div>
        <div aria-hidden="true" className="bg-border h-px w-full" />
        <div className="grid w-full md:grid-cols-3">
          <label
            aria-label={t('recruiter.personas.random.name')}
            className={cn(
              'cursor-pointer rounded-card border p-4 text-left md:col-start-2',
              'focus-within:ring-accent focus-within:ring-2',
              selectedId === RANDOM_SELECTION
                ? 'border-accent bg-accent-weaker shadow-[inset_0_0_0_1px_var(--color-accent)]'
                : 'border-border bg-background hover:bg-surface-hover',
            )}
          >
            <input
              type="radio"
              name="recruiter-persona"
              className="sr-only"
              value={RANDOM_SELECTION}
              checked={selectedId === RANDOM_SELECTION}
              onChange={() => setSelectedId(RANDOM_SELECTION)}
            />
            <span className="flex flex-wrap items-baseline gap-2">
              <span className="text-lg font-semibold text-text">
                {t('recruiter.personas.random.name')}
              </span>
              <span className="text-xs uppercase tracking-wide text-text-weak">
                {t('recruiter.personas.levels.random')}
              </span>
            </span>
            <span className="mt-2 block text-sm text-text">
              {t('recruiter.personas.random.role')}
            </span>
            <span className="mt-2 block text-sm text-text-weak">
              {t('recruiter.personas.random.description')}
            </span>
          </label>
        </div>
      </div>

      <div className="mt-8 flex flex-col items-center gap-2">
        <Button
          type="button"
          variant="contained"
          color="accent"
          disabled={selectedId === null}
          aria-describedby={selectedId === null ? startHintId : undefined}
          onClick={() => {
            if (!selectedId) return;
            onStart(
              selectedId === RANDOM_SELECTION
                ? pickRandomPersonaId()
                : selectedId,
            );
          }}
        >
          {t('recruiter.personas.confirm')}
        </Button>
        {/* Visible, not only read: a greyed button alone does not say why. */}
        {selectedId === null ? (
          <p
            id={startHintId}
            className="text-body-s text-text-weaker text-center"
          >
            {t('recruiter.personas.startHint')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default RecruiterSelectPage;
