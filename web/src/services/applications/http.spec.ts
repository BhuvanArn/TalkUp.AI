import { beforeEach, describe, expect, it, vi } from 'vitest';

import axiosInstance from '../axiosInstance';
import {
  createApplication,
  createApplicationErrorField,
  deleteApplication,
  fetchApplications,
  updateApplicationStatus,
} from './http';

vi.mock('../axiosInstance', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockedAxios = vi.mocked(axiosInstance, true);

describe('applications http', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fetches the applications list', async () => {
    mockedAxios.get.mockResolvedValue({ data: [] });
    await expect(fetchApplications()).resolves.toEqual([]);
    expect(mockedAxios.get).toHaveBeenCalledWith('/v1/api/applications');
  });

  it('creates an application from a url', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    const app = await createApplication({ url: 'https://example.com/job' });
    expect(mockedAxios.post).toHaveBeenCalledWith('/v1/api/applications', {
      url: 'https://example.com/job',
    });
    expect(app.applicationId).toBe('a1');
  });

  it('sends the interview date with a link-only request as JSON', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    await createApplication({
      url: 'https://example.com/job',
      interviewAt: '2027-01-12T00:00:00.000Z',
    });
    expect(mockedAxios.post).toHaveBeenCalledWith('/v1/api/applications', {
      url: 'https://example.com/job',
      interviewAt: '2027-01-12T00:00:00.000Z',
    });
  });

  it('sends an offer PDF and a new CV as multipart, with saveCv', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    const offerFile = new File(['%PDF'], 'offer.pdf', {
      type: 'application/pdf',
    });
    const cvFile = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' });

    await createApplication({
      offerFile,
      cvFile,
      saveCv: true,
      interviewAt: '2027-01-12T00:00:00.000Z',
    });

    const [url, body, config] = mockedAxios.post.mock.calls[0];
    expect(url).toBe('/v1/api/applications');
    const form = body as FormData;
    expect(form.get('url')).toBeNull();
    expect(form.get('offer')).toBe(offerFile);
    expect(form.get('cv')).toBe(cvFile);
    expect(form.get('saveCv')).toBe('true');
    expect(form.get('interviewAt')).toBe('2027-01-12T00:00:00.000Z');
    expect(config).toEqual({
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  });

  it('sends saveCv=false with a new CV the user does not keep', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    const cvFile = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' });

    await createApplication({ url: 'https://example.com/job', cvFile });

    const form = mockedAxios.post.mock.calls[0][1] as FormData;
    expect(form.get('url')).toBe('https://example.com/job');
    expect(form.get('saveCv')).toBe('false');
  });

  it('sends pasted offer text as JSON, without a url', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    await createApplication({ offerText: 'Backend engineer at Qonto.' });
    expect(mockedAxios.post).toHaveBeenCalledWith('/v1/api/applications', {
      offerText: 'Backend engineer at Qonto.',
    });
  });

  it('sends pasted offer text with a new CV as multipart', async () => {
    mockedAxios.post.mockResolvedValue({ data: { applicationId: 'a1' } });
    const cvFile = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' });

    await createApplication({
      offerText: 'Backend engineer at Qonto.',
      cvFile,
    });

    const form = mockedAxios.post.mock.calls[0][1] as FormData;
    expect(form.get('url')).toBeNull();
    expect(form.get('offerText')).toBe('Backend engineer at Qonto.');
    expect(form.get('cv')).toBe(cvFile);
  });

  describe('createApplicationErrorField', () => {
    const axiosError = (status: number, data: unknown) =>
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: { status, data },
      });

    it('reads the offer and cv fields from a 400', () => {
      expect(
        createApplicationErrorField(axiosError(400, { field: 'offer' })),
      ).toBe('offer');
      expect(
        createApplicationErrorField(axiosError(400, { field: 'cv' })),
      ).toBe('cv');
    });

    it('returns null for other statuses, unknown fields and non-axios errors', () => {
      expect(
        createApplicationErrorField(axiosError(429, { field: 'offer' })),
      ).toBeNull();
      expect(
        createApplicationErrorField(axiosError(400, { field: 'other' })),
      ).toBeNull();
      expect(
        createApplicationErrorField(axiosError(400, undefined)),
      ).toBeNull();
      expect(createApplicationErrorField(new Error('boom'))).toBeNull();
    });
  });

  it('patches the status', async () => {
    mockedAxios.patch.mockResolvedValue({
      data: { applicationId: 'a1', status: 'interview' },
    });
    await updateApplicationStatus('a1', 'interview');
    expect(mockedAxios.patch).toHaveBeenCalledWith('/v1/api/applications/a1', {
      status: 'interview',
    });
  });

  it('deletes an application', async () => {
    mockedAxios.delete.mockResolvedValue({ data: undefined });
    await deleteApplication('a1');
    expect(mockedAxios.delete).toHaveBeenCalledWith('/v1/api/applications/a1');
  });
});
