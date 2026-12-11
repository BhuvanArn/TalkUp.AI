import { BaseInput, type BaseInputProps } from '@/components/atoms/base-input';
import {
  CheckboxInput,
  type CheckboxInputProps,
} from '@/components/atoms/checkbox-input';
import {
  SelectorInput,
  type SelectorInputProps,
} from '@/components/atoms/selector-input';
import { TextArea, type TextAreaProps } from '@/components/atoms/text-area';
import React, { useId } from 'react';

/**
 * Additional props for InputMolecule (label and helper text)
 */
interface InputMoleculeExtraProps {
  label?: string;
  helperText?: string;
}

/**
 * InputMoleculeProps defines a flexible union type that supports
 * four different input types: base input, selector (dropdown),
 * textarea, and checkbox. Each type extends CommonInputProps and includes
 * additional attributes relevant to that specific input.
 */
type InputMoleculeProps =
  | ({ inputType: 'base' } & BaseInputProps & InputMoleculeExtraProps)
  | ({ inputType: 'selector' } & SelectorInputProps & InputMoleculeExtraProps)
  | ({ inputType: 'textarea' } & TextAreaProps & InputMoleculeExtraProps)
  | ({
      inputType: 'checkbox';
      value?: boolean;
    } & Omit<CheckboxInputProps, 'value'> &
      InputMoleculeExtraProps);

/** Props InputMolecule reads itself; everything else goes to the atom. */
type MoleculeOnlyProp = 'inputType' | 'label' | 'helperText';

const atomProps = <P extends InputMoleculeProps>(
  props: P,
): Omit<P, MoleculeOnlyProp> => {
  const rest: Partial<P> = { ...props };
  delete rest.inputType;
  delete rest.label;
  delete rest.helperText;
  return rest as Omit<P, MoleculeOnlyProp>;
};

/** The checkbox's boolean `value` becomes the atom's `checked`. */
const checkboxAtomProps = (
  props: Extract<InputMoleculeProps, { inputType: 'checkbox' }>,
) => {
  const { value, ...rest } = atomProps(props);
  return { ...rest, checked: Boolean(value) };
};

/**
 * InputMolecule is a polymorphic component that renders a flexible form input
 * based on the specified `inputType`. It supports:
 * - `base`: a standard text input
 * - `selector`: a dropdown select input
 * - `textarea`: a multi-line text area
 * - `checkbox`: a checkbox input
 *
 * It handles automatic ID generation using `useId`, optional labels and
 * helper text, linked to the field through `aria-describedby` (merged with
 * any `aria-describedby` the caller passes).
 *
 * Every other prop (`onBlur`, `autoComplete`, `maxLength`, `aria-*`…) is
 * forwarded to the atom unchanged, so form libraries and the browser see the
 * field as the caller wrote it. The checkbox takes a boolean `value`, rendered
 * as `checked`.
 *
 * @component
 * @param {InputMoleculeProps} props - Props describing which type of input to render and its behavior.
 * @returns {JSX.Element} A fully composed and styled input component.
 */
export const InputMolecule: React.FC<InputMoleculeProps> = React.memo(
  (props) => {
    const generatedId = useId();
    const id = props.id ?? generatedId;
    const { inputType, label, helperText } = props;

    const shouldRenderExternalLabel = inputType !== 'checkbox' && label;
    const helperTextId = helperText ? `${id}-helper` : undefined;
    const describedBy =
      [props['aria-describedby'], helperTextId].filter(Boolean).join(' ') ||
      undefined;

    return (
      <div className="flex flex-col gap-2">
        {shouldRenderExternalLabel && (
          <label htmlFor={id} className="text-label-m text-text-weak">
            {label}
          </label>
        )}

        {props.inputType === 'base' && (
          <BaseInput
            {...atomProps(props)}
            id={id}
            value={typeof props.value === 'string' ? props.value : ''}
            placeholder={props.placeholder ?? ''}
            type={props.type ?? 'text'}
            aria-describedby={describedBy}
          />
        )}

        {props.inputType === 'selector' && (
          <SelectorInput
            {...atomProps(props)}
            id={id}
            value={typeof props.value === 'string' ? props.value : ''}
            aria-describedby={describedBy}
          />
        )}

        {props.inputType === 'textarea' && (
          <TextArea
            {...atomProps(props)}
            id={id}
            value={typeof props.value === 'string' ? props.value : ''}
            placeholder={props.placeholder ?? ''}
            aria-describedby={describedBy}
          />
        )}

        {props.inputType === 'checkbox' && (
          <div className="flex items-center gap-2">
            <CheckboxInput
              {...checkboxAtomProps(props)}
              id={id}
              aria-describedby={describedBy}
            />
            {label && (
              <label htmlFor={id} className="text-sm font-semibold text-text">
                {label}
              </label>
            )}
          </div>
        )}

        {helperText && (
          <p id={helperTextId} className="text-xs text-text-weakest mt-1">
            {helperText}
          </p>
        )}
      </div>
    );
  },
);
