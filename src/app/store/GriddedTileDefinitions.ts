export type TileType = "visual" | "data";

export interface TileProduct {
  // "<dataset>:<variable>", e.g. "model_sea_level_anomaly_gridded_realtime:gsla"
  id: string;
  variable?: string | string[];
  tile_types?: TileType[];
  // true = discrete flag values, false = continuous, null = DAS can't tell yet.
  categorical?: boolean | null;
  // Full UTC datetimes, e.g. "2024-01-01T00:00:00Z"
  available_dates?: string[];
  full_date_range?: { start?: string; end?: string };
  // Full UTC datetimes. The dataset's original span, could be wider than available_dates for some products.
  original_date_range?: { start?: string; end?: string };
  visual_tile_url_template?: string;
  legend_url?: string;
  visual_manifest_url_template?: string;
  point_url_template?: string;
}

export interface TileProductsResponse {
  products?: TileProduct[];
}

// Per-date visual-tile manifest
export interface TileManifest {
  // Scalar products only: [min, max] of the date's data, entries null when empty.
  valueRange?: (number | null)[] | null;
  // Variable units, e.g. "m"; absent for categorical or unitless variables.
  valueUnit?: string | null;
  // Categorical products only.
  flagValues?: number[] | null;
  // Categorical products only, one per flag value when the dataset has them.
  flagMeanings?: string[] | null;
}

export interface TileManifestRequest {
  // The product's visual_manifest_url_template, with a {datetime} token.
  manifestTemplate: string;
  datetime: string;
}

export type GriddedValueRange = [number, number];

export interface GriddedRasterProduct {
  id: string;
  label: string;
  variable?: string;
  tileTemplate: string;
  // Full UTC datetimes, e.g. "2024-01-01T00:00:00Z", ascending, de-duplicated by calendar day, non-empty.
  dates: string[];
  // Slider rail ends (UTC-day epoch ms) from original_date_range; absent when missing or invalid.
  dateRange?: { start: number; end: number };
  // Colormap used for both the tiles and the legend.
  colormap: string;
  // Discrete flag values: never sent a rescale, legend has no range labels.
  categorical: boolean;
  // Fixed colour range; absent means the server scales each date to its own min/max.
  rescale?: GriddedValueRange;
  legendTemplate?: string;
  manifestTemplate?: string;
  pointTemplate?: string;
}

export interface TilePointValueRequest {
  // The product's point_url_template, with {datetime}, {lat} and {lon} tokens.
  pointTemplate: string;
  datetime: string;
  lat: number;
  lon: number;
}

export interface TilePointVariableValue {
  value: number | null;
  units?: string;
}

export interface TilePointValueResponse {
  lat?: number;
  lon?: number;
  variables?: Record<string, TilePointVariableValue>;
}
