import { describe, expect, it } from 'vitest';

import { cleanOfferText } from './offer-text';

// The same cases as server/src/common/utils/pastedText.spec.ts: the web must
// count what the server keeps.
describe('cleanOfferText', () => {
  it('composes an NFD text as the server does', () => {
    const nfd = 'Inge\u0301nieur '.repeat(9).trim();
    expect(nfd.length).toBe(98);
    expect(cleanOfferText(nfd).length).toBe(89);
  });

  it('drops bidi isolates, marks and controls', () => {
    expect(
      cleanOfferText('\u2066Qonto\u2069 \u200EParis\u200F\u0000\u0007\u009F'),
    ).toBe('Qonto Paris');
  });

  it('keeps ZWNJ and ZWJ', () => {
    expect(cleanOfferText('a\u200Cb \uD83D\uDC69\u200D\uD83D\uDCBB')).toBe(
      'a\u200Cb \uD83D\uDC69\u200D\uD83D\uDCBB',
    );
  });

  it('turns form feeds and CRLF into line breaks, one blank line at most', () => {
    expect(cleanOfferText(' page one\fpage two\r\n\r\n\r\n\u2028end\t ')).toBe(
      'page one\npage two\n\nend',
    );
  });
});
