import { ComponentType, SVGProps } from "react";
import {
  Feature,
  FeatureCollection,
  GeometryCollection,
  Point,
  Position,
} from "geojson";
import default_thumbnail from "@/assets/images/default-thumbnail.webp";
import { bboxPolygon } from "@turf/bbox-polygon";

import { lineString, point } from "@turf/helpers";
import dayjs, { Dayjs } from "@/utils/DayjsUtils";
import { formatDate } from "@/utils/DateUtils";
import { IconWMS } from "@/components/icon/IconWMS";
import { IconWFS } from "@/components/icon/IconWFS";
import { IconLink } from "@/components/icon/IconLink";
import { SearchKeys } from "@/components/search/constants";
import { EXTENT_OUTLINE_SYMBOLOGY } from "@/components/map/mapbox/constants";
import { DownloadServiceType } from "./datasetEnums";

// interfaces:
export interface IKeyword {
  title: string;
  description: string;
  content: string[];
}

export interface ILink {
  rel: string;
  href: string;
  type: string;
  title: string;
  "ai:group"?: string;
  "ai:role"?: string[];
  description?: string;
  getIcon?: () => string | ComponentType<SVGProps<SVGSVGElement>>;
}

export interface IAddress {
  delivery_point: string[];
  city: string;
  administrative_area: string;
  postal_code: string;
  country: string;
}

export interface IInfo {
  value: string;
  roles: string[];
}

export interface ITemporal {
  start?: string;
  end?: string;
}

export interface ICitation {
  suggestedCitation?: string;
  otherConstraints?: string[];
  useLimitations?: string[];
}

export interface IContact {
  name: string;
  organization: string;
  identifier: string;
  position: string;
  emails: string[];
  addresses: IAddress[];
  phones: IInfo[];
  links: ILink[];
  roles: string[];
}

export interface IConcept {
  id: string;
  url: string;
  description: string;
  title: string;
}

export interface ITheme {
  scheme: string;
  concepts: IConcept[];
  description: string;
  title: string;
}

export interface IAssociatedRecordGroup {
  parents: IAssociatedRecord[];
  children: IAssociatedRecord[];
  siblings: IAssociatedRecord[];
}

export interface IAssociatedRecord {
  uuid: string;
  title: string;
  abstract: string;
}

// Enums
export enum RelationType {
  SELF = "self",
  LICENSE = "license",
  PARENT = "parent",
  SIBLING = "sibling",
  CHILD = "child",
  RELATED = "related",
  DESCRIBEDBY = "describedby",
  ICON = "icon",
  PREVIEW = "preview",
  WMS = "wms",
  WFS = "wfs",
  FILE_LIST = "file-list",
}

// Key (link title) of the original netcdf files list. One per collection.
export const ORIGINAL_NETCDFS_KEY = "original_netcdfs";

// Start of the title of a CO dataset's Jupyter notebook link. The link's
// description is the dataset's readable name. Older links may instead put the
// name after a "-" in the title, e.g. "<this title> - Real time - CTD profile".
export const OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE =
  "Access to Jupyter notebook to query Cloud Optimised converted dataset";

export enum MediaType {
  TEXT_HTML = "text/html",
  IMAGE_PNG = "image/png",
  PYTHON_NOTEBOOK = "application/x-ipynb+json",
  PARQUET = "application/x-parquet",
  ZARR = "application/x-zarr",
}

export enum AIGroup {
  DATA_ACCESS = "Data Access",
  DOCUMENT = "Document",
  CODE_TUTORIAL = "Code Tutorials",
  OTHER = "Other",
}

export enum DataAccessSubGroup {
  WFS = "wfs",
  WMS = "wms",
  AWS = "aws",
  THREDDS = "thredds",
}

export enum DatasetType {
  PARQUET = "parquet",
  ZARR = "zarr",
  UNKNOWN = "unknown",
}

// Fallback function to tag ai:group according to rel=wms/wfs if missing such field
const inferAIGroup = (link: ILink): string | undefined => {
  if (link["ai:group"]) return link["ai:group"];
  switch (link.rel?.toLowerCase()) {
    case RelationType.WMS:
      return `${AIGroup.DATA_ACCESS} > ${DataAccessSubGroup.WMS}`;
    case RelationType.WFS:
      return `${AIGroup.DATA_ACCESS} > ${DataAccessSubGroup.WFS}`;
    default:
      return undefined;
  }
};

