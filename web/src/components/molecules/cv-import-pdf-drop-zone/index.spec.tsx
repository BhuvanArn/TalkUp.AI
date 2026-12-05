import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PdfDropZone } from './index';

const pdf = (name = 'cv.pdf', size = 1024) => {
  const file = new File(['%PDF'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const setup = (props: { disabled?: boolean } = {}) => {
  const onFileSelect = vi.fn();
  render(
    <PdfDropZone
      title="Upload the offer as a PDF"
      onFileSelect={onFileSelect}
      {...props}
    />,
  );
  const input = screen.getByLabelText('Upload the offer as a PDF', {
    selector: 'input',
  });
  return { onFileSelect, input };
};

describe('PdfDropZone', () => {
  it('shows the title, the browse link and the limits', () => {
    setup();
    expect(screen.getByText('browse your files').tagName).toBe('LABEL');
    expect(screen.getByText('PDF · Max 5 MB')).toBeInTheDocument();
  });

  it('accepts a PDF chosen from the file picker', () => {
    const { onFileSelect, input } = setup();
    const file = pdf();
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
  });

  it('accepts a PDF by its extension when the browser gives no type', () => {
    const { onFileSelect, input } = setup();
    const file = new File(['%PDF'], 'Offer.PDF', { type: '' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
  });

  it('rejects another format with an error', () => {
    const { onFileSelect, input } = setup();
    fireEvent.change(input, {
      target: {
        files: [new File(['x'], 'cv.docx', { type: 'application/msword' })],
      },
    });
    expect(onFileSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unsupported file: upload a PDF.',
    );
  });

  it('rejects a PDF over 5 MB', () => {
    const { onFileSelect, input } = setup();
    fireEvent.change(input, {
      target: { files: [pdf('big.pdf', 6 * 1024 * 1024)] },
    });
    expect(onFileSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'File is too large. Maximum size: 5 MB.',
    );
  });

  it('clears the error once a valid file follows', () => {
    const { input } = setup();
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    fireEvent.change(input, { target: { files: [pdf()] } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('accepts a dropped PDF and highlights the zone while dragging', () => {
    const { onFileSelect } = setup();
    const zone = screen.getByTestId('pdf-drop-zone');
    fireEvent.dragEnter(zone);
    expect(zone).toHaveClass('border-accent');
    fireEvent.dragLeave(zone);
    expect(zone).not.toHaveClass('border-accent');
    const file = pdf();
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
  });

  it('ignores drops and hides the browse link when disabled', () => {
    const { onFileSelect, input } = setup({ disabled: true });
    expect(input).toBeDisabled();
    expect(screen.queryByText('browse your files')).not.toBeInTheDocument();
    fireEvent.drop(screen.getByTestId('pdf-drop-zone'), {
      dataTransfer: { files: [pdf()] },
    });
    expect(onFileSelect).not.toHaveBeenCalled();
  });
});
