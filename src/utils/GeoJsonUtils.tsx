import {
  Feature,
  FeatureCollection,
  MultiPolygon,
  Point,
  Polygon,
} from "geojson";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import { centerOfMass } from "@turf/center-of-mass";

export const generateFeatureCollectionFrom = (
  collections: OGCCollection[] | undefined
): FeatureCollection<Point> => {
  const featureCollections: FeatureCollection<Point> = {
    type: "FeatureCollection",
    features: new Array<Feature<Point>>(),
  };

  collections?.forEach((collection) => {
    if (collection.getCentroid()) {
      // If data contains pre-calculated centroid then use it
      collection.getCentroid()?.forEach((i) =>
        featureCollections.features.push({
          ...i,
          // Add the id so we can reference it easily
          properties: { uuid: collection.id },
        })
      );
    } else {
      // Do calculation base on extents bounding box, this is old way of doing things
      // for backward compatable
      // We skip the first one which is the overall bounding box, then add the remaining
      collection.extent?.getGeojsonFromBBox(1).features.forEach((i) =>
        featureCollections.features.push({
          ...centerOfMass(i.geometry),
          // Add the id so we can reference it easily
          properties: { uuid: collection.id },
        })
      );
    }
  });

  return featureCollections;
};

const bboxToPolygon = (bbox: [number, number, number, number]): Polygon => {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return {
    type: "Polygon",
    coordinates: [
      [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ],
    ],
  };
};

export const combineBBoxesToMultiPolygon = (
  bboxes: [number, number, number, number][]
): MultiPolygon => {
  const polygons = bboxes.map(bboxToPolygon);
  return {
    type: "MultiPolygon",
    coordinates: polygons.map((polygon) => polygon.coordinates),
  };
};

export const combineToMultiPolygon = (
  bboxes: [number, number, number, number][],
  polygonCoords: [number, number][][]
): MultiPolygon => {
  const bboxPolygons = bboxes.map(bboxToPolygon);

  const freeformPolygons: Polygon[] = polygonCoords.map((coords) => {
    // Ensure ring is closed (first and last coordinate must match)
    const closed =
      coords.length > 0 &&
      (coords[0][0] !== coords[coords.length - 1][0] ||
        coords[0][1] !== coords[coords.length - 1][1])
        ? [...coords, coords[0]]
        : coords;
    return {
      type: "Polygon",
      coordinates: [closed],
    };
  });

  const allPolygons = [...bboxPolygons, ...freeformPolygons];
  return {
    type: "MultiPolygon",
    coordinates: allPolygons.map((polygon) => polygon.coordinates),
  };
};

export const layernameRoughlyMatch = (text1: string, text2: string) => {
  if (text1 == null || text2 == null) {
    return false;
  }

  let normalized1 = text1.includes(":")
    ? text1.substring(text1.indexOf(":") + 1)
    : text1;
  let normalized2 = text2.includes(":")
    ? text2.substring(text2.indexOf(":") + 1)
    : text2;

  normalized1 = normalized1.split("/")[0];
  normalized2 = normalized2.split("/")[0];

  return normalized1 === normalized2;
};

export const isValidPolygonFeature = (feature: any): boolean => {
  if (!feature || !feature.geometry) return false;
  const geom = feature.geometry;

  if (geom.type === "Polygon") {
    if (!Array.isArray(geom.coordinates) || geom.coordinates.length === 0) {
      return false;
    }
    const ring = geom.coordinates[0];
    if (!Array.isArray(ring) || ring.length < 4) {
      return false;
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const pt of ring) {
      if (
        !Array.isArray(pt) ||
        pt.length < 2 ||
        typeof pt[0] !== "number" ||
        typeof pt[1] !== "number" ||
        isNaN(pt[0]) ||
        isNaN(pt[1])
      ) {
        return false;
      }
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
    // Must have non-zero width and non-zero height
    if (minX === maxX || minY === maxY) {
      return false;
    }
    return true;
  }

  if (geom.type === "MultiPolygon") {
    if (!Array.isArray(geom.coordinates) || geom.coordinates.length === 0) {
      return false;
    }
    for (const poly of geom.coordinates) {
      if (!Array.isArray(poly) || poly.length === 0) return false;
      const ring = poly[0];
      if (!Array.isArray(ring) || ring.length < 4) return false;
    }
    return true;
  }

  return false;
};

// A placed point. MapboxDraw keeps an empty point while the point tool waits
// for a click, so that one is not valid.
export const isValidPointFeature = (feature: any): boolean => {
  const geom = feature?.geometry;
  if (!geom || geom.type !== "Point" || !Array.isArray(geom.coordinates)) {
    return false;
  }
  const [lon, lat] = geom.coordinates;
  return Number.isFinite(lon) && Number.isFinite(lat);
};

// Any shape the map selection tools can make: bbox, polygon or point
export const isValidSelectionFeature = (feature: any): boolean =>
  isValidPolygonFeature(feature) || isValidPointFeature(feature);