// Helper function to extract subgroup type from ai:group
export const getSubgroup = (link: ILink): DataAccessSubGroup | undefined => {
  const aiGroup = link["ai:group"];
  if (!aiGroup || !aiGroup.includes(" > ")) {
    return undefined;
  }
  return aiGroup.split(" > ")[1]?.trim() as DataAccessSubGroup;
};

const getIcon = (link: ILink) => {
  const subgroupType = getSubgroup(link);
  if (subgroupType) {
    switch (subgroupType.toLowerCase()) {
      case DataAccessSubGroup.WMS:
        return IconWMS;
      case DataAccessSubGroup.WFS:
        return IconWFS;
      default:
        return IconLink;
    }
  } else {
    return IconLink;
  }
};

// File extension of a CO key, e.g. "a.zarr" -> "a"
const CO_KEY_EXTENSION = /\.(zarr|parquet)$/i;

// Map a summary link to its DatasetType via media type, falling back to the
// file extension in the link title when the media type is not recognised
const toDatasetType = (link: ILink): DatasetType | undefined => {
  if (link.type === MediaType.PARQUET) {
    return DatasetType.PARQUET;
  }
  if (link.type === MediaType.ZARR) {
    return DatasetType.ZARR;
  }
  if (/\.parquet$/i.test(link.title ?? "")) {
    return DatasetType.PARQUET;
  }
  if (/\.zarr$/i.test(link.title ?? "")) {
    return DatasetType.ZARR;
  }
  return undefined;
};

// Please put all OGCCollection interfaces, types, or classes here.
// Mapbox Static Images API settings for the bbox fallback thumbnail
const staticMapDefault = {
  // Match the map's default basemap (ERSI World Imagery, which the Static
  // Images API cannot render) — satellite imagery plus labels for readability
  styleUrl:
    "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static",
  imageSize: "312x130@2x", // matches the result card image area
  bboxPadding: 20,
  pointZoomLevel: 3,
  maxLatitude: 85, // web mercator limit
  coordPrecision: 3, // keep urls short and cache keys stable
  maxUrlLength: 7500, // the api rejects urls over ~8kb
  worldSpanLimit: 300, // skip overlay when extent covers most of the world
  // Same fill as the search map extents (SpatialExtents.tsx) and the same line
  // colour as every map; the Static Images API draws one stroke, so no casing
  extentStyle: {
    stroke: EXTENT_OUTLINE_SYMBOLOGY.COLOR,
    "stroke-width": 1,
    fill: "#ffffff",
    "fill-opacity": 0.4,
  },
  pointStyle: { "marker-size": "small", "marker-color": "#3B6E8F" },
};

// Map one spatial extent (bbox or point, same data as getGeojsonFromBBox) to
// a styled geojson feature for the static map overlay, undefined if not
// drawable (e.g. cross antimeridian)
const toExtentFeature = (extent: Position): Feature | undefined => {
  const { maxLatitude, coordPrecision, extentStyle, pointStyle } =
    staticMapDefault;
  const round = (value: number) => Number(value.toFixed(coordPrecision));
  if (extent.length === 2) {
    return {
      type: "Feature",
      properties: pointStyle,
      geometry: {
        type: "Point",
        coordinates: [round(extent[0]), round(extent[1])],
      },
    };
  }
  if (extent.length !== 4) {
    return undefined;
  }
  const [west, south, east, north] = extent.map(round);
  if (west === east && south === north) {
    return {
      type: "Feature",
      properties: pointStyle,
      geometry: { type: "Point", coordinates: [west, south] },
    };
  }
  const clampedSouth = Math.max(south, -maxLatitude);
  const clampedNorth = Math.min(north, maxLatitude);
  if (west >= east || clampedSouth >= clampedNorth) {
    return undefined;
  }
  return {
    type: "Feature",
    properties: extentStyle,
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [west, clampedSouth],
          [east, clampedSouth],
          [east, clampedNorth],
          [west, clampedNorth],
          [west, clampedSouth],
        ],
      ],
    },
  };
};

export class OGCCollection {
  private propValue?: SummariesProperties;
  private propExtent?: Spatial;
  private propLinks?: Array<ILink>;
  // Get links by AI group
  private getLinksByAIGroup = (group: string): ILink[] | undefined => {
    const result = this.links?.filter((link) => link["ai:group"] === group);
    return result?.length ? result : undefined;
  };
  // Get links by AI group prefix
  private getLinksByAIGroupPrefix = (
    groupPrefix: string
  ): ILink[] | undefined => {
    const result = this.links?.filter((link) =>
      link["ai:group"]?.startsWith(groupPrefix)
    );
    return result?.length ? result : undefined;
  };
  // Get links by AI subgroup
  private getLinksByAISubgroup = (subgroup: string): ILink[] | undefined => {
    const result = this.links?.filter(
      (link) => getSubgroup(link)?.toLowerCase() === subgroup.toLowerCase()
    );
    return result?.length ? result : undefined;
  };

