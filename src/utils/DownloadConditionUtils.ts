import {
  BBoxCondition,
  PolygonCondition,
  PointCondition,
  DateRangeCondition,
  DownloadConditionType,
  FormatCondition,
  KeyCondition,
  IDownloadCondition,
  IDownloadConditionCallback,
} from "../pages/detail-page/context/DownloadDefinitions";
import { MultiPolygon } from "geojson";
import { combineToMultiPolygon } from "./GeoJsonUtils";

// Backends have no point input yet, so a point is sent as a tiny square.
// This is half its width in degrees (about 1 m). It must be more than 0:
// data-access-service rejects shapes with no area.
export const POINT_BBOX_HALF_SIZE = 0.00001;

const pointToBbox = ([lon, lat]: [number, number]): [
  number,
  number,
  number,
  number,
] => [
  lon - POINT_BBOX_HALF_SIZE,
  lat - POINT_BBOX_HALF_SIZE,
  lon + POINT_BBOX_HALF_SIZE,
  lat + POINT_BBOX_HALF_SIZE,
];

export const RESETTABLE_DOWNLOAD_CONDITION_TYPES: DownloadConditionType[] = [
  DownloadConditionType.BBOX,
  DownloadConditionType.POLYGON,
  DownloadConditionType.POINT,
  DownloadConditionType.DATE_RANGE,
];

export const hasResettableDownloadConditions = (
  conditions: IDownloadCondition[]
): boolean =>
  conditions.some((c) => RESETTABLE_DOWNLOAD_CONDITION_TYPES.includes(c.type));

export const resetDownloadConditions = (
  conditions: IDownloadCondition[],
  clearDownloadConditions: (types: DownloadConditionType[]) => void
): void => {
  conditions
    .filter((c) => RESETTABLE_DOWNLOAD_CONDITION_TYPES.includes(c.type))
    .forEach((c) => (c as IDownloadConditionCallback).removeCallback?.());
  clearDownloadConditions(RESETTABLE_DOWNLOAD_CONDITION_TYPES);
};

export const getDateConditionFrom = (
  conditions: IDownloadCondition[]
): DateRangeCondition => {
  const filteredCondition = conditions.filter(
    (condition) => condition.type === DownloadConditionType.DATE_RANGE
  );
  if (filteredCondition.length > 1) {
    throw new Error("Multiple date range conditions found");
  }
  if (filteredCondition.length === 1) {
    return filteredCondition[0] as DateRangeCondition;
  }
  // if no date range condition found, return null for both start and end date.
  // So backends can exclude date range in the notification emails
  return new DateRangeCondition("defaultid", "non-specified", "non-specified");
};

export const getMultiPolygonFrom = (
  conditions: IDownloadCondition[]
): MultiPolygon | string => {
  const bboxConditions = conditions.filter(
    (condition) => condition.type === DownloadConditionType.BBOX
  );
  const polygonConditions = conditions.filter(
    (condition) => condition.type === DownloadConditionType.POLYGON
  );
  const pointConditions = conditions.filter(
    (condition) => condition.type === DownloadConditionType.POINT
  );

  // if no spatial condition found, return the whole world
  if (
    bboxConditions.length === 0 &&
    polygonConditions.length === 0 &&
    pointConditions.length === 0
  ) {
    return "non-specified";
  }

  const bboxes: [number, number, number, number][] = bboxConditions.map(
    (condition) => {
      const bbox = (condition as BBoxCondition).bbox;
      if (bbox.length !== 4) {
        throw new Error("Invalid bounding box");
      }
      return bbox;
    }
  );
  const pointBboxes = pointConditions.map((condition) =>
    pointToBbox((condition as PointCondition).point)
  );

  const polygonCoords: [number, number][][] = polygonConditions.map(
    (condition) => (condition as PolygonCondition).coordinates
  );

  return combineToMultiPolygon([...bboxes, ...pointBboxes], polygonCoords);
};

export const getFormatFrom = (conditions: IDownloadCondition[]): string => {
  const filteredCondition = conditions.filter(
    (condition) => condition.type === DownloadConditionType.FORMAT
  );
  if (filteredCondition.length === 1) {
    return (filteredCondition[0] as FormatCondition).format;
  }
  if (filteredCondition.length > 1) {
    throw new Error("Multiple format conditions found");
  }
  return "";
};

export const getKeyFrom = (conditions: IDownloadCondition[]): string => {
  return conditions
    .filter((condition) => condition.type === DownloadConditionType.KEY)
    .map((condition) => (condition as KeyCondition).key)
    .join(",");
};
