export interface DatasetMetadataItem {
  uuid: string;
  dname: string;
  lat?: Record<string, unknown> | null;
  lng?: Record<string, unknown> | null;
  depth?: Record<string, unknown> | null;
  // "cloud_optimised" or "data_index"
  type?: string;
  time?: { min_date: number; max_date: number } | null;
}

export type DatasetMetadata = Record<string, DatasetMetadataItem>;
