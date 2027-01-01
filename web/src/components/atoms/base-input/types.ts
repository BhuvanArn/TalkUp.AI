import React from 'react';

/**
 * Props for the BaseInput component.
 * @interface BaseInputProps
 * @extends React.InputHTMLAttributes<HTMLInputElement>
 */
export interface BaseInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  ref?: React.Ref<HTMLInputElement>;
  /* The unique ID for the input element. */
  id?: string;
  /* Form field name. Never the accessible name: use aria-label, aria-labelledby, or a <label>. */
  name?: string;
  /* The value of the input. */
  value?: string;
  /* The type of the input (e.g., 'text', 'password'). */
  type?: string;
  /* The placeholder text. */
  placeholder?: string;
  /* Whether the input is disabled. */
  disabled?: boolean;
  /* Whether the input is read-only. */
  readOnly?: boolean;
  /* Whether the input is required. */
  required?: boolean;
  /* Function called when input value changes. */
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
}
