import { initI18n } from '@/i18n';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Pin English (the source language) so text-based selectors keep matching,
// whatever the machine's locale. Tests that switch language must switch back.
initI18n({ lng: 'en' });

afterEach(() => {
  cleanup();
});

// JSDOM does not implement Element.prototype.scrollIntoView. Components that
// auto-scroll (e.g. the chat message list) call it on mount, so stub it.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  // oxlint-disable-next-line no-extend-native -- JSDOM polyfill, test setup only
  Element.prototype.scrollIntoView = () => {};
}

// JSDOM does not implement HTMLMediaElement.prototype.play which causes a noisy
// "Not implemented" warning during tests. Stub it to a no-op Promise so tests
// that call play() do not print the warning.
if (typeof HTMLMediaElement !== 'undefined') {
  const proto: any = HTMLMediaElement.prototype as any;
  if (!proto.play || !proto.play.__isStub) {
    try {
      if (!proto.play.__isStub) proto._originalPlay = proto.play;
    } catch {
      // play is a getter that throws on some JSDOM builds: keep no original.
    }
    // @ts-ignore
    proto.play = function () {
      return Promise.resolve();
    };
    proto.play.__isStub = true;
  }
}
