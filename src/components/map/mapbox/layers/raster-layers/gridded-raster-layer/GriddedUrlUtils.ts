import { DEFAULT_GRIDDED_COLORMAP } from "./TilerColormaps";

/**
 * Fills `{colormap}` in a product's legend_url. The tiler only ever returns
 * the bare colour bar; GriddedRasterLegend draws the range labels itself.
 */
export const buildGriddedLegendUrl = (
  legendTemplate?: string,
  colormap: string = DEFAULT_GRIDDED_COLORMAP
): string | undefined =>
  legendTemplate
    ? legendTemplate.split("{colormap}").join(encodeURIComponent(colormap))
    : undefined;

/**
 * Fills `{datetime}`, `{lat}` and `{lon}` in a product's point template,
 * verbatim, so the `%2B` in a multi-variable product reaches the wire as-is.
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
