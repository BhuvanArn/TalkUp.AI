import { useQuery } from '@tanstack/react-query';

import { fetchMyCvStatus } from './http';

export const MY_CV_STATUS_QUERY_KEY = ['users', 'me', 'cv'] as const;

/** Whether a CV is saved on the profile, for "Use my current CV". */
export const useMyCvStatus = () =>
  useQuery({ queryKey: MY_CV_STATUS_QUERY_KEY, queryFn: fetchMyCvStatus });
