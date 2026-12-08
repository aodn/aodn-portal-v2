/**
 * Fills `{datetime}`, `{lat}` and `{lon}` in a product's point template,
 * verbatim, so the `%2B` in a multi-variable product reaches the wire as-is.
 *
 * Lives next to the store so `seo:artifacts` can load the search thunks
 * without importing the map layer (DOMPurify, mapbox).
 */
export const buildGriddedPointUrl = (
  pointTemplate: string | undefined,
  datetime: string | undefined,
  lat: number,
  lon: number
): string | undefined =>
  pointTemplate && datetime
    ? pointTemplate
        .split("{datetime}")
        .join(datetime)
        .split("{lat}")
        .join(String(lat))
        .split("{lon}")
        .join(String(lon))
    : undefined;

/** Fills `{datetime}` in a product's manifest template, verbatim. */
export const buildGriddedManifestUrl = (
  manifestTemplate?: string,
  datetime?: string
): string | undefined =>
  manifestTemplate && datetime
    ? manifestTemplate.split("{datetime}").join(datetime)
    : undefined;
