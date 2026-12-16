import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Highlight } from './index';
import { splitMatches } from './split-matches';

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

  it('marks several terms, preferring the longest expression', () => {
    const { container } = render(
      <Highlight
        text="Du coup, j’avoue."
        terms={['coup', 'du coup', "j'avoue"]}
      />,
    );
    expect(marks(container)).toEqual(['Du coup', 'j’avoue']);
    expect(container.textContent).toBe('Du coup, j’avoue.');
  });

  it('marks whole words only when asked', () => {
    const text = 'Bonjour. Euh, bon, voilà.';
    const { container } = render(
      <Highlight text={text} terms={['bon', 'euh']} wholeWords />,
    );
    expect(marks(container)).toEqual(['Euh', 'bon']);
    expect(container.textContent).toBe(text);
  });

  it('keeps its place after a letter whose lower case is longer', () => {
    const { container } = render(
      <Highlight text="İstanbul, euh, İzmir" terms={['euh']} wholeWords />,
    );
    expect(marks(container)).toEqual(['euh']);
    expect(container.textContent).toBe('İstanbul, euh, İzmir');
  });

  it('marks the positive terms apart, the others winning a tie', () => {
    const { container } = render(
      <Highlight
        text="Merci, euh, c’est clair."
        terms={['euh', 'clair']}
        okTerms={['merci', 'Clair']}
        wholeWords
      />,
    );
    expect(marks(container)).toEqual(['Merci', 'euh', 'clair']);
    expect(
      [...container.querySelectorAll('mark')].map((mark) =>
        mark.classList.contains('bg-success-weak'),
      ),
    ).toEqual([true, false, false]);
  });

  it('marks positive terms on their own', () => {
    const { container } = render(
      <Highlight text="Merci." okTerms={['merci']} />,
    );
    expect(container.querySelector('mark')).toHaveClass('bg-success-weak');
  });

  it('reports only the terms that matched', () => {
    expect(
      splitMatches('Bonjour, Euh.', ['bon', 'euh'], { wholeWords: true }).found,
    ).toEqual(['euh']);
    expect(splitMatches('Oui.', []).parts).toEqual([
      { text: 'Oui.', match: false },
    ]);
  });
});
