import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { useApplicationNotes } from '@/hooks/notes/useApplicationNotes';
import {
  educationLabel,
  experienceLabel,
  languageLabel,
} from '@/services/applications/cv-labels';
import { useApplications, useRoadmap } from '@/services/applications/hooks';
import type {
  CvDetails,
  OfferDetails,
  RoadmapTalkingPoint,
} from '@/services/applications/types';
import { type Note, getNoteKind } from '@/services/notes/types';
import { isNoteBlank, readOnlyNoteHtml } from '@/utils/noteHtml';
import { formatRelativeDate } from '@/utils/time';
import { CatchBoundary } from '@tanstack/react-router';
import { type ReactNode, memo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

function Section({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group border-border border-b">
      <summary className="focus-ring text-text hover:bg-surface-hover flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <h2 className="text-h6">{title}</h2>
        <Icon
          icon="caret-down"
          size="xs"
          className="text-text-weaker shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div className="flex flex-col gap-4 px-4 pt-1 pb-5">{children}</div>
    </details>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-label-m text-text-weak">{title}</h3>
      <div className="text-body-m text-text mt-1">{children}</div>
    </div>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, index) => (
        <li key={`${index}-${item}`}>{item}</li>
      ))}
    </ul>
  );
}

function NotesSection({ notes }: { notes: Note[] }) {
  const { t } = useTranslation('app');
  return (
    <Section title={t('simulations.room.cheatSheet.notes')} open>
      <Notes notes={notes} />
    </Section>
  );
}

/** Folded and dated: every simulation gives its note the same title. The date
 * is the simulation's, not the last change's. */
function PastNotesSection({ notes }: { notes: Note[] }) {
  const { t } = useTranslation('app');
  return (
    <Section title={t('simulations.room.cheatSheet.pastNotes')}>
      <Notes notes={notes} dated />
    </Section>
  );
}

/** Memoised: React writes the HTML again at each render, which would drop a
 * selection in the note. */
const NoteBody = memo(function NoteBody({ content }: { content: string }) {
  return (
    <div
      className="rich-editor-prose text-body-m text-text mt-1 space-y-2 [&_:is(h1,h2,h3)]:font-semibold [&_pre]:whitespace-pre-wrap"
      dangerouslySetInnerHTML={{ __html: readOnlyNoteHtml(content) }}
    />
  );
});

function Notes({ notes, dated = false }: { notes: Note[]; dated?: boolean }) {
  return (
    <>
      {notes.map((note) => (
        <article key={note.note_id}>
          <h3 className="text-label-m text-text-weak">
            {note.title}
            {dated ? ` · ${formatRelativeDate(new Date(note.created_at))}` : ''}
          </h3>
          <NoteBody content={note.content} />
        </article>
      ))}
    </>
  );
}

