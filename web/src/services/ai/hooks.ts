import { useQuery } from '@tanstack/react-query';

import { getInterview } from './http';

/** One interview with its transcript; fetched when the transcript is opened. */
export const useInterview = (interviewId: string) =>
  useQuery({
    queryKey: ['interview', interviewId],
    queryFn: () => getInterview(interviewId),
  });
