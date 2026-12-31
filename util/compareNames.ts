import i18n from "../services/i18n";

const STARTS_WITH_LATIN = /^[a-z\u00C0-\u024F]/i;

// Alphabetical order of names, the same as the server's (`alphabetical` in the
// backend's api/models.py). In the Russian interface it runs а-я, then a-z: a
// species with no Russian name shows its Latin one, and those would otherwise
// open the list (Notion #573). The script is compared here rather than left to
// localeCompare(…, "ru"), so that the order does not depend on the collation
// data of the device's JS engine.
export const compareNames = (
  a: string,
  b: string,
  language: string = i18n.language,
): number => {
  if (language === "ru") {
    const byScript =
      Number(STARTS_WITH_LATIN.test(a)) - Number(STARTS_WITH_LATIN.test(b));
    if (byScript !== 0) return byScript;
  }
  return a.localeCompare(b, language);
};
