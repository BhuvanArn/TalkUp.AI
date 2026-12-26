/** The same content for the clipboard, with its formatting and without. */
export interface RichText {
  html: string;
  text: string;
}

/**
 * Copies both forms, or the text alone where the browser takes only that.
 * Rejects when the clipboard refuses both. The ClipboardItem is built before
 * any await: Safari wants it in the click.
 */
export const copyRichText = async ({ html, text }: RichText): Promise<void> => {
  const { clipboard } = navigator;
  try {
    await clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      }),
    ]);
  } catch {
    // No rich clipboard here, or it was refused.
    await clipboard.writeText(text);
  }
};