function PointsSection({ points }: { points: RoadmapTalkingPoint[] }) {
  const { t } = useTranslation('app');
  return (
    <Section title={t('roadmap.talkingPoints.title')} open>
      <ul className="flex flex-col gap-4">
        {points.map((point) => (
          <li key={point.mission}>
            <h3 className="text-label-m text-text-weak">{point.mission}</h3>
            <p className="text-body-m text-text mt-1">{point.angle}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The CV and the offer are stored as a model extracted them: a list can be
 * missing, or not be one. */
const listOf = <T,>(value?: T[] | null): T[] =>
  Array.isArray(value) ? value.filter(Boolean) : [];

/** Its texts only; a text stored alone counts as a list of one. */
const textsOf = (value?: string[] | null): string[] =>
  [value]
    .flat()
    .filter((text): text is string => typeof text === 'string' && !!text);

const cvContent = (cv?: CvDetails | null) => ({
  resume: cv?.resume ?? '',
  experiences: listOf(cv?.experiences).filter(experienceLabel),
  skills: textsOf(cv?.technical_skills),
  education: textsOf(listOf(cv?.education).map(educationLabel)),
  languages: textsOf(listOf(cv?.languages).map(languageLabel)),
});

const offerContent = (offer?: OfferDetails | null) => ({
  company: offer?.company_description ?? '',
  missions: textsOf(offer?.missions),
  skills: textsOf(offer?.required_skills),
});

const hasContent = (content: Record<string, string | unknown[]>) =>
  Object.values(content).some((value) => value.length > 0);

function CvSection({ cv }: { cv: ReturnType<typeof cvContent> }) {
  const { t } = useTranslation('app');
  const { resume, experiences, skills, education, languages } = cv;

  return (
    <Section title={t('simulations.room.cheatSheet.cv')}>
      {resume ? <p className="text-body-m text-text">{resume}</p> : null}
      {experiences.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.experiences')}>
          <ul className="flex flex-col gap-3">
            {experiences.map((experience, index) => (
              <li key={`${index}-${experienceLabel(experience)}`}>
                <p>{experienceLabel(experience)}</p>
                {experience.duration ? (
                  <p className="text-body-s text-text-weaker">
                    {experience.duration}
                  </p>
                ) : null}
                {experience.description ? (
                  <p className="text-text-weak mt-0.5">
                    {experience.description}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {skills.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.skills')}>
          {skills.join(', ')}
        </Block>
      ) : null}
      {education.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.education')}>
          <Bullets items={education} />
        </Block>
      ) : null}
      {languages.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.languages')}>
          {languages.join(', ')}
        </Block>
      ) : null}
    </Section>
  );
}

function OfferSection({ offer }: { offer: ReturnType<typeof offerContent> }) {
  const { t } = useTranslation('app');
  const { company, missions, skills } = offer;
  return (
    <Section title={t('simulations.room.cheatSheet.offer')}>
      {company ? (
        <Block title={t('simulations.room.cheatSheet.company')}>
          {company}
        </Block>
      ) : null}
      {missions.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.missions')}>
          <Bullets items={missions} />
        </Block>
      ) : null}
      {skills.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.requiredSkills')}>
          {skills.join(', ')}
        </Block>
      ) : null}
    </Section>
  );
}

interface SheetProps {
  applicationId: string;
  /** The call's own note, already in the Notes tab. */
  interviewId?: string | null;
}

function Message({ children }: { children: ReactNode }) {
  return <p className="text-body-m text-text-weak p-4">{children}</p>;
}

function FailedMessage() {
  const { t } = useTranslation('app');
  return <Message>{t('simulations.room.cheatSheet.failed')}</Message>;
}

/** An item of an unexpected shape costs its section, not the live interview. */
function SafeSection({ children }: { children: ReactNode }) {
  return (
    <CatchBoundary getResetKey={() => 0} errorComponent={FailedMessage}>
      {children}
    </CatchBoundary>
  );
}

function Sheet({ applicationId, interviewId }: SheetProps) {
  const { t } = useTranslation(['app', 'common']);
  const applicationsQuery = useApplications();
  const application = applicationsQuery.data?.find(
    (item) => item.applicationId === applicationId,
  );
  const notesQuery = useApplicationNotes(applicationId);
  // Asked only once written: a missing path would be generated by the call.
  const hasPath = application?.matchScoreStatus === 'ready';
  const roadmapQuery = useRoadmap(applicationId, { enabled: hasPath });

  const notes = (notesQuery.data ?? []).filter(
    (note) => !isNoteBlank(note.content),
  );
  const prepared = notes.filter((note) => getNoteKind(note) !== 'simulation');
  const past = notes
    .filter(
      (note) =>
        getNoteKind(note) === 'simulation' && note.interview_id !== interviewId,
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const points = (roadmapQuery.data?.talking_points ?? []).filter(
    (point) => !point.hidden,
  );
  const cv = cvContent(application?.cvDetails);
  const offer = offerContent(application?.offerDetails);

  // A path not written can hold the error of the roadmap page: trying that one
  // again would generate it.
  const queries = [
    applicationsQuery,
    notesQuery,
    ...(hasPath ? [roadmapQuery] : []),
  ];
  // Not `isLoading`, which is false for a request waiting for the network.
  const isLoading = queries.some(
    (query) => query.isPending && query.fetchStatus !== 'idle',
  );
  // A later refresh that fails keeps what it had: nothing to say then.
  const failed = queries.filter((query) => query.isLoadingError);
  const isEmpty = ![{ prepared, past, points }, cv, offer].some(hasContent);

  // The button goes away while it loads: keep the keyboard in the tab.
  const sheetRef = useRef<HTMLDivElement>(null);
  const retry = () => {
    sheetRef.current?.focus({ preventScroll: true });
    failed.forEach((query) => void query.refetch());
  };

  return (
    <div ref={sheetRef} tabIndex={-1} className="break-words outline-none">
      {prepared.length > 0 ? <NotesSection notes={prepared} /> : null}
      {points.length > 0 ? <PointsSection points={points} /> : null}
      {past.length > 0 ? <PastNotesSection notes={past} /> : null}
      {hasContent(cv) ? (
        <SafeSection>
          <CvSection cv={cv} />
        </SafeSection>
      ) : null}
      {hasContent(offer) ? (
        <SafeSection>
          <OfferSection offer={offer} />
        </SafeSection>
      ) : null}
      {/* No live region: the turn line is the room's only one. */}
      {isLoading ? (
        <Message>{t('simulations.room.cheatSheet.loading')}</Message>
      ) : failed.length > 0 ? (
        <>
          <FailedMessage />
          <Button
            variant="outlined"
            size="sm"
            className="mx-4 mb-4"
            onClick={retry}
          >
            {t('common:actions.retry')}
          </Button>
        </>
      ) : isEmpty ? (
        <Message>{t('simulations.room.cheatSheet.empty')}</Message>
      ) : null}
    </div>
  );
}

interface InterviewCheatSheetProps extends SheetProps {
  /** Whether the tab shows: nothing loads before it first does. */
  active: boolean;
}

/**
 * What the candidate prepared, to glance at during the interview: notes and
 * talking points, then the notes of past simulations, the CV and the offer,
 * folded. Read-only, and only what already exists: a missing path is not asked
 * for. Memoised: the room renders often during the call.
 */
function InterviewCheatSheet({ active, ...sheet }: InterviewCheatSheetProps) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);

  return opened ? <Sheet {...sheet} /> : null;
}

export default memo(InterviewCheatSheet);
