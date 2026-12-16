import { changeLanguage } from '@/i18n';
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { MatchGauge } from './index';

describe('MatchGauge', () => {
  it('renders the score label', () => {
    render(<MatchGauge score={62} />);
    expect(screen.getByText('62%')).toBeInTheDocument();
  });

  it('clamps out-of-range scores into 0-100', () => {
    const { rerender } = render(<MatchGauge score={250} />);
    expect(screen.getByText('100%')).toBeInTheDocument();
    rerender(<MatchGauge score={-5} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  it('uses the success ring at or above 70 and accent below', () => {
    const { rerender } = render(<MatchGauge score={85} />);
    expect(screen.getByRole('img', { name: /match score 85%/i })).toHaveClass(
      'text-success',
    );
    rerender(<MatchGauge score={40} />);
    expect(screen.getByRole('img', { name: /match score 40%/i })).toHaveClass(
      'text-accent',
    );
  });

  it('keeps a starter stub in a neutral tone at 0 %', () => {
    const { container } = render(<MatchGauge score={0} />);
    expect(screen.getByRole('img', { name: /match score 0%/i })).toHaveClass(
      'text-text-weakest',
    );
    const arc = container.querySelectorAll('circle')[1];
    const circumference = 2 * Math.PI * 30;
    // 8 % of the ring is drawn, so the offset is 92 % of the circumference.
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(
      circumference * 0.92,
    );
  });

  it('renders the 64 px size for the score card', () => {
    render(<MatchGauge score={74} size="md" />);
    expect(screen.getByRole('img', { name: /match score 74%/i })).toHaveClass(
      'h-16',
      'w-16',
    );
  });

  describe('percent formatting', () => {
    afterEach(async () => {
      await i18next.changeLanguage('en');
      localStorage.clear();
    });

    it('prints "72%" in English', () => {
      render(<MatchGauge score={72} />);
      expect(screen.getByText('72%')).toBeInTheDocument();
    });

    it('prints "72 %" with a no-break space in French', async () => {
      await changeLanguage('fr');
      const { container } = render(<MatchGauge score={72} />);
      // A no-break space: U+202F or U+00A0 depending on the ICU/CLDR version.
      expect(container.querySelector('p')?.textContent).toMatch(
        /^72[\u00A0\u202F]%$/,
      );
    });
  });
});
