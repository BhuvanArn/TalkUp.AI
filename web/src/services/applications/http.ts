import axios from 'axios';

import { API_ROUTES } from '../api';
import axiosInstance from '../axiosInstance';
import type {
  Application,
  ApplicationStatus,
  CreateApplicationField,
  CreateApplicationInput,
  Roadmap,
  RoadmapTopicChange,
  SimulationSummary,
  TalkingPointChange,
} from './types';

export async function fetchApplications(): Promise<Application[]> {
  const { data } = await axiosInstance.get<Application[]>(
    API_ROUTES.applications,
  );
  return data;
}

/**
 * Creates an application from a job offer (link, pasted text or PDF) and a CV (a new PDF,
 * or the one saved on the profile when `cvFile` is absent). Files go as
 * multipart; a request without files stays JSON.
 */
export async function createApplication({
  url,
  offerText,
  offerFile,
  cvFile,
  saveCv,
  interviewAt,
}: CreateApplicationInput): Promise<Application> {
  if (!offerFile && !cvFile) {
    const { data } = await axiosInstance.post<Application>(
      API_ROUTES.applications,
      {
        ...(url ? { url } : {}),
        ...(offerText ? { offerText } : {}),
        ...(interviewAt ? { interviewAt } : {}),
      },
    );
    return data;
  }

  const formData = new FormData();
  if (url) formData.append('url', url);
  if (offerText) formData.append('offerText', offerText);
  if (offerFile) formData.append('offer', offerFile);
  if (cvFile) {
    formData.append('cv', cvFile);
    formData.append('saveCv', String(Boolean(saveCv)));
  }
  if (interviewAt) formData.append('interviewAt', interviewAt);
  // The axios instance defaults to `Content-Type: application/json`, which
  // makes axios serialize the FormData to JSON and drop the files. Asking for
  // multipart keeps the FormData; the browser then sets the header with its
  // boundary.
  const { data } = await axiosInstance.post<Application>(
    API_ROUTES.applications,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return data;
}

/**
 * The form input a failed creation is about: the server tags its 400s with
 * `field` (offer | cv). Null for any other failure.
 */
export function createApplicationErrorField(
  error: unknown,
): CreateApplicationField | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 400) {
    return null;
  }
  const field = (error.response.data as { field?: unknown } | undefined)?.field;
  return field === 'offer' || field === 'cv' ? field : null;
}

export async function updateApplicationStatus(
  applicationId: string,
  status: ApplicationStatus,
): Promise<Application> {
  const { data } = await axiosInstance.patch<Application>(
    `${API_ROUTES.applications}/${applicationId}`,
    { status },
  );
  return data;
}

export async function updateApplicationInterviewAt(
  applicationId: string,
  interviewAt: string | null,
): Promise<Application> {
  const { data } = await axiosInstance.patch<Application>(
    `${API_ROUTES.applications}/${applicationId}`,
    { interviewAt },
  );
  return data;
}

/** Renames an application; `null` clears the name. */
export async function updateApplicationName(
  applicationId: string,
  customName: string | null,
): Promise<Application> {
  const { data } = await axiosInstance.patch<Application>(
    `${API_ROUTES.applications}/${applicationId}`,
    { customName },
  );
  return data;
}

export async function deleteApplication(applicationId: string): Promise<void> {
  await axiosInstance.delete(`${API_ROUTES.applications}/${applicationId}`);
}

/**
 * Fills the fields a server older than the web does not send yet: the two are
 * deployed apart, and the page must not break in between.
 */
const withDefaults = (roadmap: Roadmap): Roadmap => ({
  ...roadmap,
  strengths: roadmap.strengths ?? [],
  topics: roadmap.topics.map((topic) => ({
    ...topic,
    actions: topic.actions ?? [],
    question: topic.question ?? '',
    ready: topic.ready ?? false,
    practice: topic.practice ?? null,
  })),
  talking_points: roadmap.talking_points ?? [],
});

export async function fetchRoadmap(applicationId: string): Promise<Roadmap> {
  const { data } = await axiosInstance.get<Roadmap>(
    `${API_ROUTES.applications}/${applicationId}/roadmap`,
  );
  return withDefaults(data);
}

export async function fetchSimulations(
  applicationId: string,
): Promise<SimulationSummary[]> {
  const { data } = await axiosInstance.get<SimulationSummary[]>(
    `${API_ROUTES.applications}/${applicationId}/simulations`,
  );
  return data;
}

export async function updateTalkingPoint(
  applicationId: string,
  change: TalkingPointChange,
): Promise<Roadmap> {
  const { data } = await axiosInstance.patch<Roadmap>(
    `${API_ROUTES.applications}/${applicationId}/roadmap/talking-points`,
    change,
  );
  return withDefaults(data);
}

export async function updateRoadmapTopic(
  applicationId: string,
  change: RoadmapTopicChange,
): Promise<Roadmap> {
  const { data } = await axiosInstance.patch<Roadmap>(
    `${API_ROUTES.applications}/${applicationId}/roadmap/topics`,
    change,
  );
  return withDefaults(data);
}

export async function regenerateRoadmap(
  applicationId: string,
): Promise<Roadmap> {
  const { data } = await axiosInstance.post<Roadmap>(
    `${API_ROUTES.applications}/${applicationId}/roadmap/regenerate`,
  );
  return withDefaults(data);
}
