import { Config } from "../constants/config";
import i18n from "../services/i18n";
import { buildDeepLinkParams } from "./buildDeepLinkParams";
import { Coords, DateFilter, Filters } from "../types";
import * as Application from "expo-application";

export const isoToFlagEmoji = (isoCode: string | null): string => {
  if (!isoCode) return "";
  return isoCode
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
};

// The calendar date a date string carries, as a local-midnight Date for the
// formatters below. The server sends date_time as a datetime in the profile's
// timezone with the current time of day attached (a date-only "2026-12-24"
// is stored as 2026-12-24T16:17:02-05:00 in America/New_York), and the date
// the user picked is the part before the "T". Converting the instant to the
// device's timezone instead moved it to the next day whenever the device is
// ahead of the profile — 00:17 on Dec 25 in Moscow — so every diary and
// observation date was off by one for a traveller, and the editor seeded
// from it saved the shifted date back. Date objects are the device's own
// "now"/picker values and stay as they are.
const calendarDate = (value: string | Date): Date => {
  if (value instanceof Date) return value;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return new Date(value);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

export const formatDate = (
  isoDate: string | Date | null | undefined,
): string => {
  if (!isoDate) return "";
  const d = calendarDate(isoDate);
  return new Intl.DateTimeFormat(i18n.language, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).format(d);
};

export const formatDateLong = (
  isoDate: string | Date | null | undefined,
): string => {
  const date = isoDate ? calendarDate(isoDate) : null;
  return date
    ? date.toLocaleDateString(i18n.language, {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "";
};

export const formatDateTime = (
  isoDate: string | Date | null | undefined,
): string => {
  if (!isoDate) return "";
  const d = isoDate instanceof Date ? isoDate : new Date(isoDate);
  return new Intl.DateTimeFormat(i18n.language, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
};

export const formatDateFilterMain = (value?: DateFilter | null): string => {
  if (!value) return i18n.t("all_period");
  if (value?.type === "range") {
    if (value?.from && value?.to)
      return `${formatDate(value?.from)} – ${formatDate(value?.to)}`;

    if (value?.from) return `${i18n.t("from")} ${formatDate(value?.from)}`;
    if (value?.to) return `${i18n.t("to")} ${formatDate(value?.to)}`;
  }
  if (value?.type === "year" && value?.year) return value.year.toString();
  if (value?.type === "today") return i18n.t("today");
  if (value?.type === "this_year") return i18n.t("this_year");

  return i18n.t("all_period");
};

export const formatDateFilterCheckboxHero = (
  value?: DateFilter | null,
): string => {
  if (!value) return i18n.t("all_period");
  if (value?.type === "range") {
    if (value?.from && value?.to)
      return `${formatDate(value?.from)} – ${formatDate(value?.to)}`;

    if (value?.from) return `${i18n.t("from")} ${formatDate(value?.from)}`;
    if (value?.to) return `${i18n.t("to")} ${formatDate(value?.to)}`;
  }
  if (value?.type === "year" && value?.year) return value.year.toString();
  if (value?.type === "today") return i18n.t("today");
  if (value?.type === "this_year") return String(new Date().getFullYear());

  return i18n.t("all_period");
};

export const normalizeValue = (
  value: string | null | undefined,
  allowed_values: string[],
): string | null => {
  if (!allowed_values.length) {
    return null;
  }
  if (!value || !allowed_values.includes(value)) {
    return allowed_values[0];
  }
  return value;
};

const addOneDay = (dateStr: string | null | undefined): string | null => {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + 1);
  return toDateOnly(d);
};

export const toDateOnly = (
  date: Date | string | null | undefined,
): string | null => {
  if (!date) return null;
  const d = calendarDate(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const buildDateParams = (
  date: DateFilter | undefined,
): Record<string, string | null> => {
  if (!date || date.type === "all") return {};

  switch (date.type) {
    case "today": {
      const today = toDateOnly(new Date());
      return { date_time_min: today, date_time_max: addOneDay(today) };
    }
    case "this_year": {
      const year = new Date().getFullYear();
      return {
        date_time_min: `${year}-01-01`,
        date_time_max: `${year + 1}-01-01`,
      };
    }
    case "year": {
      if (!date.year) return {};
      const y = date.year;
      return {
        date_time_min: `${y}-01-01`,
        date_time_max: `${y + 1}-01-01`,
      };
    }
    case "range": {
      return {
        ...(date.from && { date_time_min: date.from }),
        ...(date.to && { date_time_max: addOneDay(date.to) }),
      };
    }
    default:
      return {};
  }
};

export const cleanFilters = (filters: Filters): Filters =>
  Object.fromEntries(Object.entries(filters).filter(([_, v]) => v != null));

export const langBaseUrl = () => {
  const lang = i18n.language || "en";
  if (i18n.language === "en") return Config.baseUrl;
  return `${Config.baseUrl}/${lang}`;
};

export const buildShareUrl = (
  path: string,
  filters: Filters | null = null,
  sort: string | null = null,
): string => {
  const base = `${langBaseUrl()}/${path}`;

  if (!filters && !sort) return base;

  const params = {
    ...(buildDeepLinkParams(filters, sort) || {}),
    share: 1,
  };

  const query = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v != null)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

  return query ? `${base}?${query}` : base;
};

export const formatDateShort = (
  dateStr: string | null,
): { d: string; y: string } | null => {
  if (!dateStr) return null;

  const date = calendarDate(dateStr);
  const d = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "short",
  }).format(date);

  return {
    d,
    y: String(date.getFullYear()),
  };
};

export const formatMonthLabel = (isoStr: string | null | undefined): string => {
  if (!isoStr) return "";
  const d = calendarDate(isoStr);
  return d.toLocaleDateString(i18n.language, {
    month: "short",
    year: "numeric",
  });
};

export const formatDayLabel = (isoStr: string | null | undefined): string => {
  if (!isoStr) return "";
  const d = calendarDate(isoStr);
  return d.toLocaleDateString(i18n.language, {
    day: "numeric",
    month: "short",
  });
};

export const stableStringify = (
  obj: Record<string, unknown> | null | undefined,
): string | null => {
  if (!obj) return null;

  return JSON.stringify(
    Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        const value = obj[key];

        if (value !== undefined) {
          acc[key] = value;
        }

        return acc;
      }, {}),
  );
};

