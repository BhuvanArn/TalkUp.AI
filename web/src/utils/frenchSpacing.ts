/**
 * Makes unbreakable the space French puts before "?" or "%" and inside « », so
 * that the mark never ends up alone on a line. For text the AI wrote: ours has
 * the right space already. Leaves English unchanged. Display only: a roadmap
 * step or point is known by its exact text.
 */
export const frenchSpacing = (text: string): string =>
  text.replace(/ ([?!:;»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
