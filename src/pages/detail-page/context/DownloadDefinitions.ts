import { BBox, MultiPolygon } from "geojson";
import { Dayjs } from "@/utils/DayjsUtils";

export enum DownloadConditionType {
  BBOX = "bbox",
  POLYGON = "polygon",
  POINT = "point",
  DATE_RANGE = "date_range",
  FORMAT = "format",
  KEY = "key",
}
export enum SubsettingType {
  TimeSlider = "TimeSlider",
  DrawRect = "DrawRect",
}

/**
 * Live evaluation context for condition.support().
 * Prefer calling isSubsettingSupported so layer/capabilities stay current.
 */
export type ConditionSupportContext = {
  isSubsettingSupported: (type: SubsettingType) => boolean;
};

export type ConditionSupportFn = (ctx: ConditionSupportContext) => boolean;

const alwaysSupported: ConditionSupportFn = () => true;

const timeSliderSupported: ConditionSupportFn = ({ isSubsettingSupported }) =>
  isSubsettingSupported(SubsettingType.TimeSlider);

const drawRectSupported: ConditionSupportFn = ({ isSubsettingSupported }) =>
  isSubsettingSupported(SubsettingType.DrawRect);

export interface IDownloadCondition {
  type: DownloadConditionType;
  id: string;
  /**
   * Whether this condition type is supported for the current map layer /
   * capabilities. Evaluated at render time — do not cache the result.
   */
  support: ConditionSupportFn;
}

export interface IDownloadConditionCallback {
  removeCallback?: () => void;
}

// TODO: will support multi polygons later. currently only for 1 bbox
// No citation or usage constraints here. They are long text, so ogcapi
// looks them up by uuid.
export interface DatasetDownloadRequest {
  inputs: {
    uuid: string;
    key: string;
    recipient: string;
    start_date: string;
    end_date: string;
    multi_polygon: MultiPolygon | string;
    output_format: string;
    data_usage?: {
      purposes: string[];
      sectors: string[];
      allow_contact: boolean | null;
    };
    collection_title?: string;
    full_metadata_link?: string;
    estimated_size_bytes?: number;
  };
  outputs: object;
  subscriber: {
    successUri: string;
    inProgressUri: string;
    failedUri: string;
  };
}

export const getValidEstimatedSizeBytes = (
  estimatedSizeBytes?: number | null
): number | undefined =>
  Number.isInteger(estimatedSizeBytes) &&
  estimatedSizeBytes !== undefined &&
  estimatedSizeBytes !== null &&
  estimatedSizeBytes >= 0
    ? estimatedSizeBytes
    : undefined;

export class DateRangeCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type: DownloadConditionType = DownloadConditionType.DATE_RANGE;
  id: string;
  start: string;
  end: string;
  support: ConditionSupportFn = timeSliderSupported;
  removeCallback?: () => void;

  constructor(
    id: string,
    start: string,
    end: string,
    removeCallback?: () => void
  ) {
    this.id = id;
    this.start = start;
    this.end = end;
    this.removeCallback = removeCallback;
  }
}

export class BBoxCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type: DownloadConditionType;
  bbox: BBox;
  id: string;
  support: ConditionSupportFn = drawRectSupported;
  removeCallback?: () => void;

  constructor(
    id: string,
    bbox: BBox,
    removeCallback?: () => void,
    public selectionOrder?: number
  ) {
    this.type = DownloadConditionType.BBOX;
    this.id = id;
    this.bbox = bbox;
    this.removeCallback = removeCallback;
  }
}

export class PolygonCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type: DownloadConditionType = DownloadConditionType.POLYGON;
  coordinates: [number, number][];
  id: string;
  support: ConditionSupportFn = drawRectSupported;
  removeCallback?: () => void;

  constructor(
    id: string,
    coordinates: [number, number][],
    removeCallback?: () => void,
    public selectionOrder?: number
  ) {
    this.id = id;
    this.coordinates = coordinates;
    this.removeCallback = removeCallback;
  }
}

// One location the user pinned on the map, as [lon, lat]
export class PointCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type: DownloadConditionType = DownloadConditionType.POINT;
  point: [number, number];
  id: string;
  support: ConditionSupportFn = drawRectSupported;
  removeCallback?: () => void;

  constructor(
    id: string,
    point: [number, number],
    removeCallback?: () => void,
    public selectionOrder?: number
  ) {
    this.id = id;
    this.point = point;
    this.removeCallback = removeCallback;
  }
}

export class FormatCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type: DownloadConditionType = DownloadConditionType.FORMAT;
  id: string;
  format: string;
  support: ConditionSupportFn = alwaysSupported;
  removeCallback?: () => void;

  constructor(id: string, format: string, removeCallback?: () => void) {
    this.id = id;
    this.format = format;
    this.removeCallback = removeCallback;
  }
}

export class KeyCondition
  implements IDownloadCondition, IDownloadConditionCallback
{
  type = DownloadConditionType.KEY;
  id: string;
  key: string;
  support: ConditionSupportFn = alwaysSupported;
  removeCallback?: () => void;

  constructor(id: string, key: string, removeCallback?: () => void) {
    this.id = id;
    this.key = key;
    this.removeCallback = removeCallback;
  }
}

