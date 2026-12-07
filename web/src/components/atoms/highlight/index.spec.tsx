import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Highlight } from './index';

const marks = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('mark')).map((m) => m.textContent);

describe('Highlight', () => {
  it('renders the text untouched without a query', () => {
    const { container } = render(<Highlight text="Qonto" query="  " />);
    expect(container.textContent).toBe('Qonto');
    expect(marks(container)).toEqual([]);
  });

  it('marks every match, keeping the original case and accents', () => {
    const { container } = render(
      <Highlight text="École de l'école" query="ECOLE" />,
    );
    expect(container.textContent).toBe("École de l'école");
    expect(marks(container)).toEqual(['École', 'école']);
  });

  it('maps a match across an accent back to the original text', () => {
    const { container } = render(
      <Highlight text="Développeur backend" query="devel" />,
    );
    expect(marks(container)).toEqual(['Dével']);
    expect(container.textContent).toBe('Développeur backend');
  });
});
