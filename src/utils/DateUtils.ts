import dayjs, { Dayjs, getAppTimezone } from "@/utils/DayjsUtils";
import { dateDefault } from "@/components/common/constants";

export type DateInput = string | number | Date | Dayjs | null | undefined;

/** Instant in the app timezone (`setAppTimezone` / UTC by default). */
export const toAppDayjs = (value?: DateInput, format?: string): Dayjs => {
  if (value === undefined) {
    return dayjs.tz();
  }
  if (format && typeof value === "string") {
    return dayjs.tz(value, format, getAppTimezone());
  }
  return dayjs.tz(value);
};

/**
 * The single entry point for rendering a date to the user.
 *
 * Defaults to `dateDefault.DISPLAY_FORMAT` ("DD MMM YYYY"). Pass `format`
 * only when a screen genuinely needs something else — don't reach for
 * `.format()` at the call site, or the default stops being a default.
 *
 * @example
 * formatDate("2021-08-01T00:00:00.000Z");        // "01 Aug 2021"
 * formatDate(undefined, undefined, "N/A");        // "N/A"
 */
export const formatDate = (
  value: DateInput,
  format: string = dateDefault.DISPLAY_FORMAT,
  fallback: string = ""
): string => {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    const d = dayjs.isDayjs(value) ? value : toAppDayjs(value);
    return d.isValid() ? d.format(format) : fallback;
  } catch {
    // dayjs.tz() throws (rather than returning an invalid Dayjs) on a
    // genuinely unparseable string — formatDate must tolerate that too.
    return fallback;
  }
};

interface FormatDateRangeOptions {
  format?: string;
  separator?: string;
  fallback?: string;
}

/**
 * Renders a pair of dates as one string, e.g. "01 Jan 2021 to 31 Dec 2021".
 * Each end falls back independently, so a half-open range still reads sensibly.
 */
export const formatDateRange = (
  start: DateInput,
  end: DateInput,
  options: FormatDateRangeOptions = {}
): string => {
  const { format, separator = " to ", fallback = "" } = options;
  return `${formatDate(start, format, fallback)}${separator}${formatDate(end, format, fallback)}`;
};

/** Calendar Y-M-D of `date` as UTC midnight (date-only pickers). */
export const toUtcStartOfDay = (date: Dayjs): Dayjs =>
  dayjs.utc(date.format(dateDefault.DATE_FORMAT)).startOf("day");

/** Calendar Y-M-D of `date` as UTC 23:59:59.999. */
export const toUtcEndOfDay = (date: Dayjs): Dayjs =>
  toUtcStartOfDay(date).hour(23).minute(59).second(59).millisecond(999);

/** CQL / WMS datetimes: UTC wall clock plus a literal Z. */
export const formatUtcDateTime = (
  value: string | number | Date | Dayjs
): string => dayjs.utc(value).format(dateDefault.DATE_TIME_FORMAT);

/**
 * Renders a date *and* its time of day, in UTC.
 *
 * Use this wherever the time of day carries meaning — an observation instant,
 * a WMS time-axis value — and formatDate() would silently throw it away.
 *
 * @example
 * formatDateTime("2021-08-01T22:00:00.000Z"); // "01 Aug 2021 22:00 UTC"
 */
export const formatDateTime = (
  value: DateInput,
  format: string = dateDefault.UTC_DATE_TIME_DISPLAY_FORMAT,
  fallback: string = ""
): string => {
  if (value === null || value === undefined || value === "") return fallback;
  const date = dayjs.utc(value);
  return date.isValid() ? date.format(format) : fallback;
};

/**
 * Renders a metadata creation/revision date with its time, forced to UTC and
 * labelled GMT+0000. Scoped to GeoNetwork metadata dates on purpose — don't
 * reuse this as a general "date with time" formatter, reach for
 * formatDateTime() instead.
 *
 * TODO: hard code using GMT+0000 for now. Change the implementation after
 *  the timezone issue in GeoNetwork is resolved.
 *
 * @example
 * formatMetadataDate("2021-08-01T00:00:00.000Z"); // "Sun 01 Aug 2021 00:00:00 GMT+0000"
 */
export const formatMetadataDate = (dateString: DateInput): string =>
  formatDateTime(dateString, dateDefault.METADATA_DISPLAY_FORMAT);

/*
 * TODO: dayjs bug, still present in 1.11.23. Before 1970 the timezone plugin
 * gets the offset of a .999 ms instant wrong, so `date.endOf("day")` drifts
 * into a neighbouring day (e.g. a 27 Feb 1969 end date became 26 Feb 1969).
 * Fix pending in https://github.com/iamkun/dayjs/pull/3227.
 *
 * Once a dayjs release includes that fix, upgrade dayjs, restore this original
 * implementation and delete the workaround below. The pre-1970 tests in
 * DateUtils.test.ts and DateSlider.test.tsx confirm the upgrade.
 *
 * export const dayjsToUnixMs = (
 *   date: Dayjs,
 *   endOfDay: boolean = false
 * ): number => {
 *   return endOfDay ? date.endOf("day").valueOf() : date.valueOf();
 * };
 */