  readonly id: string = "undefined";
  readonly title?: string;
  readonly description?: string;
  readonly itemType?: string;

  set extent(extents: any) {
    this.propExtent = new Spatial(this);
    this.propExtent.bbox = extents.spatial ? extents.spatial.bbox : undefined;
    this.propExtent.crs = extents.spatial ? extents.spatial.crs : undefined;
    this.propExtent.temporal = extents.temporal;
  }

  get links(): ILink[] | undefined {
    return this.propLinks;
  }

  set links(links: ILink[] | undefined) {
    this.propLinks = links?.map<ILink>((link) => {
      const enrichedLink: ILink = {
        ...link,
        // Only set ai:group if inferAIGroup returns a value, otherwise keep original
        ...(inferAIGroup(link) !== undefined && {
          "ai:group": inferAIGroup(link),
        }),
      };
      return {
        ...enrichedLink,
        getIcon: () => getIcon(enrichedLink),
      };
    });
  }

  get extent(): Spatial | undefined {
    return this.propExtent;
  }

  set extentInt(ext: Spatial | undefined) {
    this.propExtent = ext;
  }

  get properties(): SummariesProperties | undefined {
    return this.propValue;
  }

  set properties(props: SummariesProperties | undefined) {
    this.propValue = Object.assign(new SummariesProperties(), props);
  }

  // Locate the thumbnail from the links array, fallback to a static map
  // of the spatial extents, then the default placeholder
  findThumbnail = (): string => {
    const target = this.links?.find(
      (l) => l.type === "image" && l.rel === RelationType.PREVIEW
    );
    if (target !== undefined && target.href.length > 0) {
      return target.href;
    }
    return this.createStaticMapUrl() ?? default_thumbnail;
  };

  // Build a Mapbox Static Images API url showing the spatial extents like
  // the map view, falling back to the overall bbox (first entry) when the
  // extents cannot be drawn; undefined if nothing is renderable
  createStaticMapUrl = (): string | undefined => {
    const bboxes = this.propExtent?.bbox;
    const accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN;
    const overallBBox = bboxes?.[0];
    if (
      !accessToken ||
      bboxes === undefined ||
      overallBBox === undefined ||
      overallBBox.length !== 4
    ) {
      return undefined;
    }
    return (
      this.createExtentsOverlayUrl(overallBBox, bboxes.slice(1), accessToken) ??
      this.createOverallBBoxUrl(overallBBox, accessToken)
    );
  };

  // Overlay the individual extents (bbox entries after the first), undefined
  // when there is nothing worth drawing or the url would exceed the api limit
  private createExtentsOverlayUrl = (
    overallBBox: Position,
    extents: Position[],
    accessToken: string
  ): string | undefined => {
    const { styleUrl, imageSize, bboxPadding, maxUrlLength, worldSpanLimit } =
      staticMapDefault;
    const [west, , east] = overallBBox;
    // A near-global overlay just tints the whole map, not worth drawing
    if (east - west >= worldSpanLimit) {
      return undefined;
    }
    const features = extents
      .map(toExtentFeature)
      .filter((feature): feature is Feature => feature !== undefined);
    if (features.length === 0) {
      return undefined;
    }
    const overlay = encodeURIComponent(
      JSON.stringify({ type: "FeatureCollection", features })
    );
    const url = `${styleUrl}/geojson(${overlay})/auto/${imageSize}?padding=${bboxPadding}&access_token=${accessToken}`;
    return url.length <= maxUrlLength ? url : undefined;
  };

