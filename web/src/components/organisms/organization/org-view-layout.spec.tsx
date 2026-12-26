import { useGetMyOrganization } from '@/hooks/organization/useServices';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OrgViewLayout } from './org-view-layout';

vi.mock('@/hooks/organization/useServices', () => ({
  useGetMyOrganization: vi.fn(),
}));

describe('OrgViewLayout', () => {
  it.each([
    { state: 'loading', query: { isLoading: true }, name: 'Organization' },
    { state: 'failed', query: { isError: true }, name: 'Organization' },
    { state: 'unaffiliated', query: { data: null }, name: 'Organization' },
    {
      state: 'loaded',
      query: { data: { organization_name: 'Acme' } },
      name: 'Acme',
    },
  ])(
    'has one main heading and no main of its own: $state',
    ({ query, name }) => {
      vi.mocked(useGetMyOrganization as () => unknown).mockReturnValue(query);
      render(<OrgViewLayout>Panel</OrgViewLayout>);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name);
      // The app shell already wraps every page in `main`.
      expect(screen.queryByRole('main')).not.toBeInTheDocument();
    },
  );
});
