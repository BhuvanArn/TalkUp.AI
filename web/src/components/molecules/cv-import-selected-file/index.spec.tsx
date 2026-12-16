import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SelectedFile } from './index';

const file = () => {
  const f = new File(['%PDF'], 'qonto-backend-offer.pdf', {
    type: 'application/pdf',
  });
  Object.defineProperty(f, 'size', { value: 0.42 * 1024 * 1024 });
  return f;
};

describe('SelectedFile', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('shows the file name and its size', () => {
    render(<SelectedFile file={file()} onRemove={vi.fn()} />);
    expect(screen.getByText('qonto-backend-offer.pdf')).toBeInTheDocument();
    expect(screen.getByText('0.42 MB • Ready')).toBeInTheDocument();
  });

  it('removes the file from a button named after it', () => {
    const onRemove = vi.fn();
    render(<SelectedFile file={file()} onRemove={onRemove} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove qonto-backend-offer.pdf' }),
    );
    expect(onRemove).toHaveBeenCalled();
  });

  it('formats the size for French', async () => {
    await act(() => changeLanguage('fr'));
    render(<SelectedFile file={file()} onRemove={vi.fn()} />);
    expect(screen.getByText('0,42 Mo • Prêt')).toBeInTheDocument();
  });
});