  private createOverallBBoxUrl = (
    overallBBox: Position,
    accessToken: string
  ): string | undefined => {
    const [west, south, east, north] = overallBBox;
    const { styleUrl, imageSize, bboxPadding, pointZoomLevel, maxLatitude } =
      staticMapDefault;

    const isSinglePoint = west === east && south === north;
    if (isSinglePoint) {
      return `${styleUrl}/${west},${south},${pointZoomLevel}/${imageSize}?access_token=${accessToken}`;
    }

    // Web mercator cannot render poles, clamp latitude
    const clampedSouth = Math.max(south, -maxLatitude);
    const clampedNorth = Math.min(north, maxLatitude);
    const crossesAntimeridian = west >= east;
    if (crossesAntimeridian || clampedSouth >= clampedNorth) {
      return undefined;
    }
    return `${styleUrl}/[${west},${clampedSouth},${east},${clampedNorth}]/${imageSize}?padding=${bboxPadding}&access_token=${accessToken}`;
  };
  // Locate the logo from the links array
  findIcon = (): string | undefined => {
    const target = this.links?.find(
      (l) => l.type === "image/png" && l.rel === RelationType.ICON
    );
    return target !== undefined ? target.href : undefined;
  };

  // get properties
  getPace = (): string | undefined => this.propValue?.pace;
  getStatus = (): string | undefined => this.propValue?.status;
  getCredits = (): string[] | undefined => this.propValue?.credits;
  getContacts = (): IContact[] | undefined => this.propValue?.contacts;
  getThemes = (): ITheme[] | undefined => this.propValue?.themes;
  getBBox = (): Position[] | undefined => this.propExtent?.bbox;
  // It is a well form geometry collection of detail spatial extents
  getGeometry = (): GeometryCollection | undefined => this.propValue?.geometry;
  getCentroid = (): Array<Feature<Point>> | undefined =>
    this.propValue?.centroid?.map((i) => point(i));
  getExtent = () => this.propExtent;
  getCitation = (): ICitation | undefined => this.propValue?.citation;
  getStatement = (): string | undefined => this.propValue?.statement;
  getLicense = (): string | undefined => this.propValue?.license;
  getCreation = (): string | undefined => this.propValue?.creation;
  getRevision = (): string | undefined => this.propValue?.revision;
  getDatasetProvider = (): string | undefined =>
    this.propValue?.dataset_provider;
  getDatasetGroup = (): string[] | undefined => this.propValue?.dataset_group;
  // True only when dataset_group is exactly ["imos"] (case-insensitive) — any other value or combination, even one that still includes "imos", is external.
  isImosOnly = (): boolean => {
    const group = this.getDatasetGroup();
    return group?.length === 1 && group[0]?.toLowerCase() === SearchKeys.IMOS;
  };
  isIntegrated = (): boolean => {
    const group = this.getDatasetGroup();
    return (
      group?.some((value) => value.toLowerCase() === SearchKeys.IMOS) ===
        true && group.some((value) => value.toLowerCase() !== SearchKeys.IMOS)
    );
  };
  getMetadataUrl = (): string | undefined =>
    this.links?.filter(
      (link) =>
        link.type === "text/html" && link.rel === RelationType.DESCRIBEDBY
    )?.[0]?.href;
  // Get the AI enhanced description
  getEnhancedDescription = (): string | undefined =>
    this.propValue?.["ai:description"];
  // Get the AI inferered update frequency
  getAiUpdateFrequency = (): string | undefined =>
    this.propValue?.["ai:update_frequency"];
  // Get the Metadata scope from 'code' field, i.e., document or other types of resouce
  getScope = (): string | undefined => this.propValue?.["scope"]?.["code"];
  getParameterVocabs = (): Array<string> | undefined =>
    this.propValue?.parameter_vocabs;
  getDataAccessLinks = (): ILink[] | undefined =>
    this.getLinksByAIGroupPrefix(AIGroup.DATA_ACCESS);
  getWMSLinks = (): ILink[] | undefined =>
    this.getLinksByAISubgroup(DataAccessSubGroup.WMS);
  getWFSLinks = (): ILink[] | undefined =>
    this.getLinksByAISubgroup(DataAccessSubGroup.WFS);
  getDocumentLinks = (): ILink[] | undefined =>
    this.getLinksByAIGroup(AIGroup.DOCUMENT);
  getCodeTutorialLinks = (): ILink[] | undefined =>
    this.getLinksByAIGroup(AIGroup.CODE_TUTORIAL);
  getOtherLinks = (): ILink[] | undefined =>
    this.getLinksByAIGroup(AIGroup.OTHER);
  getAllAIGroupedLinks = (): ILink[] | undefined =>
    this.links?.filter((link) => link["ai:group"] !== undefined);
  // Get all downloadable links, whose link.ai:role contains "download"
  getDownloadLinks = (): ILink[] | undefined => {
    const result = this.links?.filter((link) =>
      link["ai:role"]?.some((role) => role.toLowerCase() === "download")
    );
    return result?.length ? result : undefined;
  };
  // Check if the collection has any CO dataset type, e.g., zarr or parquet, in its summary links
  hasCloudOptimisedData = () =>
    this.links?.some((link) => link.rel === "summary");
  // Get all CO keys (summary link titles), e.g. ["a.zarr", "b.parquet"]
  getAllCOKeys = (): string[] =>
    this.links
      ?.filter((link) => link.rel === "summary")
      .map((link) => link.title) ?? [];
  // Get all CO keys of zarr datasets
  getAllZarrKeys = (): string[] =>
    this.getAllCOKeys().filter(
      (key) => this.getDatasetTypeByKey(key) === DatasetType.ZARR
    );
  // Get all CO keys of parquet datasets
  getAllParquetKeys = (): string[] =>
    this.getAllCOKeys().filter(
      (key) => this.getDatasetTypeByKey(key) === DatasetType.PARQUET
    );
  // Get the distinct COdataset types across all summary links, e.g. [zarr, parquet]
  getDatasetType = (): DatasetType[] | undefined => {
    const summaryLinks = this.links?.filter((link) => link.rel === "summary");
    if (!summaryLinks || summaryLinks.length === 0) {
      return undefined;
    }
    const datasetTypes = new Set<DatasetType>();
    summaryLinks.forEach((link) => {
      const datasetType = toDatasetType(link);
      if (datasetType) {
        datasetTypes.add(datasetType);
      } else {
        console.error(
          `Unrecognized dataset type for summary link: ${link.title} (${link.href})`
        );
      }
    });
    return datasetTypes.size > 0 ? Array.from(datasetTypes) : undefined;
  };
  // Get the CO dataset type of a specific summary link, matched by its title (key)
  getDatasetTypeByKey = (key: string) => {
    const summaryLink = this.links?.find(
      (link) => link.rel === "summary" && link.title === key
    );
    if (!summaryLink) {
      return undefined;
    }
    return toDatasetType(summaryLink);
  };
  // Get the readable name of a CO key, with or without its extension. Find the
  // key's Jupyter notebook link (its file name is the key name) and use its
  // description, else the text after the "-" in its title. Undefined when
  // there is none.
  getCODatasetReadableName = (key: string): string | undefined => {
    const keyName = key.replace(CO_KEY_EXTENSION, "");
    const titleStart = OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE.toLowerCase();
    const notebookLink = this.links?.find(
      (link) =>
        link.title?.trim().toLowerCase().startsWith(titleStart) &&
        link.href?.trim().endsWith(`/${keyName}.ipynb`)
    );
    const description = notebookLink?.description?.trim();
    if (description) return description;

    const afterTitleStart =
      notebookLink?.title.trim().slice(titleStart.length) ?? "";
    const dashIndex = afterTitleStart.indexOf("-");
    const name =
      dashIndex >= 0 ? afterTitleStart.slice(dashIndex + 1).trim() : "";
    return name || undefined;
  };
  // Get the display name of a CO key: its readable name, else the key without
  // its extension. Display only: download with the key.
  getCODatasetLabel = (key: string): string =>
    this.getCODatasetReadableName(key) ?? key.replace(CO_KEY_EXTENSION, "");
  // Get the original netcdfs link, a list of the source netcdf files
  getOriginalNetcdfsLink = (): ILink | undefined =>
    this.links?.find(
      (link) =>
        link.rel === RelationType.FILE_LIST &&
        link.title === ORIGINAL_NETCDFS_KEY
    );
  // Check if the collection has original netcdfs to download
  hasOriginalNetcdfs = (): boolean =>
    this.getOriginalNetcdfsLink() !== undefined;
  // Get the download type from the links, first match wins. WFS here only means
  // there is a WFS link, GeoServer still needs to confirm it has the layer.
  getDownloadServiceType = (): DownloadServiceType => {
    if (this.hasCloudOptimisedData()) return DownloadServiceType.CloudOptimised;
    if (this.hasOriginalNetcdfs()) return DownloadServiceType.OriginalNetcdfs;
    if (this.getWFSLinks()) return DownloadServiceType.WFS;
    return DownloadServiceType.Unavailable;
  };
}