export const getFullVersion = () => {
  const version = Application.nativeApplicationVersion ?? "—";
  const build = Application.nativeBuildVersion;
  return build ? `${version} (${build})` : version;
};

export const normalizeDistance = (distance: number): string =>
  distance >= 1000
    ? `~${(distance / 1000).toFixed(1)} ${i18n.t("km")}`
    : `~${distance} ${i18n.t("m")}`;

/**
 * The great-circle distance between two points, in km. Both are in [lng, lat]
 * order, as everywhere in `Coords`.
 *
 * Needed for rough decisions of "have we moved far" (see App.tsx: whether it is
 * worth asking the backend to resolve the country from the coordinates again). To
 * show distances to the user take the value from the server — it computes them
 * with PostGIS.
 */
export const distanceKm = (a: Coords, b: Coords): number => {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

// Buckets GPS coordinates to ~10m precision (4 decimals) so a fresh fix that
// differs only by natural GPS jitter still produces the same query key —
// used exclusively for cache/query-key identity, never for the actual
// request sent to the server (see hooks/useList.ts's locationKey and the
// PlacesDropdown call sites in useDropdownQuery consumers).
export const roundCoords = (
  coords: Coords | null | undefined,
  precision = 4,
): Coords | null => {
  if (!coords) return null;
  const factor = 10 ** precision;
  return [
    Math.round(coords[0] * factor) / factor,
    Math.round(coords[1] * factor) / factor,
  ];
};
