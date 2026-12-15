import { ai_interview } from "@entities/aiInterview.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { resolvePersona } from "../simulation/recruiter-personas";
import {
  SimulationSummaryDto,
  SimulationAnalysisDto,
  SimulationAnswerDto,
} from "./dto/simulationSummary.dto";

// The analysis is stored as the verbal analyzer sent it (jsonb), so every
// value is checked before it goes out under a typed contract.

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asScore = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;

const asStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

/** Same key as the web's `foldTerm`: case, accents and ’/' ignored. */
const foldWord = (word: string): string =>
  word
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/’/g, "'")
    .toLowerCase();

/** Listed once each, whatever the analyzer list, case or accents: first spelling kept. */
const unique = (words: string[]): string[] => {
  const kept = new Map<string, string>();
  for (const word of words.map((w) => w.trim()).filter(Boolean)) {
    const key = foldWord(word);
    if (!kept.has(key)) kept.set(key, word);
  }
  return [...kept.values()];
};

/** A turn without the candidate's words has nothing to show: dropped. */
const toAnswer = (turn: unknown): SimulationAnswerDto | null => {
  const { transcription, analysis } = asRecord(turn);
  if (typeof transcription !== "string" || !transcription.trim()) return null;
  const scores = asRecord(analysis);
  return {
    transcription: transcription.trim(),
    overallScore: asScore(scores.overall_score),
    clarityScore: asScore(scores.clarity_score),
    politenessScore: asScore(scores.politeness_score),
    vocabularyScore: asScore(scores.vocabulary_score),
    fillers: asStrings(scores.detected_fillers),
    tics: asStrings(scores.detected_tics),
    advice: asStrings(scores.advice),
    // Positive terms per turn, sent by the verbal analyzer from #267 on;
    // absent before, hence [].
    strengths: unique([
      ...asStrings(scores.detected_politeness),
      ...asStrings(scores.detected_professional_words),
      ...asStrings(scores.detected_job_keywords),
    ]),
  };
};

export const toSimulationAnalysis = (
  record: ai_verbal_analysis,
): SimulationAnalysisDto | null => {
  const answers = (Array.isArray(record.turns) ? record.turns : [])
    .map(toAnswer)
    .filter((answer): answer is SimulationAnswerDto => answer !== null);
  if (answers.length === 0) return null;

  const aggregate = asRecord(record.aggregate);
  return {
    overallScore: asScore(record.overall_score ?? aggregate.avg_overall_score),
    clarityScore: asScore(aggregate.avg_clarity_score),
    politenessScore: asScore(aggregate.avg_politeness_score),
    vocabularyScore: asScore(aggregate.avg_vocabulary_score),
    summaryAdvice: asStrings(aggregate.summary_advice),
    answers,
  };
};

export const toSimulationSummary = (
  interview: ai_interview,
  record: ai_verbal_analysis | undefined,
): SimulationSummaryDto => ({
  interviewId: interview.interview_id,
  createdAt: interview.created_at,
  personaId: resolvePersona(interview.persona_id ?? undefined).id,
  status: interview.status,
  durationSeconds: interview.ended_at
    ? Math.max(
        0,
        Math.round(
          (interview.ended_at.getTime() - interview.created_at.getTime()) /
            1000,
        ),
      )
    : null,
  analysis: record ? toSimulationAnalysis(record) : null,
});
