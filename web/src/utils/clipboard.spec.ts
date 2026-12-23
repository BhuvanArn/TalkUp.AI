import { afterEach, describe, expect, it, vi } from 'vitest';

import { copyRichText } from './clipboard';

describe('copyRichText (#377)', () => {
  const content = { html: '<h1>a</h1>', text: 'a' };
  const write = vi.fn();
  const writeText = vi.fn();
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const clipboard = (value: object) =>
    Object.defineProperty(navigator, 'clipboard', {
      value,
      configurable: true,
    });
  const withClipboardItem = () =>
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(public items: Record<string, Blob>) {}
      },
    );

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies both forms', async () => {
    withClipboardItem();
    clipboard({ write, writeText });
    await copyRichText(content);

    const [[item]] = write.mock.calls[0];
    expect(Object.keys(item.items).sort()).toEqual(['text/html', 'text/plain']);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the text where the browser takes nothing else', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    clipboard({ writeText });
    await copyRichText(content);

    expect(writeText).toHaveBeenCalledWith('a');
  });

  it('copies the text when the formatting is refused', async () => {
    withClipboardItem();
    write.mockRejectedValue(new Error('refused'));
    clipboard({ write, writeText });
    await copyRichText(content);

    expect(writeText).toHaveBeenCalledWith('a');
  });

  it('says that nothing was copied when both are refused', async () => {
    withClipboardItem();
    write.mockRejectedValue(new Error('refused'));
    writeText.mockRejectedValue(new Error('refused'));
    clipboard({ write, writeText });

    await expect(copyRichText(content)).rejects.toThrow('refused');
  });
});
