import React, { FC, useCallback, useEffect, useMemo, useState } from "react";
import { Box, useTheme } from "@mui/material";
import { borderRadius, padding } from "@/styles/constants";
import { useDetailPageContext } from "../context/detail-page-context";
import Controls from "../../../components/map/mapbox/controls/Controls";
import NavigationControl from "../../../components/map/mapbox/controls/NavigationControl";
import ScaleControl from "../../../components/map/mapbox/controls/ScaleControl";
import MapBox, {
  BaseMapPreference,
  getInitialStyle,
  isDarkBaseMap,
} from "../../../components/map/mapbox/Map";
import Layers from "../../../components/map/mapbox/layers/Layers";
import SpatialSelectionTool, {
  SelectionFeature,
} from "@/components/map/mapbox/controls/menu/SpatialSelectionTool";
import { LngLatBounds, MapEvent } from "mapbox-gl";
import BaseMapSwitcher from "../../../components/map/mapbox/controls/menu/BaseMapSwitcher";
import MenuControl from "../../../components/map/mapbox/controls/menu/MenuControl";
import DateRange from "../../../components/map/mapbox/controls/menu/DateRange";
import ResetSelections from "../../../components/map/mapbox/controls/menu/ResetSelections";
import dayjs, { Dayjs } from "@/utils/DayjsUtils";
import {
  BBoxCondition,
  DateRangeCondition,
  DownloadConditionType,
  PointCondition,
  PolygonCondition,
  SubsettingType,
} from "../context/DownloadDefinitions";
import { DownloadServiceType } from "@/app/store/datasetEnums";
import { isValidSelectionFeature } from "@/utils/GeoJsonUtils";
import {
  hasResettableDownloadConditions,
  resetDownloadConditions,
} from "@/utils/DownloadConditionUtils";
import { dateDefault } from "@/components/common/constants";
import { Feature, Point, Polygon } from "geojson";
import DisplayCoordinate from "../../../components/map/mapbox/controls/DisplayCoordinate";
import GeoServerLayer, {
  Dimension,
} from "../../../components/map/mapbox/layers/raster-layers/GeoServerLayer";
import MapLayerSwitcher, {
  LayerName,
  LayerSwitcherLayer,
} from "../../../components/map/mapbox/controls/menu/MapLayerSwitcher";
import ReferenceLayerSwitcher, {
  staticBaseLayerConfig,
} from "../../../components/map/mapbox/controls/menu/ReferenceLayerSwitcher";
import MenuControlGroup from "../../../components/map/mapbox/controls/menu/MenuControlGroup";
import GeojsonLayer from "../../../components/map/mapbox/layers/GeojsonLayer";
import useBreakpoint from "../../../hooks/useBreakpoint";
import FitToSpatialExtentsLayer from "../../../components/map/mapbox/layers/FitToSpatialExtentsLayer";
import { MapEventEnum } from "@/components/map/mapbox/constants";
import { fitToDefaultExtent } from "@/utils/MapUtils";
import {
  DateSliderPoint,
  ThumbType,
} from "@/components/common/slider/DateSlider";
import { dayjsToUnixMs, getAppMaxDate, toAppDayjs } from "@/utils/DateUtils";
import { GeoserverFieldsResponse } from "@/app/store/GeoserverDefinitions";
import { bbox as turfBbox } from "@turf/bbox";
import { createStaticLayers } from "@/components/map/mapbox/layers/StaticLayer";

import WmsLegend from "./WmsLegend";
import GriddedRasterLegend from "./GriddedRasterLegend";
import { MAP_DATASET_SELECT_SLOT_ID } from "@/components/map/mapbox/component/MapLayerSelect";
import {
  DatasetType,
  OGCCollection,
} from "@/app/store/OGCCollectionDefinitions";
import PMTilesHexLayer from "@/components/map/mapbox/layers/pmtiles/PMTilesLayer";
import PMTilesLegend from "./PMTilesLegend";
import {
  metadataRangeToDayjs,
  type PMTilesMetadata,
  type BaseMapTone,
} from "@/components/map/mapbox/layers/pmtiles/Common";
import GriddedRasterLayer from "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/GriddedRasterLayer";
import useGriddedRasterLayer from "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedRasterLayer";
import useGriddedLegendRange from "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedLegendRange";
import { productDatesToDayjs } from "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/Common";
import { portalTheme } from "@/styles";

