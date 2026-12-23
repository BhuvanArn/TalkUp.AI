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
import type { Note } from '@/services/notes/types';
import DOMPurify from 'dompurify';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Nothing in a note may take the candidate out of the interview. */
const NOTE_FORBIDDEN_TAGS = ['a', 'img', 'iframe', 'form', 'input', 'style'];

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
      {notes.map((note) => (
        <article key={note.note_id}>
          <h3 className="text-label-m text-text-weak">{note.title}</h3>
          <div
            className="rich-editor-prose text-body-m text-text mt-1 space-y-2 break-words [&_:is(h1,h2,h3)]:font-semibold"
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(note.content, {
                FORBID_TAGS: NOTE_FORBIDDEN_TAGS,
              }),
            }}
          />
        </article>
      ))}
    </Section>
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

function CvSection({ cv }: { cv: CvDetails }) {
  const { t } = useTranslation('app');
  const experiences = cv.experiences.filter(experienceLabel);
  const education = cv.education.filter(educationLabel);
  const languages = cv.languages.map(languageLabel).filter(Boolean);

  return (
    <Section title={t('simulations.room.cheatSheet.cv')}>
      {cv.resume ? <p className="text-body-m text-text">{cv.resume}</p> : null}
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
      {cv.technical_skills.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.skills')}>
          {cv.technical_skills.join(', ')}
        </Block>
      ) : null}
      {education.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.education')}>
          <Bullets items={education.map(educationLabel)} />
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

function OfferSection({ offer }: { offer: OfferDetails }) {
  const { t } = useTranslation('app');
  return (
    <Section title={t('simulations.room.cheatSheet.offer')}>
      {offer.company_description ? (
        <Block title={t('simulations.room.cheatSheet.company')}>
          {offer.company_description}
        </Block>
      ) : null}
      {offer.missions.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.missions')}>
          <Bullets items={offer.missions} />
        </Block>
      ) : null}
      {offer.required_skills.length > 0 ? (
        <Block title={t('simulations.room.cheatSheet.requiredSkills')}>
          {offer.required_skills.join(', ')}
        </Block>
      ) : null}
    </Section>
  );
}

const hasCv = (cv: CvDetails) =>
  Boolean(cv.resume) ||
  [cv.experiences, cv.technical_skills, cv.education, cv.languages].some(
    (list) => list.length > 0,
  );

const hasOffer = (offer: OfferDetails) =>
  Boolean(offer.company_description) ||
  offer.missions.length > 0 ||
  offer.required_skills.length > 0;

interface SheetProps {
  applicationId: string;
  /** The call's own note, already in the Notes tab. */
  interviewId?: string | null;
}

function Sheet({ applicationId, interviewId }: SheetProps) {
  const { t } = useTranslation('app');
  const { data: applications, isLoading: applicationsLoading } =
    useApplications();
  const application = applications?.find(
    (item) => item.applicationId === applicationId,
  );
  const notesQuery = useApplicationNotes(applicationId);
  // Asked only once written: a missing path would be generated by the call.
  const roadmapQuery = useRoadmap(applicationId, {
    enabled: application?.matchScoreStatus === 'ready',
  });

  const notes = (notesQuery.data ?? []).filter(
    (note) => note.interview_id !== (interviewId ?? undefined) && note.content,
  );
  const points = (roadmapQuery.data?.talking_points ?? []).filter(
    (point) => !point.hidden,
  );
  const cv = application?.cvDetails;
  const offer = application?.offerDetails;
  const showsCv = cv ? hasCv(cv) : false;
  const showsOffer = offer ? hasOffer(offer) : false;
  const isLoading =
    applicationsLoading || notesQuery.isLoading || roadmapQuery.isLoading;
  const isEmpty =
    notes.length === 0 && points.length === 0 && !showsCv && !showsOffer;

  return (
    <div>
      {notes.length > 0 ? <NotesSection notes={notes} /> : null}
      {points.length > 0 ? <PointsSection points={points} /> : null}
      {cv && showsCv ? <CvSection cv={cv} /> : null}
      {offer && showsOffer ? <OfferSection offer={offer} /> : null}
      {isLoading ? (
        <p role="status" className="text-body-m text-text-weak p-4">
          {t('simulations.room.cheatSheet.loading')}
        </p>
      ) : null}
      {!isLoading && notesQuery.isError ? (
        <p role="status" className="text-body-m text-text-weak p-4">
          {t('simulations.room.cheatSheet.notesFailed')}
        </p>
      ) : null}
      {!isLoading && isEmpty && !notesQuery.isError ? (
        <p className="text-body-m text-text-weak p-4">
          {t('simulations.room.cheatSheet.empty')}
        </p>
      ) : null}
    </div>
  );
}

interface InterviewCheatSheetProps extends SheetProps {
  /** Whether the tab shows: nothing loads before it first does. */
  active: boolean;
}

/**
 * What the candidate prepared, to glance at during the interview: notes,
 * talking points, then the CV and the offer, folded. Read-only, and only what
 * already exists: nothing is generated from here.
 */
export default function InterviewCheatSheet({
  active,
  ...sheet
}: InterviewCheatSheetProps) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);

  return opened ? <Sheet {...sheet} /> : null;
}