export class SummariesProperties {
  readonly score?: number;
  readonly status?: string;
  readonly credits?: Array<string>;
  readonly contacts?: IContact[];
  readonly themes?: ITheme[];
  readonly geometry?: GeometryCollection;
  readonly temporal?: ITemporal[];
  readonly citation?: ICitation;
  readonly statement?: string;
  readonly license?: string;
  readonly creation?: string;
  readonly revision?: string;
  readonly centroid?: Array<Array<number>>;
  readonly pace?: string;
  readonly "ai:description"?: string;
  readonly "ai:update_frequency"?: string;
  readonly dataset_group?: Array<string>;
  readonly scope?: Record<string, string>;
  readonly parameter_vocabs?: Array<string>;
  readonly dataset_provider?: string;
}

export class Spatial {
  private bounding_box: Array<Position> = [];
  private temporal_value: {
    interval: Array<Array<string | null>>;
    trs?: string;
  } = {
    interval: [[]],
  };
  crs: string = "";

  constructor(_ogcCollection: OGCCollection) {}

  set temporal(value: { interval: Array<Array<string | null>>; trs?: string }) {
    this.temporal_value = value;
  }

  get temporal() {
    return this.temporal_value;
  }

  set bbox(bbox: Array<Position>) {
    this.bounding_box = bbox;
  }