const mapContainerId = "map-detail-container-id";

// Street map on the first visit, then the user's last pick on every collection
const DETAIL_BASE_MAP: BaseMapPreference = {
  storageKey: "detail_page_base_map_id",
  defaultStyleId: "1",
};

// Exported for unit tests
export const buildMapLayerConfig = (
  collection: OGCCollection | null | undefined,
  isWMSAvailable: boolean,
  hasSpatialExtent: boolean,
  isSupportPMTiles: boolean,
  lastSelectedLayer: LayerSwitcherLayer<LayerName> | null = null,
  hasGriddedProducts: boolean = false,
  isGriddedProductsLoading: boolean = false,
  isPMTilesLoading: boolean = false
): LayerSwitcherLayer<LayerName>[] => {
  const layers: LayerSwitcherLayer<LayerName>[] = [];

  if (collection) {
    const datasetTypes = collection.getDatasetType() ?? [];
    const zarrOnlyDataset =
      datasetTypes.length === 1 && datasetTypes[0] === DatasetType.ZARR;
    // Parquet / mixed CO density is shown via PMTiles.
    const hasCoDensity =
      datasetTypes.includes(DatasetType.PARQUET) ||
      datasetTypes.includes(DatasetType.ZARR);

    // Gridded Data takes priority over Spatial Extent — when a zarr record
    // has gridded raster products, there is no need to also offer the
    // Spatial Extent layer.
    const isSupportSpatialExtent =
      hasSpatialExtent &&
      !hasGriddedProducts &&
      (zarrOnlyDataset ||
        (!isWMSAvailable && !hasCoDensity && !isSupportPMTiles));

    // Gridded Data replaces Geoserver on a cloud optimised zarr record, and
    // Data Density replaces it on a parquet record. Both are still loading
    // on first render, so Geoserver is held back while they load too. If
    // neither is available, Geoserver returns as the fallback.
    const isSupportGeoServer =
      isWMSAvailable &&
      !hasGriddedProducts &&
      !isGriddedProductsLoading &&
      !isSupportPMTiles &&
      !isPMTilesLoading;

    if (isSupportPMTiles) {
      const pmtiles: LayerSwitcherLayer<LayerName> = {
        id: LayerName.PMTiles,
        name: "Data Density",
        selected: true,
      };
      layers.push(pmtiles);
    }

    if (isSupportGeoServer) {
      const l: LayerSwitcherLayer<LayerName> = {
        id: LayerName.GeoServer,
        name: "Geoserver",
        selected: true,
      };
      layers.push(l);
    }

    if (hasGriddedProducts) {
      const l: LayerSwitcherLayer<LayerName> = {
        id: LayerName.GriddedRaster,
        name: "Gridded Data",
        selected: false,
      };
      layers.push(l);
    }

    if (isSupportSpatialExtent) {
      const l: LayerSwitcherLayer<LayerName> = {
        id: LayerName.SpatialExtent,
        name: "Spatial Extent",
        selected: false,
      };
      layers.push(l);
    }

    const lastId = lastSelectedLayer?.id;
    const lastStillExists =
      lastId !== undefined && layers.some((l) => l.id === lastId);
    if (lastStillExists) {
      layers.forEach((l) => (l.selected = l.id === lastId));
    } else if (
      layers.length > 0 &&
      layers.find((l) => l.selected) === undefined
    ) {
      layers[0].selected = true;
    }
  }
  return layers;
};

/** GeoServer is the fallback layer. Mount it only after Data Density and
 *  Gridded Data have finished probing and neither one is available. */
export const shouldMountGeoServerLayer = (
  isPMTilesLoading: boolean,
  isSupportPMTiles: boolean,
  isGriddedProductsLoading: boolean,
  hasGriddedProducts: boolean
): boolean =>
  !isPMTilesLoading &&
  !isSupportPMTiles &&
  !isGriddedProductsLoading &&
  !hasGriddedProducts;

interface MapPanelProps {
  mapFocusArea?: LngLatBounds;
  onMapMoveEnd?: (evt: MapEvent) => void;
}

