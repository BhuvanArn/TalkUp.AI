// @vitest-environment node
import { compile } from 'tailwindcss';
import tailwindEntry from 'tailwindcss/index.css?raw';
import { describe, expect, it } from 'vitest';

import appStyles from './tailwind.css?raw';

/**
 * TalkUp switches themes with a `.dark` class on <html>. Tailwind's default
 * `dark:` variant follows the computer's setting instead, so it must stay
 * overridden in tailwind.css.
 */
describe('dark: variant', () => {
  it("follows the app's .dark class, not the computer's setting", async () => {
    const { build } = await compile(appStyles, {
      loadStylesheet: async (id, base) => {
        // A second import would need its own content here, not Tailwind's.
        expect(id).toBe('tailwindcss');
        return { path: id, base, content: tailwindEntry };
      },
    });

    const css = build(['dark:underline']);

    expect(css).toContain(':where(.dark, .dark *)');
    expect(css).not.toContain('prefers-color-scheme');
  });
});
