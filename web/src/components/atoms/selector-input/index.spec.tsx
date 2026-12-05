import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SelectorInput } from './index';

const options = [
  { value: 'inter', label: 'Inter' },
  { value: 'arial', label: 'Arial' },
];

describe('SelectorInput', () => {
  it('keeps the field name as an attribute and not the accessible name', () => {
    render(<SelectorInput name="jobTitle" options={options} />);
    const select = screen.getByRole('combobox');
    expect(select).toHaveAttribute('name', 'jobTitle');
    expect(select).not.toHaveAttribute('aria-label');
    expect(select).not.toHaveAccessibleName('jobTitle');
  });

  it('does not use the default name as the accessible name', () => {
    render(<SelectorInput options={options} />);
    const select = screen.getByRole('combobox');
    expect(select).toHaveAttribute('name', 'select');
    expect(select).not.toHaveAccessibleName('select');
  });

  it('uses a caller aria-label instead of the field name or a visible label', () => {
    render(
      <>
        <label htmlFor="font">Font</label>
        <SelectorInput
          id="font"
          name="fontFamily"
          options={options}
          aria-label="Font family"
        />
      </>,
    );
    const select = screen.getByRole('combobox', { name: 'Font family' });
    expect(select).toHaveAttribute('aria-label', 'Font family');
    expect(select).toHaveAttribute('name', 'fontFamily');
    expect(
      screen.queryByRole('combobox', { name: 'Font' }),
    ).not.toBeInTheDocument();
  });

  it('uses a caller aria-labelledby instead of the field name', () => {
    render(
      <>
        <span id="font-label">Font family</span>
        <label htmlFor="font">Font</label>
        <SelectorInput
          id="font"
          name="fontFamily"
          options={options}
          aria-labelledby="font-label"
        />
      </>,
    );
    const select = screen.getByRole('combobox', { name: 'Font family' });
    expect(select).toHaveAttribute('aria-labelledby', 'font-label');
    expect(select).not.toHaveAttribute('aria-label');
    expect(select).not.toHaveAccessibleName('fontFamily');
  });

  it('uses an associated visible label when no aria name is passed', () => {
    render(
      <>
        <label htmlFor="job">Job title</label>
        <SelectorInput id="job" name="jobTitle" options={options} />
      </>,
    );
    const select = screen.getByRole('combobox', { name: 'Job title' });
    expect(select).not.toHaveAttribute('aria-label');
    expect(select).toHaveAttribute('name', 'jobTitle');
  });
});
