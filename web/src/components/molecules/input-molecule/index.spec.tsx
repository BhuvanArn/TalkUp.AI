import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InputMolecule } from './index';

/**
 * Test suite for InputMolecule component
 *
 * This suite tests the rendering and functionality of different input types:
 * - BaseInput (text)
 * - SelectorInput (dropdown)
 * - TextArea
 * - CheckboxInput
 */
describe('InputMolecule', () => {
  it('renders BaseInput for type "base" with correct props', () => {
    const handleChange = vi.fn();
    render(
      <InputMolecule
        inputType="base"
        name="testName"
        label="Test Label"
        value="initial value"
        onChange={handleChange}
        placeholder="Enter text"
        helperText="Some help text"
        required
        disabled={false}
      />,
    );

    const inputElement = screen.getByLabelText('Test Label');
    expect(inputElement).toBeInTheDocument();
    expect(inputElement).toHaveAttribute('name', 'testName');
    expect(inputElement).toHaveValue('initial value');
    expect(inputElement).toHaveAttribute('placeholder', 'Enter text');
    expect(inputElement).toBeRequired();
    expect(inputElement).not.toBeDisabled();
    expect(screen.getByText('Some help text')).toBeInTheDocument();

    fireEvent.change(inputElement, { target: { value: 'new value' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });

  it('renders SelectorInput with options', () => {
    const handleChange = vi.fn();
    const options = [
      { value: 'apple', label: 'Apple' },
      { value: 'banana', label: 'Banana' },
    ];

    render(
      <InputMolecule
        inputType="selector"
        name="fruitSelector"
        label="Select Fruit"
        value="banana"
        onChange={handleChange}
        options={options}
        required
      />,
    );

    const select = screen.getByRole('combobox', { name: 'Select Fruit' });
    expect(select).not.toHaveAttribute('aria-label');
    expect(select).toBeInTheDocument();
    expect(select).toHaveValue('banana');

    fireEvent.change(select, { target: { value: 'apple' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });

  it('renders TextArea', () => {
    const handleChange = vi.fn();
    render(
      <InputMolecule
        inputType="textarea"
        name="desc"
        label="Description"
        value="initial"
        onChange={handleChange}
        placeholder="Enter text"
        rows={3}
        cols={30}
        resize
      />,
    );

    const textarea = screen.getByRole('textbox', { name: 'Description' });
    expect(textarea).not.toHaveAttribute('aria-label');
    expect(textarea).toBeInTheDocument();
    expect(textarea).toHaveValue('initial');

    fireEvent.change(textarea, { target: { value: 'updated' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });

  it('renders CheckboxInput', () => {
    const handleChange = vi.fn();
    render(
      <InputMolecule
        inputType="checkbox"
        name="agree"
        label="Accept terms"
        value={true}
        onChange={handleChange}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Accept terms' });
    expect(checkbox).not.toHaveAttribute('aria-label');
    expect(checkbox).toBeInTheDocument();
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);
    expect(handleChange).toHaveBeenCalledTimes(1);
  });
  it('names a checkbox by its visible label, never by its field name', () => {
    const { rerender } = render(
      <InputMolecule inputType="checkbox" name="agree" label="Accept terms" />,
    );
    expect(screen.getByRole('checkbox')).toHaveAccessibleName('Accept terms');

    rerender(<InputMolecule inputType="checkbox" name="agree" />);
    expect(screen.getByRole('checkbox')).not.toHaveAccessibleName('agree');
  });
  it('uses the visible label as the accessible name (no name fallback)', () => {
    render(
      <InputMolecule
        id="email"
        inputType="base"
        name="email-field"
        label="Email"
        placeholder="you@example.com"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).not.toHaveAttribute('aria-label');
  });

  it('forwards a caller aria-label and aria-labelledby', () => {
    const { rerender } = render(
      <InputMolecule
        inputType="base"
        name="phoneInput"
        aria-label="Phone number"
      />,
    );
    expect(
      screen.getByRole('textbox', { name: 'Phone number' }),
    ).toHaveAttribute('name', 'phoneInput');

    rerender(
      <InputMolecule
        inputType="selector"
        name="fontFamily"
        aria-label="Font family"
        options={[{ value: 'inter', label: 'Inter' }]}
      />,
    );
    expect(
      screen.getByRole('combobox', { name: 'Font family' }),
    ).toHaveAttribute('name', 'fontFamily');

    rerender(
      <InputMolecule inputType="textarea" name="notes" aria-label="Notes" />,
    );
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveAttribute(
      'name',
      'notes',
    );

    rerender(
      <InputMolecule
        inputType="checkbox"
        name="dataConsent"
        aria-label="Data consent"
      />,
    );
    expect(
      screen.getByRole('checkbox', { name: 'Data consent' }),
    ).toHaveAttribute('name', 'dataConsent');

    rerender(
      <>
        <span id="phone-label">Phone number</span>
        <InputMolecule
          inputType="base"
          name="phoneInput"
          aria-labelledby="phone-label"
        />
      </>,
    );
    expect(
      screen.getByRole('textbox', { name: 'Phone number' }),
    ).toHaveAttribute('aria-labelledby', 'phone-label');
  });
});