export type WFSDownloadRequest = {
  uuid: string;
  layerName: string;
  downloadConditions: IDownloadCondition[];
};

export type CoEstimateRequest = {
  uuid: string;
  downloadConditions: IDownloadCondition[];
};

export type DownloadCondition = {
  downloadConditions: IDownloadCondition[];
  getAndSetDownloadConditions: (
    type: DownloadConditionType,
    conditions: IDownloadCondition[]
  ) => IDownloadCondition[];
  removeDownloadCondition: (condition: IDownloadCondition) => void;
};

/** Live map-layer subsetting capabilities published by MapPanel. */
export type MapSubsettingCapabilities = {
  selectedLayerId: string | null;
  /** Effective calendar-day bounds displayed by the map time slider. */
  timeRangeBounds: { min: string; max: string } | null;
  /** null = PMTiles metadata not loaded yet; false = timeless tiles */
  pmtilesHasTime: boolean | null;
  geoServerHasTime: boolean;
  geoServerDrawRect: boolean;
  isSupportPMTiles: boolean;
  downloadServiceAvailable: boolean;
  /** A `rel=summary` link, i.e. zarr / parquet data behind the record. */
  hasCloudOptimisedData: boolean;
  /** The selected gridded raster product advertises at least one day. */
  griddedRasterHasDates: boolean;
  /**
   * Original NetCDFs download: at least one file has time. null = unknown
   * (another download, still loading, or the call failed), so the map layer
   * decides.
   */
  originalNetcdfsHasTime: boolean | null;
  /** Same as above, for a bounding box. */
  originalNetcdfsHasSpatial: boolean | null;
};

export const defaultMapSubsettingCapabilities: MapSubsettingCapabilities = {
  selectedLayerId: null,
  timeRangeBounds: null,
  pmtilesHasTime: null,
  geoServerHasTime: false,
  geoServerDrawRect: false,
  isSupportPMTiles: false,
  downloadServiceAvailable: false,
  hasCloudOptimisedData: false,
  griddedRasterHasDates: false,
  originalNetcdfsHasTime: null,
  originalNetcdfsHasSpatial: null,
};

/** What the files of an original NetCDFs download cover. */
export type OriginalNetcdfsCoverage = {
  /** At least one file has time. */
  hasTime: boolean;
  /** First and last day of the files. Unset when there is no valid range. */
  timeRange?: { min: Dayjs; max: Dayjs };
  /** At least one file has a bounding box. */
  hasSpatial: boolean;
};

/**
 * Single source of truth for map menu + download subsetting UI visibility.
 * Layer-aware: GeoServer time does not imply PMTiles time (and vice versa).
 */
export const evaluateSubsettingSupport = (
  type: SubsettingType,
  caps: MapSubsettingCapabilities,
  layerNames: { PMTiles: string; GeoServer: string; GriddedRaster?: string }
): boolean => {
  const isPMTilesSelected =
    caps.isSupportPMTiles && caps.selectedLayerId === layerNames.PMTiles;
  const isGeoServerSelected = caps.selectedLayerId === layerNames.GeoServer;
  const isGriddedRasterSelected =
    layerNames.GriddedRaster !== undefined &&
    caps.selectedLayerId === layerNames.GriddedRaster;

  switch (type) {
    case SubsettingType.TimeSlider:
      // Original NetCDFs: the files decide, not the map layer. A file
      // without time is always in the list, so the filter only helps when
      // some file has time.
      if (caps.originalNetcdfsHasTime !== null) {
        return caps.originalNetcdfsHasTime;
      }
      // PMTiles density is filtered by date range from `.metadata` coverage.
      // Timeless tiles (`has_time: false`) have no real temporal dimension.
      if (isPMTilesSelected && caps.pmtilesHasTime === false) return false;
      // Cloud optimised data (zarr / parquet) always supports datetime
      // subsetting for download, independent of which layer the map renders
      // The gridded raster term is an OR only, never a branch that can return
      // false: `hasCloudOptimisedData` already makes this true for every
      // gridded zarr record, so this must not be able to hide the clock icon
      // for a record that shows it today.
      return (
        caps.hasCloudOptimisedData ||
        isPMTilesSelected ||
        (isGeoServerSelected && caps.geoServerHasTime) ||
        (isGriddedRasterSelected && caps.griddedRasterHasDates)
      );
    case SubsettingType.DrawRect:
      // Same as above - cloud optimised downloads always accept a spatial
      // filter. Checked before `downloadServiceAvailable`, which starts out
      // false until DownloadCard's effect resolves the real service.
      if (caps.hasCloudOptimisedData) return true;
      if (!caps.downloadServiceAvailable) return false;
      // Original NetCDFs: the files decide, same as the time slider.
      if (caps.originalNetcdfsHasSpatial !== null) {
        return caps.originalNetcdfsHasSpatial;
      }
      return (
        isPMTilesSelected || (isGeoServerSelected && caps.geoServerDrawRect)
      );
    default:
      return false;
  }
};
