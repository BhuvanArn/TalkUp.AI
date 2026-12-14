import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  TALI_ATTACHMENT_ACCEPT,
  checkTaliFile,
  taliAttachmentMeta,
  taliFileError,
  taliFileErrorText,
  taliFileKind,
} from './attachments';
import type { TaliAttachment } from './types';

const t = i18next.getFixedT('en', 'app');
const file = (name: string, type = '', size = 10) =>
  new File([new Uint8Array(size)], name, { type });

const pdf: TaliAttachment = {
  attachmentId: 'f1',
  kind: 'pdf',
  fileName: 'Grille.pdf',
  pages: 1,
  pagesRead: null,
  readBy: 'text',
  truncated: false,
};

describe('Tali files', () => {
  it('reads the kind from the type, then from the extension', () => {
    expect(taliFileKind(file('a', 'application/pdf'))).toBe('pdf');
    expect(taliFileKind(file('Photo.JPEG'))).toBe('image');
    expect(taliFileKind(file('scan.webp', ''))).toBe('image');
    expect(taliFileKind(file('lettre.docx'))).toBeNull();
    expect(taliFileKind(file('noextension'))).toBeNull();
  });

  it('refuses another format or more than 10 MB before the upload', () => {
    expect(checkTaliFile(file('a.mov', 'video/quicktime'))).toBe(
      'file.type_unsupported',
    );
    expect(checkTaliFile(file('a.pdf', '', 10 * 1024 * 1024 + 1))).toBe(
      'file.too_large',
    );
    expect(checkTaliFile(file('a.pdf', '', 10 * 1024 * 1024))).toBeNull();
  });

  it('offers the picker the extensions and the types', () => {
    expect(TALI_ATTACHMENT_ACCEPT.split(',')).toEqual(
      expect.arrayContaining(['.pdf', '.jpeg', 'image/webp']),
    );
  });

  it('knows only the codes of the server', () => {
    expect(taliFileError('pdf.too_many_pages')).toBe('pdf.too_many_pages');
    expect(taliFileError('tali.not_found')).toBeNull();
    expect(taliFileError(undefined)).toBeNull();
  });

  it('says why a file was refused', () => {
    expect(taliFileErrorText('image.unreadable', t, '')).toBe(
      'Tali couldn’t read this image.',
    );
    expect(taliFileErrorText('image.too_large', t, '')).toBe(
      'Image too large: 50 megapixels at most. Shrink it, then try again.',
    );
    expect(taliFileError('image.too_large')).toBe('image.too_large');
    expect(taliFileErrorText('file.too_many', t, '')).toBe(
      'Tali reads 3 files per message at most.',
    );
    expect(taliFileErrorText('file.unreadable', t, '')).toBe(
      'Tali found no text in this file.',
    );
  });

  it.each([
    [{}, 'PDF, 1 page'],
    [{ pages: 3 }, 'PDF, 3 pages'],
    [{ readBy: 'ocr', pages: 2 }, 'Scan: 2 pages read'],
    [
      { readBy: 'ocr', pages: 9, pagesRead: 3 },
      'Scan: pages 1 to 3 read out of 9',
    ],
    [{ truncated: true, pages: 18 }, 'PDF, 18 pages, partly read'],
    [
      { kind: 'image', pages: null, readBy: 'vision' },
      'Image described by Tali',
    ],
  ] as const)('says what was read of %o', (patch, expected) => {
    expect(taliAttachmentMeta({ ...pdf, ...patch }, t)).toBe(expected);
  });

  it('writes the French with its spaces', () => {
    const fr = i18next.getFixedT('fr', 'app');
    expect(
      taliAttachmentMeta({ ...pdf, readBy: 'ocr', pages: 9, pagesRead: 3 }, fr),
    ).toBe('Scan\u00a0: pages 1 à 3 lues sur 9');
  });
});