  get bbox() {
    return this.bounding_box;
  }

  getOverallTemporalRange = (): [Dayjs | undefined, Dayjs | undefined] => {
    const period = this.temporal?.interval;
    return [
      period?.[0][0] ? dayjs.tz(period[0][0]) : undefined,
      period?.[0][1] ? dayjs.tz(period[0][1]) : undefined,
    ];
  };

  getOverallTemporal = () => {
    const [start, end] = this.getOverallTemporalRange();
    return [start && formatDate(start), end && formatDate(end)];
  };
  /**
   * Create a GeoJSON FeatureCollection from the bounding boxes and points value.
   * @param start - The index to start from, from spec, the first is the overall bounding box
   * @returns - The geojson feature collection
   */
  getGeojsonFromBBox = (start: number): FeatureCollection => {
    const featureCollections: FeatureCollection = {
      type: "FeatureCollection",
      features: new Array<Feature>(),
    };

    // Filter valid bounding boxes and points
    const validBoxesAndPoints = this.bbox?.filter(
      (box) => box.length === 4 || box.length === 2
    );

    if (validBoxesAndPoints && validBoxesAndPoints.length > 1) {
      // Create features from valid boxes and points starting from the given index
      const features = validBoxesAndPoints.slice(start).map((pos) => {
        if (pos.length === 4) {
          // So it can be bbox, line or point
          if (pos[0] !== pos[2] && pos[1] !== pos[3]) {
            // Bbox
            return bboxPolygon([pos[0], pos[1], pos[2], pos[3]]);
          } else if (pos[0] === pos[2] && pos[1] === pos[3]) {
            // Must be point
            return point(pos);
          }
        } else {
          return lineString([
            [pos[0], pos[1]],
            [pos[2], pos[3]],
          ]);
        }
        // Assume it is point it will be two pos
        return point(pos);
      });

      // Add individual bounding boxes and points
      featureCollections.features.push(...features);
    }
    return featureCollections;
  };
}

export class OGCCollections {
  private readonly _total: number;
  private _search_after: Array<string>;
  private _collections: Array<OGCCollection>;
  private readonly _links: Array<ILink>;

  constructor(
    collections: Array<OGCCollection> = new Array<OGCCollection>(),
    links: Array<ILink> = new Array<ILink>(),
    total: number = 0,
    search_after: Array<string> = new Array<string>()
  ) {
    // Make sure a new array is created instead of using the
    // ref from the existing object
    this._collections = new Array<OGCCollection>();
    this._collections.push(...collections);

    this._links = new Array<ILink>();
    this._links.push(...links);

    this._search_after = new Array<string>();
    this._search_after.push(...search_after);

    this._total = total;
  }

  get search_after() {
    return this._search_after;
  }

  set search_after(sf: Array<string>) {
    this._search_after = sf;
  }

  get collections() {
    return this._collections;
  }

  set collections(collections: Array<OGCCollection>) {
    this._collections = collections;
  }

  get links() {
    return this._links;
  }

  get total() {
    return this._total;
  }

  merge(collections: OGCCollections) {
    this.collections = this.collections.concat(collections.collections);
    this.search_after = collections.search_after;
  }

  clone() {
    // Need to create a new array, otherwise we will reuse
    // the array and merge call will wrong
    return new OGCCollections(
      this.collections,
      this.links,
      this.total,
      this.search_after
    );
  }
}