/**
 * Timezone `date` belongs to, as `date.endOf("day")` sees it: UTC for
 * `dayjs.utc`, the zone bound by `dayjs.tz`, otherwise the host zone.
 * dayjs has no public getter, so this reads the timezone plugin's private
 * `$x.$timezone` (MUI X's AdapterDayjs does the same). Remove with the
 * workaround below.
 */
const getDayjsTimezone = (date: Dayjs): string => {
  if (date.isUTC()) return "UTC";
  const { $x } = date as Dayjs & { $x?: { $timezone?: string } };
  return $x?.$timezone ?? dayjs.tz.guess();
};

// Workaround: end of day is next midnight in the input's own timezone minus
// 1 ms, the same instant `date.endOf("day")` should return.
export const dayjsToUnixMs = (
  date: Dayjs,
  endOfDay: boolean = false
): number => {
  if (!endOfDay) return date.valueOf();
  const nextDay = dayjs
    .utc(date.format(dateDefault.DATE_FORMAT))
    .add(1, "day")
    .format(dateDefault.DATE_FORMAT);
  return (
    dayjs
      .tz(nextDay, dateDefault.DATE_FORMAT, getDayjsTimezone(date))
      .valueOf() - 1
  );
};

/** Unix ms → Dayjs in the app timezone. Inverse of {@link dayjsToUnixMs}. */
export const unixMsToAppDayjs = (value: number): Dayjs => dayjs.tz(value);

/** Live "now" in the app timezone (`dateDefault.max`). */
export const getAppMaxDate = (): Dayjs => dateDefault.max;

/** Calendar day → YYYYMMDD integer. */
export const dayjsToDayPeriod = (d: Dayjs): number =>
  d.year() * 10000 + (d.month() + 1) * 100 + d.date();

/**
 * Instant in UTC, whatever the app timezone is set to
 */
export const toUtcDayjs = (value?: DateInput, format?: string): Dayjs => {
  if (value === undefined) return dayjs.utc();
  if (format && typeof value === "string") return dayjs.utc(value, format);
  return dayjs.utc(value);
};

/**
 * Renders a date-only string in the viewer's local (browser) timezone —
 * as opposed to formatDate()/toAppDayjs(), which use the app timezone (UTC).
 * Companion to formatLocalTime(); see the downloads status table's Local/UTC toggle.
 *
 * Deliberately `toUtcDayjs(value).tz(zone)` (parse as an instant, then reproject)
 * rather than the static `dayjs.tz(value, zone)` — the latter parses the string's
 * clock digits as if they were already wall-clock time *in* `zone`, which silently
 * shifts the instant for anything but a zero offset.
 */
export const formatLocalDate = (
  value: DateInput,
  format: string = dateDefault.DISPLAY_FORMAT,
  fallback: string = ""
): string => {
  if (value === null || value === undefined || value === "") return fallback;
  const date = toUtcDayjs(value).tz(dayjs.tz.guess());
  return date.isValid() ? date.format(format) : fallback;
};

/**
 * Renders a time of day plus its short zone abbreviation (e.g. "14:32:10 AEST"),
 * in the viewer's local (browser) timezone. Companion to formatLocalDate().
 */
export const formatLocalTime = (
  value: DateInput,
  fallback: string = ""
): string => {
  if (value === null || value === undefined || value === "") return fallback;
  const zone = dayjs.tz.guess();
  const date = toUtcDayjs(value).tz(zone);
  if (!date.isValid()) return fallback;
  const zoneLabel = date.offsetName("short") ?? zone;
  return `${date.format(dateDefault.LOCAL_TIME_DISPLAY_FORMAT)} ${zoneLabel}`;
};

/** Calendar month → YYYYMM integer. */
export const dayjsToMonthPeriod = (d: Dayjs): number =>
  d.year() * 100 + (d.month() + 1);

/**
 * Strict "YYYY-MM-DD" day key → Unix ms at UTC midnight, or undefined if the
 * key isn't a real calendar day. The key is read as UTC, not local time.
 */
export const utcDayKeyToUnixMs = (key: string): number | undefined => {
  const parsed = dayjs.utc(key, dateDefault.DATE_FORMAT, true);
  return parsed.isValid() ? parsed.valueOf() : undefined;
};

/**
 * Strict full UTC datetime ("YYYY-MM-DDTHH:mm:ssZ") → its calendar day key
 * ("YYYY-MM-DD"), or undefined if it isn't a real calendar day or doesn't
 * match that exact shape.
 */
export const utcIsoToDayKey = (value: string): string | undefined => {
  const parsed = dayjs.utc(value, "YYYY-MM-DDTHH:mm:ss[Z]", true);
  return parsed.isValid() ? parsed.format(dateDefault.DATE_FORMAT) : undefined;
};
