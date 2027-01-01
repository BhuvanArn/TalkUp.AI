/** The day of a simulation, in full: "14 juin", "June 14". */
export const practiceDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(
    new Date(iso),
  );