const MapPanel: FC<MapPanelProps> = ({ mapFocusArea, onMapMoveEnd }) => {
  const {
    collection,
    downloadConditions,
    getAndSetDownloadConditions,
    clearDownloadConditions,
    lastSelectedMapLayer,
    setLastSelectedMapLayer,
    selectedWmsLayer,
    setSelectedWmsLayer,
    downloadService,
    originalNetcdfsCoverage,
    selectedCoKey,
    setSelectedCoKey,
    selectionGeneration,
    isCurrentSelectionGeneration,
    setMapSubsettingCapabilities,
    isSubsettingSupported,
  } = useDetailPageContext();

  // `undefined` = the PMTiles metadata probe has not finished yet
  const [pmtilesSupport, setPmtilesSupport] = useState<boolean | undefined>(
    undefined
  );
  const isSupportPMTiles = pmtilesSupport ?? false;
  // Selected base map; dark imagery maps get the dark PMTiles colours
  const [baseMapId, setBaseMapId] = useState<string>(
    () => getInitialStyle(DETAIL_BASE_MAP).id
  );
  const pmtilesTone: BaseMapTone = isDarkBaseMap(baseMapId) ? "dark" : "light";
  const isPMTilesLoading = pmtilesSupport === undefined;

  const [mapLayerConfig, setMapLayerConfig] = useState<
    LayerSwitcherLayer<LayerName>[]
  >([]);
  const [staticLayer, setStaticLayer] = useState<Array<string>>([]);
  const [isWMSAvailable, setIsWMSAvailable] = useState<boolean>(
    collection ? (collection.getWMSLinks()?.length || 0) > 0 : true
  );

  const [_wmsFields, setWMSFields] = useState<GeoserverFieldsResponse[]>([]);
  const [timeSliderSupport, setTimeSliderSupport] = useState<boolean>(false);
  const [drawRectSupport, setDrawRectSupportSupport] = useState<boolean>(false);
  const [discreteTimeSliderValues, setDiscreteTimeSliderValues] = useState<
    Map<string, Array<number>> | null | undefined
  >(undefined);
  const [datePointValue, setDatePointValue] = useState<number>(
    dayjsToUnixMs(dateDefault.min)
  );
  // Period coverage from the selected parquet's PMTiles `.metadata` sidecar
  const [pmtilesPeriodRange, setPmtilesPeriodRange] =
    useState<PMTilesMetadata | null>(null);
  const { isUnderLaptop } = useBreakpoint();
  const theme = useTheme();

  const handlePmtilesMetadataPeriodChange = useCallback(
    (range: PMTilesMetadata | null) => {
      setPmtilesPeriodRange(range);
    },
    []
  );

  const selectedMapLayerId = useMemo(
    () => mapLayerConfig.find((m) => m.selected)?.id,
    [mapLayerConfig]
  );

  // A `rel=summary` link means the record has cloud optimised (zarr / parquet)
  // data behind it, which always supports spatial and datetime subsetting
  const hasCloudOptimisedData = useMemo(
    () => collection?.hasCloudOptimisedData() ?? false,
    [collection]
  );

  const {
    hasProducts: hasGriddedProducts,
    loading: isGriddedProductsLoading,
    hasDates: hasGriddedDates,
    layerProps: griddedLayerProps,
    dateSliderKey: griddedDateSliderKey,
    dateSliderProps: griddedDateSliderProps,
  } = useGriddedRasterLayer(collection);

  const selectedGriddedProduct =
    selectedMapLayerId === LayerName.GriddedRaster
      ? griddedLayerProps.products.find(
          (p) => p.id === griddedLayerProps.layerConfig
        )
      : undefined;
  // Same colormap and range rule as the tiles, so the legend matches them.
  const griddedLegend = useGriddedLegendRange(
    selectedGriddedProduct,
    griddedLayerProps.selectedDate
  );
  // Only surface the gridded-layer's fetch error while it's the selected map
  // layer — an error in a hidden layer shouldn't announce itself.
  const griddedRasterErrorAnnouncement =
    selectedMapLayerId === LayerName.GriddedRaster && griddedLayerProps.error
      ? "Gridded Data is temporarily unavailable"
      : undefined;

  const hasSpatialExtent = useMemo(() => {
    const bbox = collection?.getBBox();
    return Array.isArray(bbox) && bbox.length > 0;
  }, [collection]);

  const [noMapPreview, minDateStamp, maxDateStamp] = useMemo(() => {
    const scope = collection?.getScope();
    const isDocumentScope = scope?.toLowerCase() === "document";
    const noMapPreview = isDocumentScope
      ? !hasSpatialExtent
      : downloadService === DownloadServiceType.Unavailable &&
        !hasSpatialExtent &&
        !isWMSAvailable;

    let start: Dayjs;
    let end: Dayjs;

    // PMTiles layer: sidecar periods are ints; convert to Dayjs only for the slider
    const pmtilesDayjs =
      selectedMapLayerId === LayerName.PMTiles && pmtilesPeriodRange
        ? metadataRangeToDayjs(pmtilesPeriodRange)
        : null;

    // Gridded Data layer: the product's original_date_range, else the first and
    // last day of its dates.
    const griddedDayjs = selectedGriddedProduct
      ? productDatesToDayjs(
          selectedGriddedProduct.dates,
          selectedGriddedProduct.dateRange
        )
      : null;

    // Original NetCDFs: the first and last day of the files
    const filesTimeRange = originalNetcdfsCoverage?.timeRange;

    if (filesTimeRange) {
      start = filesTimeRange.min;
      end = filesTimeRange.max;
    } else if (pmtilesDayjs) {
      start = pmtilesDayjs.minDate;
      end = pmtilesDayjs.maxDate;
    } else if (griddedDayjs) {
      start = griddedDayjs.minDate;
      end = griddedDayjs.maxDate;
    } else {
      start = dateDefault.min;
      end = getAppMaxDate();

      const extent = collection?.getExtent();
      if (extent) {
        const [s, e] = extent.getOverallTemporalRange();
        start = s ?? start;
        end = e ?? end;
      }
    }

    return [noMapPreview, start, end];
  }, [
    collection,
    downloadService,
    hasSpatialExtent,
    isWMSAvailable,
    selectedMapLayerId,
    pmtilesPeriodRange,
    selectedGriddedProduct,
    originalNetcdfsCoverage,
  ]);

  useEffect(() => {
    setMapLayerConfig(
      buildMapLayerConfig(
        collection,
        isWMSAvailable,
        hasSpatialExtent,
        isSupportPMTiles,
        lastSelectedMapLayer,
        hasGriddedProducts,
        isGriddedProductsLoading,
        isPMTilesLoading
      )
    );
  }, [
    collection,
    isWMSAvailable,
    hasSpatialExtent,
    isSupportPMTiles,
    lastSelectedMapLayer,
    hasGriddedProducts,
    isGriddedProductsLoading,
    isPMTilesLoading,
  ]);

  const [filterStartDate, filterEndDate] = useMemo(() => {
    // Only apply stored date range to the map when the selected layer supports time
    if (!isSubsettingSupported(SubsettingType.TimeSlider)) {
      return [undefined, undefined];
    }
    const dateRangeConditionGeneric = downloadConditions.find(
      (condition) => condition.type === DownloadConditionType.DATE_RANGE
    );
    if (!dateRangeConditionGeneric) {
      return [undefined, undefined];
    }
    const dateRangeCondition = dateRangeConditionGeneric as DateRangeCondition;
    const conditionStart = toAppDayjs(
      dateRangeCondition.start,
      dateDefault.DATE_FORMAT
    );
    const conditionEnd = toAppDayjs(
      dateRangeCondition.end,
      dateDefault.DATE_FORMAT
    );
    return [conditionStart, conditionEnd];
  }, [downloadConditions, isSubsettingSupported]);

  const drawFeatures = useMemo(() => {
    const existingBboxConditions = downloadConditions.filter(
      (condition) => condition.type === DownloadConditionType.BBOX
    ) as BBoxCondition[];

    const existingPolygonConditions = downloadConditions.filter(
      (condition) => condition.type === DownloadConditionType.POLYGON
    ) as PolygonCondition[];

    const existingPointConditions = downloadConditions.filter(
      (condition) => condition.type === DownloadConditionType.POINT
    ) as PointCondition[];

    const features: Feature<Polygon | Point>[] = [];

    existingBboxConditions.forEach((condition) => {
      const [west, south, east, north] = condition.bbox;
      features.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [west, north],
              [east, north],
              [east, south],
              [west, south],
              [west, north],
            ],
          ],
        },
        id: condition.id,
        properties: {
          selectionType: "bbox",
          selectionOrder: condition.selectionOrder,
        },
      });
    });

    existingPolygonConditions.forEach((condition) => {
      const closedCoords = [...condition.coordinates, condition.coordinates[0]];
      features.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [closedCoords],
        },
        id: condition.id,
        properties: {
          selectionType: "polygon",
          selectionOrder: condition.selectionOrder,
        },
      });
    });

    existingPointConditions.forEach((condition) => {
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: condition.point },
        id: condition.id,
        properties: {
          selectionType: "point",
          selectionOrder: condition.selectionOrder,
        },
      });
    });

    return features.sort(
      (a, b) =>
        (a.properties?.selectionOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.properties?.selectionOrder ?? Number.MAX_SAFE_INTEGER)
    );
  }, [downloadConditions]);

  // Snap the single-time thumb onto a real mark once discrete times load.
  useEffect(() => {
    if (!discreteTimeSliderValues || !selectedWmsLayer) return;
    const times = discreteTimeSliderValues.get(selectedWmsLayer);
    if (!times?.length) return;
    if (!times.includes(datePointValue)) {
      // GeoServerLayer sorts `times`, so the last one is the newest date.
      // The slider falls back to the same date.
      setDatePointValue(times[times.length - 1]);
    }
  }, [datePointValue, discreteTimeSliderValues, selectedWmsLayer]);

  const geoServerLayerConfig = useMemo(() => {
    // `undefined` = still probing whether the WMS layer is single-time (ncWMS)
    // or a range. Omit MODE so GeoServerLayer does not request tiles yet.
    if (discreteTimeSliderValues === undefined) {
      return { urlParams: {} };
    }
    if (discreteTimeSliderValues) {
      const times = selectedWmsLayer
        ? discreteTimeSliderValues.get(selectedWmsLayer)
        : undefined;
      const timeValue =
        times?.includes(datePointValue) && datePointValue
          ? datePointValue
          : // GeoServerLayer sorts `times`, so use the newest date.
            times?.[times.length - 1];
      return {
        urlParams: {
          TIME: timeValue !== undefined ? dayjs.utc(timeValue) : undefined,
          MODE: Dimension.SINGLE,
        },
      };
    }
    return {
      urlParams: {
        START_DATE: filterStartDate,
        END_DATE: filterEndDate,
        MODE: Dimension.RANGE,
      },
    };
  }, [
    discreteTimeSliderValues,
    datePointValue,
    filterStartDate,
    filterEndDate,
    selectedWmsLayer,
  ]);

  const handleMapChange = useCallback(
    (event: MapEvent | undefined) => {
      event && event.type === MapEventEnum.MOVE_END && onMapMoveEnd?.(event);
    },
    [onMapMoveEnd]
  );

  // Publish live layer/capabilities so download subsetting UI can re-evaluate
  // support independently of when conditions were created.
  useEffect(() => {
    setMapSubsettingCapabilities({
      selectedLayerId: selectedMapLayerId ?? null,
      timeRangeBounds: {
        min: minDateStamp.format(dateDefault.DATE_FORMAT),
        max: maxDateStamp.format(dateDefault.DATE_FORMAT),
      },
      // undefined metadata → null (unknown); false = timeless PMTiles
      pmtilesHasTime:
        pmtilesPeriodRange == null ? null : pmtilesPeriodRange.hasTime,
      geoServerHasTime: timeSliderSupport,
      geoServerDrawRect: drawRectSupport,
      isSupportPMTiles,
      downloadServiceAvailable:
        downloadService !== DownloadServiceType.Unavailable,
      hasCloudOptimisedData,
      griddedRasterHasDates: hasGriddedDates,
      originalNetcdfsHasTime: originalNetcdfsCoverage?.hasTime ?? null,
      originalNetcdfsHasSpatial: originalNetcdfsCoverage?.hasSpatial ?? null,
    });
  }, [
    selectedMapLayerId,
    pmtilesPeriodRange,
    timeSliderSupport,
    drawRectSupport,
    isSupportPMTiles,
    downloadService,
    hasCloudOptimisedData,
    minDateStamp,
    maxDateStamp,
    hasGriddedDates,
    originalNetcdfsCoverage,
    setMapSubsettingCapabilities,
  ]);

  const handleMapLayerChange = useCallback(
    (layer: LayerSwitcherLayer<LayerName>) => {
      layer.selected = true;
      setLastSelectedMapLayer(layer);
      setMapLayerConfig((prevLayers: LayerSwitcherLayer<LayerName>[]) => {
        const layers = [...prevLayers];
        layers.forEach((l) => (l.selected = l.id === layer.id));
        return layers;
      });
    },
    [setLastSelectedMapLayer]
  );

  const handleSliderPointChange = useCallback(
    (
      _event: Event | React.SyntheticEvent<Element, Event> | undefined,
      value: number | number[]
    ) => {
      setDatePointValue(value as number);
    },
    []
  );

  const additionalSlider = useMemo(() => {
    const additionalSliderSx = {
      mx: 0,
      borderRadius: 0,
      backgroundColor: portalTheme.palette.primary6,
    };

    if (selectedMapLayerId === LayerName.GriddedRaster) {
      return hasGriddedDates ? (
        <DateSliderPoint
          key={griddedDateSliderKey}
          {...griddedDateSliderProps}
          sx={additionalSliderSx}
          thumbType={ThumbType.DIAMOND}
        />
      ) : undefined;
    }
    if (discreteTimeSliderValues) {
      return (
        <DateSliderPoint
          valid_points={discreteTimeSliderValues?.get(selectedWmsLayer)}
          onDatePointChange={handleSliderPointChange}
          sx={additionalSliderSx}
          thumbType={ThumbType.DIAMOND}
        />
      );
    }
    return undefined;
  }, [
    discreteTimeSliderValues,
    griddedDateSliderKey,
    griddedDateSliderProps,
    hasGriddedDates,
    handleSliderPointChange,
    selectedMapLayerId,
    selectedWmsLayer,
  ]);

  const onWMSAvailabilityChange = useCallback((isAvailable: boolean) => {
    setIsWMSAvailable(isAvailable);
  }, []);

  const handleBaseMapSwitch = useCallback(
    (target: EventTarget & HTMLInputElement) =>
      setStaticLayer((values) => {
        const e = values?.filter((i) => i !== target.value);
        if (target.checked) {
          e.push(target.value);
        }
        return [...e];
      }),
    []
  );

  const onWmsLayerChange = useCallback(
    (wmsLayerName: string) => setSelectedWmsLayer(wmsLayerName),
    [setSelectedWmsLayer]
  );

  const handleFeaturesChange = useCallback(
    (newFeatures: SelectionFeature[], removeFeature: (id: string) => void) => {
      const bboxConditions: BBoxCondition[] = [];
      const polygonConditions: PolygonCondition[] = [];
      const pointConditions: PointCondition[] = [];
      const validFeatures = newFeatures.filter(isValidSelectionFeature);

      validFeatures.forEach((feature, index) => {
        const id = String(feature.id);
        const selectionType = feature.properties?.selectionType || "bbox";
        const removeCallback = () => removeFeature(id);

        if (feature.geometry.type === "Point") {
          const [lon, lat] = feature.geometry.coordinates;
          pointConditions.push(
            new PointCondition(id, [lon, lat], removeCallback, index)
          );
        } else if (selectionType === "polygon") {
          const coords = feature.geometry.coordinates[0];
          if (coords && coords.length >= 4) {
            const vertices =
              coords.length > 1 &&
              coords[0][0] === coords[coords.length - 1][0] &&
              coords[0][1] === coords[coords.length - 1][1]
                ? coords.slice(0, -1)
                : coords;
            polygonConditions.push(
              new PolygonCondition(
                id,
                vertices as [number, number][],
                removeCallback,
                index
              )
            );
          }
        } else {
          try {
            const bbox = turfBbox(feature);
            if (bbox && bbox.every((n) => isFinite(n))) {
              bboxConditions.push(
                new BBoxCondition(id, bbox, removeCallback, index)
              );
            }
          } catch (e) {
            console.warn("bbox failed on feature", e, feature);
          }
        }
      });

      getAndSetDownloadConditions(DownloadConditionType.BBOX, bboxConditions);
      getAndSetDownloadConditions(
        DownloadConditionType.POLYGON,
        polygonConditions
      );
      getAndSetDownloadConditions(DownloadConditionType.POINT, pointConditions);
    },
    [getAndSetDownloadConditions]
  );

  const hasResettableSelections = useMemo(
    () => hasResettableDownloadConditions(downloadConditions),
    [downloadConditions]
  );

  const handleResetSelections = useCallback(() => {
    resetDownloadConditions(downloadConditions, clearDownloadConditions);
  }, [downloadConditions, clearDownloadConditions]);

  if (!collection) return null;

  const showWmsLegend =
    mapLayerConfig.filter((m) => m?.selected)?.[0]?.id === LayerName.GeoServer;

  const showPmtilesLegend =
    isSupportPMTiles && selectedMapLayerId === LayerName.PMTiles;

  const showGriddedRasterLegend =
    mapLayerConfig.filter((m) => m?.selected)?.[0]?.id ===
      LayerName.GriddedRaster && !!griddedLegend.legendUrl;

  return (
    <>
      <Box
        sx={{
          width: "100%",
          mt: padding.large,
          mb:
            showWmsLegend || showGriddedRasterLegend || showPmtilesLegend
              ? 0
              : padding.large,
          borderRadius: borderRadius.small,
          boxShadow: theme.shadows[1],
          // Visible so the date-slider value label can extend past the rail.
          overflow: "visible",
        }}
      >
        <Box
          id={MAP_DATASET_SELECT_SLOT_ID}
          sx={{
            width: "100%",
            overflow: "hidden",
            borderTopLeftRadius: borderRadius.small,
            borderTopRightRadius: borderRadius.small,
            "&:empty + *": {
              borderTopLeftRadius: borderRadius.small,
              borderTopRightRadius: borderRadius.small,
            },
          }}
        />
        {additionalSlider}
        <Box
          aria-label="map"
          id={mapContainerId}
          sx={{
            width: "100%",
            minHeight: "588px",
            overflow: "hidden",
          }}
        >
          <MapBox
            animate={false}
            baseMap={DETAIL_BASE_MAP}
            panelId={mapContainerId}
            projection={"mercator"}
            announcement={
              noMapPreview
                ? "Dataset preview is not available"
                : griddedRasterErrorAnnouncement
            }
            onMoveEvent={handleMapChange}
            onZoomEvent={handleMapChange}
          >
            <Controls>
              <NavigationControl
                visible={!isUnderLaptop}
                // Reset flies back to this collection's spatial extent
                onReset={(map) => fitToDefaultExtent(map, collection)}
              />
              <ScaleControl />
              <DisplayCoordinate />
              <MenuControlGroup>
                <MenuControl
                  menu={
                    <BaseMapSwitcher
                      baseMap={DETAIL_BASE_MAP}
                      onChange={setBaseMapId}
                    />
                  }
                />
                <MenuControl
                  menu={
                    <ReferenceLayerSwitcher
                      layers={staticBaseLayerConfig}
                      onEvent={handleBaseMapSwitch}
                    />
                  }
                />
                <MenuControl
                  menu={
                    <MapLayerSwitcher
                      layers={mapLayerConfig}
                      onEvent={handleMapLayerChange}
                    />
                  }
                  visible={mapLayerConfig.length !== 0}
                />
                <MenuControl
                  visible={isSubsettingSupported(SubsettingType.TimeSlider)}
                  menu={
                    <DateRange
                      minDate={minDateStamp.format(dateDefault.DATE_FORMAT)}
                      maxDate={maxDateStamp.format(dateDefault.DATE_FORMAT)}
                      getAndSetDownloadConditions={getAndSetDownloadConditions}
                      downloadConditions={downloadConditions}
                      selectionGeneration={selectionGeneration}
                      isCurrentSelectionGeneration={
                        isCurrentSelectionGeneration
                      }
                    />
                  }
                />
                <MenuControl
                  visible={isSubsettingSupported(SubsettingType.DrawRect)}
                  menu={
                    <SpatialSelectionTool
                      onChangeFeatures={handleFeaturesChange}
                      features={drawFeatures}
                      // Disable Point subset for now
                      showPointTool={import.meta.env.MODE !== "prod"}
                    />
                  }
                />
                <MenuControl
                  standalone
                  visible={
                    isSubsettingSupported(SubsettingType.TimeSlider) ||
                    isSubsettingSupported(SubsettingType.DrawRect)
                  }
                  sx={{ paddingTop: "2px" }}
                  menu={
                    <ResetSelections
                      disabled={!hasResettableSelections}
                      onReset={handleResetSelections}
                    />
                  }
                />
              </MenuControlGroup>
            </Controls>
            <Layers>
              <FitToSpatialExtentsLayer
                collection={collection}
                bbox={mapFocusArea}
              />
              {createStaticLayers(staticLayer)}
              {/* Always mounted. This layer is the only source of
                  pmtilesSupport; gating the mount on that flag skips the
                  probe and the switcher never leaves the loading state. */}
              <PMTilesHexLayer
                collection={collection}
                filterStartDate={filterStartDate}
                filterEndDate={filterEndDate}
                visible={selectedMapLayerId === LayerName.PMTiles}
                layerConfig={selectedCoKey}
                onLayerChange={setSelectedCoKey}
                onMetadataPeriodChange={handlePmtilesMetadataPeriodChange}
                onSupportChange={setPmtilesSupport}
                baseMapTone={pmtilesTone}
              />
              <GeojsonLayer
                collection={collection}
                visible={selectedMapLayerId === LayerName.SpatialExtent}
                showExtentPopup
              />
              {hasGriddedProducts && (
                <GriddedRasterLayer
                  {...griddedLayerProps}
                  flagMeanings={griddedLegend.flagMeanings}
                  visible={selectedMapLayerId === LayerName.GriddedRaster}
                />
              )}
              {/* Mount only after Data Density and Gridded Data have
                  finished probing, so a losing WMS load is never started. */}
              {shouldMountGeoServerLayer(
                isPMTilesLoading,
                isSupportPMTiles,
                isGriddedProductsLoading,
                hasGriddedProducts
              ) && (
                <GeoServerLayer
                  layerConfig={geoServerLayerConfig}
                  onLayerChange={onWmsLayerChange}
                  onWMSAvailabilityChange={onWMSAvailabilityChange}
                  setWmsFields={setWMSFields}
                  setTimeSliderSupport={setTimeSliderSupport}
                  setDiscreteTimeSliderValues={setDiscreteTimeSliderValues}
                  setDrawRectSupportSupport={setDrawRectSupportSupport}
                  collection={collection}
                  visible={selectedMapLayerId === LayerName.GeoServer}
                />
              )}
            </Layers>
          </MapBox>
        </Box>
      </Box>
      {/* Show the legend exactly when the GeoServer (WMS) layer is the selected
          map layer - same gate as the GeoServerLayer's own `visible` prop */}
      {showWmsLegend && (
        <Box sx={{ mb: 1, backgroundColor: "white" }}>
          <WmsLegend uuid={collection.id} layerName={selectedWmsLayer} />
        </Box>
      )}
      {showPmtilesLegend && (
        <Box
          sx={{
            mb: 1,
            backgroundColor: "white",
            borderBottomLeftRadius: borderRadius.small,
            borderBottomRightRadius: borderRadius.small,
            overflow: "hidden",
          }}
        >
          <PMTilesLegend tone={pmtilesTone} />
        </Box>
      )}
      {showGriddedRasterLegend && (
        <Box
          sx={{
            mb: 1,
            backgroundColor: "white",
            // Longhand radius keys aren't theme-scaled: a bare 1 is 1px.
            borderBottomLeftRadius: borderRadius.small,
            borderBottomRightRadius: borderRadius.small,
            overflow: "hidden",
          }}
        >
          <GriddedRasterLegend
            legendUrl={griddedLegend.legendUrl}
            range={griddedLegend.range}
            labels={griddedLegend.labels}
            unit={griddedLegend.unit}
            categorical={selectedGriddedProduct?.categorical}
            loading={!griddedLegend.ready}
            variable={selectedGriddedProduct?.variable}
            layerName={selectedGriddedProduct?.label}
          />
        </Box>
      )}
    </>
  );
};

export default MapPanel;
