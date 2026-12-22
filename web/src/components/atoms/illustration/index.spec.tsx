import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Illustration } from './index';

describe('Illustration', () => {
  it('is decorative: no accessible name', () => {
    const { container } = render(<Illustration name="note" />);

    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('alt', '');
    expect(images[0]).toHaveAttribute('width', '120');
  });

  it('swaps to the dark drawing when there is one', () => {
    const { container } = render(<Illustration name="micro" size={96} />);

    const [light, dark] = container.querySelectorAll('img');
    expect(light).toHaveClass('[.dark_&]:hidden');
    expect(dark).toHaveClass('hidden', '[.dark_&]:block');
    expect(dark.src).not.toBe(light.src);
  });

  it('passes the class names to both drawings', () => {
    const { container } = render(
      <Illustration name="micro" size={96} className="size-18" />,
    );

    for (const image of container.querySelectorAll('img')) {
      expect(image).toHaveClass('size-18');
    }
  });

  it('gives the white CV sheet an edge on light surfaces only', () => {
    const { container } = render(<Illustration name="cv" />);

    const image = container.querySelector('img');
    expect(image?.className).toContain('drop-shadow');
    expect(image).toHaveClass('[.dark_&]:[filter:none]');
  });
});
