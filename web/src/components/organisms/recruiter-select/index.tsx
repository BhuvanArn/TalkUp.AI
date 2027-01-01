import { Button } from '@/components/atoms/button';
import { StickyAction } from '@/components/atoms/sticky-action';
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

interface RecruiterCardProps {
  value: RecruiterSelection;
  name: string;
  level: string;
  role: string;
  description: string;
  selected: boolean;
  onSelect: (value: RecruiterSelection) => void;
}

function RecruiterCard({
  value,
  name,
  level,
  role,
  description,
  selected,
  onSelect,
}: RecruiterCardProps) {
  return (
    <label
      aria-label={name}
      className={cn(
        'relative cursor-pointer rounded-card border p-4 text-left',
        'focus-within:ring-accent focus-within:ring-2',
        selected
          ? 'border-accent bg-accent-weaker shadow-[inset_0_0_0_1px_var(--color-accent)]'
          : 'border-border bg-background hover:bg-surface-hover',
      )}
    >
      <input
        type="radio"
        name="recruiter-persona"
        // Over the whole card: the arrow keys scroll to it, not to a 1 px dot.
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        value={value}
        checked={selected}
        onChange={() => onSelect(value)}
      />
      <span className="flex flex-col gap-1">
        <span className="text-lg font-semibold text-text">{name}</span>
        <span className="text-body-s text-text-weak">{level}</span>
      </span>
      <span className="mt-2 block text-sm text-text">{role}</span>
      <span className="mt-2 block text-sm text-text-weak">{description}</span>
    </label>
  );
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
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col bg-surface px-4 pt-8 text-left lg:px-6 lg:pb-8">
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
        className="mt-6 mb-8 grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {RECRUITER_PERSONAS.map((persona) => (
          <RecruiterCard
            key={persona.id}
            value={persona.id}
            name={persona.name}
            level={t(persona.levelKey)}
            role={t(persona.roleKey)}
            description={t(persona.descriptionKey)}
            selected={selectedId === persona.id}
            onSelect={setSelectedId}
          />
        ))}
        <RecruiterCard
          value={RANDOM_SELECTION}
          name={t('recruiter.personas.random.name')}
          level={t('recruiter.personas.levels.random')}
          role={t('recruiter.personas.random.role')}
          description={t('recruiter.personas.random.description')}
          selected={selectedId === RANDOM_SELECTION}
          onSelect={setSelectedId}
        />
      </div>

      <StickyAction className="flex flex-col items-center gap-2">
        <Button
          className="max-lg:min-h-11 max-lg:w-full"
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
      </StickyAction>
    </div>
  );
}

export default RecruiterSelectPage;
