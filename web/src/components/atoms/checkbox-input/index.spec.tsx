import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CheckboxInput } from './index';

describe('CheckboxInput', () => {
  it('keeps the field name as an attribute and not the accessible name', () => {
    render(<CheckboxInput name="dataConsent" />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toHaveAttribute('name', 'dataConsent');
    expect(checkbox).toHaveAttribute('type', 'checkbox');
    expect(checkbox).not.toHaveAttribute('aria-label');
    expect(checkbox).not.toHaveAccessibleName('dataConsent');
  });

  it('does not use the default name as the accessible name', () => {
    render(<CheckboxInput />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toHaveAttribute('name', 'checkbox');
    expect(checkbox).not.toHaveAccessibleName('checkbox');
  });

  it('uses a caller aria-label instead of the field name or a visible label', () => {
    render(
      <>
        <label htmlFor="consent">I agree</label>
        <CheckboxInput
          id="consent"
          name="dataConsent"
          aria-label="Data consent"
        />
      </>,
    );
    const checkbox = screen.getByRole('checkbox', { name: 'Data consent' });
    expect(checkbox).toHaveAttribute('aria-label', 'Data consent');
    expect(checkbox).toHaveAttribute('name', 'dataConsent');
    expect(
      screen.queryByRole('checkbox', { name: 'I agree' }),
    ).not.toBeInTheDocument();
  });

  it('uses a caller aria-labelledby instead of the field name', () => {
    render(
      <>
        <span id="consent-label">Data consent</span>
        <label htmlFor="consent">I agree</label>
        <CheckboxInput
          id="consent"
          name="dataConsent"
          aria-labelledby="consent-label"
        />
      </>,
    );
    const checkbox = screen.getByRole('checkbox', { name: 'Data consent' });
    expect(checkbox).toHaveAttribute('aria-labelledby', 'consent-label');
    expect(checkbox).not.toHaveAttribute('aria-label');
    expect(checkbox).not.toHaveAccessibleName('dataConsent');
  });

  it('uses an associated visible label when no aria name is passed', () => {
    render(
      <>
        <label htmlFor="consent">I agree to processing</label>
        <CheckboxInput id="consent" name="dataConsent" />
      </>,
    );
    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to processing',
    });
    expect(checkbox).not.toHaveAttribute('aria-label');
    expect(checkbox).toHaveAttribute('name', 'dataConsent');
  });
});
