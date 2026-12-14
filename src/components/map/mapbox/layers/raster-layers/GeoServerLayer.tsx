import {
  Dispatch,
  FC,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import MapContext, { ProgressType } from "../../MapContext";
import { LayerBasicType, LayerSelectable } from "../Layers";
import { mergeWithDefaults } from "@/utils/ObjectUtils";
import { formatToUrl } from "@/utils/UrlUtils";
import { MapDefaultConfig, MapEventEnum } from "../../constants";
import { addRasterDataLayer } from "../../layerOrder";
import { Position } from "geojson";
import { TestHelper } from "../../../../common/test/helper";
import {
  MapMouseEvent,
  MapMouseEventType,
  MapTouchEvent,
  Popup,
  RasterTileSource,
} from "mapbox-gl";
import {
  FieldType,
  GeoserverFieldsResponse,
  MapFeatureRequest,
  MapFeatureResponse,
  MapLayerResponse,
  MapTileRequest,
} from "@/app/store/GeoserverDefinitions";
import { useAppDispatch } from "@/app/store/hooks";
import {
  fetchGeoServerFieldValues,
  fetchGeoServerMapFeature,
  fetchGeoServerMapFields,
  fetchGeoServerMapLayers,
  WithApiOptions,
} from "@/app/store/searchReducer";
import { CardContent, Typography } from "@mui/material";
import { createRoot, Root } from "react-dom/client";
import dayjs, { Dayjs } from "@/utils/DayjsUtils";
import { dateDefault, playwrightTestIds } from "../../../../common/constants";
import MapLayerSelect from "../../component/MapLayerSelect";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import { ErrorResponse } from "@/utils/ErrorBoundary";
import { SelectItem } from "../../../../common/dropdown/CommonSelect";
import {
  boundingBoxInEpsg3857,
  isMapDrawModeActive,
  panPopupIntoView,
} from "@/utils/MapUtils";
import { checkEmptyArray } from "@/utils/Helpers";
import AdminScreenContext from "../../../../admin/AdminScreenContext";
import { HttpStatusCode } from "axios";
import {
  dayjsToUnixMs,
  formatDateTime,
  formatUtcDateTime,
  getAppMaxDate,
} from "@/utils/DateUtils";
import { layernameRoughlyMatch } from "@/utils/GeoJsonUtils";
import { AppDispatch } from "@/app/store/store";

enum LAYER_VISIBILITY {
  VISIBLE = "visible",
  NONE = "none",
}

export enum Dimension {
  SINGLE = "single",
  RANGE = "range",
}

interface UrlParams {
  LAYERS?: string[];
  BBOX?: string;
  START_DATE?: Dayjs;
  END_DATE?: Dayjs;
  TIME?: Dayjs;
  MODE?: Dimension;
  WIDTH?: number;
  HEIGHT?: number;
  X?: number;
  Y?: number;
}

interface GeoServerLayerConfig {
  urlParams: UrlParams;
  uuid: string;
  tileSize: number;
  minZoom: number;
  maxZoom: number;
  opacity: number;
  bbox: Position;
}

export interface GeoServerLayerProps
  extends LayerBasicType, LayerSelectable<Partial<GeoServerLayerConfig>> {
  onWMSAvailabilityChange?: (isWMSAvailable: boolean) => void;
  setWmsFields: Dispatch<SetStateAction<GeoserverFieldsResponse[]>>;
}

// Example url for mapbox wms resource: "/geowebcache/service/wms?LAYERS=imos%3Aanmn_velocity_timeseries_map&TRANSPARENT=TRUE&VERSION=1.1.1&FORMAT=image%2Fpng&EXCEPTIONS=application%2Fvnd.ogc.se_xml&TILED=true&SERVICE=WMS&REQUEST=GetMap&STYLES=&QUERYABLE=true&SRS=EPSG%3A3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256"

const DEFAULT_WMS_MAP_CONFIG: GeoServerLayerConfig = {
  urlParams: {
    LAYERS: [],
    // Adapt to the Mapbox GL WMS Bbox format
    BBOX: "{bbox-epsg-3857}",
  },
  uuid: "",
  tileSize: 256,
  minZoom: MapDefaultConfig.MIN_ZOOM,
  maxZoom: MapDefaultConfig.MAX_ZOOM,
  bbox: [
    MapDefaultConfig.BBOX_ENDPOINTS.WEST_LON,
    MapDefaultConfig.BBOX_ENDPOINTS.SOUTH_LAT,
    MapDefaultConfig.BBOX_ENDPOINTS.EAST_LON,
    MapDefaultConfig.BBOX_ENDPOINTS.NORTH_LAT,
  ],
  opacity: 1.0,
};

// A click this soon after a tap comes from the same tap.
const TAP_CLICK_GAP_MS = 400;

// Helper functions to generate consistent IDs
const getLayerId = (id: string | undefined) => `${id}-geo-server-layer`;
const getTileSourceId = (layerId: string) => `${layerId}-source`;
export const getTileLayerId = (layerId: string) => `${layerId}-tile`;

const checkWMSAvailability = (
  urlConfig: UrlParams,
  onWMSAvailabilityChange: ((isWMSAvailable: boolean) => void) | undefined
): boolean => {
  // Check if LAYERS is undefined, null, empty array, or contains only empty strings
  const hasValidLayers = checkEmptyArray(urlConfig.LAYERS);

  // Avoid state changes during rendering warning, delay status update for a while
  setTimeout(() => onWMSAvailabilityChange?.(hasValidLayers), 100);
  return hasValidLayers;
};

const getWmsLayerNames = (collection: OGCCollection | undefined) => {
  const layerNames = collection?.getWMSLinks()?.map((link) => link.title);
  return layerNames && layerNames.length > 0 ? layerNames : [];
};

const formWmsLayerOptions = (
  layers: MapLayerResponse[] | undefined
): SelectItem[] => {
  if (!layers || layers.length === 0) return [];
  return layers.map((layer) => ({
    value: layer.name,
    label: layer.title,
    queryable: layer.queryable !== "0",
  }));
};

const checkSupportTimeSliderOrDrawRect = (
  layerName: string,
  fields: GeoserverFieldsResponse[],
  setTimeSliderSupport?: Dispatch<SetStateAction<boolean>>,
  setDrawRectSupportSupport?: Dispatch<SetStateAction<boolean>>
) => {
  const layerFields = fields.find((f) =>
    layernameRoughlyMatch(f.typename, layerName)
  );
  if (layerFields) {
    const foundDatetime = layerFields.fields.some(
      (f) =>
        f.type.toLowerCase() === FieldType.DateTime.toLowerCase() ||
        f.type.toLowerCase() === FieldType.Date.toLowerCase()
    );
    const foundGeo = layerFields.fields.some(
      (f) => f.type.toLowerCase() === FieldType.Geom.toLowerCase()
    );

    setTimeSliderSupport?.(foundDatetime);
    setDrawRectSupportSupport?.(foundGeo);
  } else {
    setTimeSliderSupport?.(false);
    setDrawRectSupportSupport?.(false);
  }
};

const checkSupportDiscreteTimeSlider = (
  dispatch: AppDispatch,
  id: string,
  layerName: string,
  setDiscreteTimeSliderValues?: (
    value: Map<string, Array<number>> | null
  ) => void
) => {
  if (id && layerName) {
    const request: MapFeatureRequest = {
      uuid: id,
      layerName: layerName,
      properties: ["time"],
    };
    dispatch(fetchGeoServerFieldValues(request))
      .unwrap()
      .then((val) => {
        if (val["time"] !== undefined && val["time"].length > 0) {
          const result: Map<string, Array<number>> = new Map();
          // The endpoint returns the times unordered, and in a different
          // order on every call. Sort them here so the last one is the newest.
          result.set(
            layerName,
            val["time"]
              ?.map((v) => dayjsToUnixMs(dayjs.utc(v.toString())))
              .sort((a, b) => a - b)
          );
          setDiscreteTimeSliderValues?.(result);
        } else {
          // Resolved: layer does not use a discrete (single) time axis.
          setDiscreteTimeSliderValues?.(null);
        }
      })
      .catch(() => {
        // Some dataset do not support this function call, in this case
        // assume it didn't support discrete time slider
        setDiscreteTimeSliderValues?.(null);
      });
  }
};

const GeoServerLayer: FC<GeoServerLayerProps> = ({
  layerConfig,
  onLayerChange,
  visible,
  collection,
  onWMSAvailabilityChange,
  setWmsFields,
  setTimeSliderSupport,
  setDrawRectSupportSupport,
  setDiscreteTimeSliderValues,
}: GeoServerLayerProps) => {
  const { map, setLoading: setMapLoading } = useContext(MapContext);
  const { enableGeoServerWhiteList } = useContext(AdminScreenContext);
  const dispatch = useAppDispatch();
  const layerSearchRef = useRef<{
    abort: (reason?: string) => void;
  } | null>(null);
  const popupRef = useRef<Popup | null>();
  const popupRootRef = useRef<Root | null>();
  const [wmsLayers, setWmsLayers] = useState<SelectItem[]>([]);
  const [selectedWmsLayer, setSelectedWmsLayer] = useState<string>(""); // Only handle single wms layer for now. Could be extended to multi-layer in multi-select in future
  const [resolvedTimeMode, setResolvedTimeMode] = useState<
    Dimension | undefined
  >(undefined);

  const [isFetchingWmsLayers, setIsFetchingWmsLayers] = useState(
    collection ? (getWmsLayerNames(collection)?.length || 0) > 0 : true
  );

  const [titleLayerId, sourceLayerId] = useMemo(() => {
    const layerId = getLayerId(map?.getContainer().id);
    const titleLayerId = getTileLayerId(layerId);
    const sourceLayerId = getTileSourceId(layerId);
    return [titleLayerId, sourceLayerId];
  }, [map]);

  const [config, isWMSAvailable] = useMemo(() => {
    let config = mergeWithDefaults(DEFAULT_WMS_MAP_CONFIG, layerConfig);

    if (selectedWmsLayer && selectedWmsLayer.length > 0) {
      config = mergeWithDefaults(config, {
        uuid: collection?.id,
        urlParams: { LAYERS: [selectedWmsLayer] },
      });
    }
    // If you are still fetching, then assume you have layer until you complete
    // fetch then you have a valid value
    const isWMSAvailable = isFetchingWmsLayers
      ? true
      : checkWMSAvailability(config.urlParams, onWMSAvailabilityChange);
    return [config, isWMSAvailable];
  }, [
    collection?.id,
    layerConfig,
    isFetchingWmsLayers,
    onWMSAvailabilityChange,
    selectedWmsLayer,
  ]);

  const tileUrl = useMemo(() => {
    const layerName = config.urlParams.LAYERS?.join(",") || "";
    const timeMode = config.urlParams.MODE ?? resolvedTimeMode;
    // Wait until single-vs-range time is known. ncWMS layers reject a
    // datetime range, so a default 1830/now request would 500.
    if (!config.uuid || !layerName || timeMode === undefined) {
      return [];
    }

    const start =
      config.urlParams.START_DATE === undefined
        ? dateDefault.min
        : config.urlParams.START_DATE;

    const end =
      config.urlParams.END_DATE === undefined
        ? getAppMaxDate()
        : config.urlParams.END_DATE;

    const time =
      config.urlParams.TIME === undefined ||
      config?.urlParams.TIME.isSame(dateDefault.min)
        ? undefined
        : config.urlParams.TIME;

    if (timeMode === Dimension.SINGLE && !time) {
      return [];
    }

    const datetime =
      timeMode === Dimension.SINGLE
        ? `${time?.toISOString()}` // Must ISO format, any slight diff in format will cause internal server error
        : `${formatUtcDateTime(start)}/${formatUtcDateTime(end)}`;

    return [
      formatToUrl<MapTileRequest>({
        baseUrl: `/api/v1/ogc/collections/${config.uuid}/items/wms_map_tile`,
        params: {
          layerName,
          bbox: config?.urlParams?.BBOX,
          datetime,
        },
      }),
    ];
  }, [
    config.urlParams.BBOX,
    config.urlParams.END_DATE,
    config.urlParams.LAYERS,
    config.urlParams.MODE,
    config.urlParams.START_DATE,
    config.urlParams.TIME,
    config.uuid,
    resolvedTimeMode,
  ]);

  const handleWmsLayerChange = useCallback(
    (value: string, shouldCheckDiscreteTimeSlider: boolean = true) => {
      setSelectedWmsLayer(value);
      onLayerChange?.(value);
      setWmsFields?.((prev) => {
        if (prev && prev.length > 0) {
          // Check the field support for the selected wms layer, and then decide if we should enable time slider or draw rect support
          checkSupportTimeSliderOrDrawRect(
            value,
            prev,
            setTimeSliderSupport,
            setDrawRectSupportSupport
          );
        }
        return prev;
      });
      if (shouldCheckDiscreteTimeSlider) {
        // Pause tiles until we know whether this layer is single-time or range.
        setResolvedTimeMode(undefined);
        setDiscreteTimeSliderValues?.(undefined);
        checkSupportDiscreteTimeSlider(dispatch, config.uuid, value, (next) => {
          setDiscreteTimeSliderValues?.(next);
          if (next instanceof Map) {
            setResolvedTimeMode(Dimension.SINGLE);
          } else if (next === null) {
            setResolvedTimeMode(Dimension.RANGE);
          }
        });
      } else {
        setResolvedTimeMode(Dimension.RANGE);
        setDiscreteTimeSliderValues?.(null);
      }
    },
    [
      onLayerChange,
      setWmsFields,
      setTimeSliderSupport,
      setDrawRectSupportSupport,
      dispatch,
      config.uuid,
      setDiscreteTimeSliderValues,
    ]
  );

  // Add the tile layer to the map
  useEffect(() => {
    if (map === null || map === undefined) return;

    const createSource = () => {
      if (isWMSAvailable) {
        // Add the WMS source following Mapbox's example
        if (!map?.getSource(sourceLayerId)) {
          map?.addSource(sourceLayerId, {
            type: "raster",
            tiles: tileUrl,
            tileSize: config.tileSize,
            minzoom: config.minZoom,
            maxzoom: config.maxZoom,
          });
        }
      }
    };

    const createLayers = (
      visibility: LAYER_VISIBILITY = LAYER_VISIBILITY.NONE
    ) => {
      // Check WMS availability before adding the layer
      if (isWMSAvailable) {
        // Add the raster layer, do not add any fitBounds here, it makes the map animate strange. Control it at map level
        if (map && !map.getLayer(titleLayerId)) {
          addRasterDataLayer(map, {
            id: titleLayerId,
            type: "raster",
            source: sourceLayerId,
            paint: {
              // This make sure we can see the rect draw by subsetting.
              "raster-opacity": 0.6,
            },
            layout: {
              visibility: visibility,
            },
          });
        }
      }
    };

    const createLayersOnStyleChange = () => {
      if (tileUrl && tileUrl.length > 0) {
        createSource();
        createLayers(
          visible ? LAYER_VISIBILITY.VISIBLE : LAYER_VISIBILITY.NONE
        );
      }
    };

    const createLayersOnInit = () => {
      if (map?.isStyleLoaded() && tileUrl && tileUrl.length > 0) {
        createSource();
        createLayers(); // Use default LAYER_VISIBILITY.NONE for initial creation
      }
    };

    // If tile URLs arrive after the first idle (time mode resolved late),
    // create the source immediately when the style is already loaded.
    createLayersOnInit();

    const cleanUp = () => {
      if (map === null || map === undefined) return;
      map?.off(MapEventEnum.STYLEDATA, createLayersOnStyleChange);
      // Important to check this because the map may be unloading and when you try
      // to access getLayer or similar function, the style will be undefined and throw
      // exception
      if (map?.isStyleLoaded()) {
        if (titleLayerId && map?.getLayer(titleLayerId)) {
          map?.removeLayer(titleLayerId);
        }
      }
    };

    // Must use idle because the map already loaded if this is not
    // the default layer
    map?.once(MapEventEnum.IDLE, createLayersOnInit);
    map?.on(MapEventEnum.STYLEDATA, createLayersOnStyleChange);

    // Cleanup function
    return () => {
      cleanUp();
    };
  }, [
    config.maxZoom,
    config.minZoom,
    config.tileSize,
    config.urlParams,
    isWMSAvailable,
    map,
    sourceLayerId,
    tileUrl,
    titleLayerId,
    visible,
  ]);

  useEffect(() => {
    // Update source if tileUrl changed
    if (map?.getSource(sourceLayerId)) {
      const rasterSource = map.getSource(sourceLayerId) as RasterTileSource;
      rasterSource.setTiles(tileUrl);
    }
  }, [map, sourceLayerId, tileUrl]);

  useEffect(() => {
    // Create a temporary div for React rendering

    const cleanPopup = () => {
      popupRootRef.current?.unmount();
      popupRootRef.current = null;
      popupRef.current?.remove();
      popupRef.current = null;
    };

    const popupContent = (c: MapFeatureResponse) => {
      return (
        <>
          {c.longitude && c.longitude && (
            <CardContent>
              <Typography component="div" variant="body3Small">
                Latitude: {c.latitude.toFixed(5)}
              </Typography>
              <Typography component="div" variant="body3Small">
                Longitude: {c.longitude.toFixed(5)}
              </Typography>
            </CardContent>
          )}
          {c.featureInfo?.map((value, index) => (
            <CardContent key={index}>
              {value.time && (
                <Typography component="div" variant="body3Small">
                  Time: {formatDateTime(value.time)}
                </Typography>
              )}
              {value.value && (
                <Typography component="div" variant="body3Small">
                  Value: {value.value}
                </Typography>
              )}
            </CardContent>
          ))}
        </>
      );
    };

    const handlePopup = (event: MapMouseEvent | MapTouchEvent) => {
      // Suppress feature popup while drawing bbox/polygon selection
      if (!map || isMapDrawModeActive(map)) return;

      // canvas.width is the backing store (CSS size × devicePixelRatio).
      // event.point and the EPSG:3857 bbox are CSS pixels. On a retina
      // screen those widths are doubled and the click is read too far
      // toward the top-left. clientWidth stays in CSS pixels.
      const canvas = map.getCanvas();
      const width = canvas.clientWidth || canvas.width;
      const height = canvas.clientHeight || canvas.height;
      const request: MapFeatureRequest = {
        uuid: config.uuid || "",
        layerName: config.urlParams.LAYERS?.join(",") || "",
        width,
        height,
        x: Math.round(event.point.x),
        y: Math.round(event.point.y),
        bbox: boundingBoxInEpsg3857(map),
      };

      dispatch(fetchGeoServerMapFeature(request))
        .unwrap()
        .then((response) => {
          cleanPopup();
          if (
            response.featureInfo !== undefined ||
            response.html !== undefined
          ) {
            const popupContainer = document.createElement("div");
            // Some content from server is super long
            popupContainer.style.overflow = "auto";
            popupContainer.style.maxHeight = "300px";
            popupContainer.dataset.testid = playwrightTestIds.DETAIL_MAP_POPUP;

            if (response.html) {
              // The server can return html directly, so we can only use it
              // which restricted our formatting
              popupContainer.innerHTML = response.html;
            } else {
              if (popupRootRef.current === null) {
                popupRootRef.current = createRoot(popupContainer);
              }
              popupRootRef.current?.render(popupContent(response));
            }
            setTimeout(() => {
              // Give time for root render then popup can cal the position
              popupRef.current = new Popup(MapDefaultConfig.DEFAULT_POPUP);
              popupRef.current
                .setLngLat(event.lngLat)
                .setDOMContent(popupContainer)
                .addTo(map);
              // A wide table can push part of the popup off the map
              panPopupIntoView(map, popupRef.current);
            }, 0);
          }
        })
        .catch(() => {
          // Clean up any existing popups on error
          cleanPopup();
        });
    };

    // On phones, MapboxDraw stops the click that follows a tap, so a tap
    // opens the popup by itself.
    let tapStart: { x: number; y: number } | undefined;
    let lastTapAt = 0;

    const onTouchStart = (event: MapTouchEvent) => {
      // Two fingers is a pinch, not a tap.
      tapStart = event.points.length === 1 ? event.point : undefined;
    };

    const onTouchEnd = (event: MapTouchEvent) => {
      const start = tapStart;
      tapStart = undefined;
      if (!start || event.points.length !== 1) return;
      // The finger moved too far, so it was a pan.
      const moved = Math.hypot(
        event.point.x - start.x,
        event.point.y - start.y
      );
      if (moved > MapDefaultConfig.CLICK_TOLERANCE) return;
      lastTapAt = Date.now();
      handlePopup(event);
    };

    const onClick = (event: MapMouseEvent) => {
      // Some browsers still send a click after the tap. Skip it.
      if (Date.now() - lastTapAt < TAP_CLICK_GAP_MS) return;
      handlePopup(event);
    };

    const onDrawInteractionChange = () => {
      if (isMapDrawModeActive(map)) {
        cleanPopup();
      }
    };

    if (map) {
      // Register click and tap handlers if layer should be visible
      if (visible) {
        map?.on<MapMouseEventType>(MapEventEnum.CLICK, onClick);
        map.on("touchstart", onTouchStart);
        map.on("touchend", onTouchEnd);
      }

      map.on("draw.modechange", onDrawInteractionChange);
      map.on("draw.selectionchange", onDrawInteractionChange);

      // Handle visibility changes and layer field fetching on IDLE
      // Given the useEffect run in order, the layer creation is call via MapEventEnum.IDLE
      // so here we need to use MapEventEnum.IDLE too so that it become the next call when IDLE
      map.once(MapEventEnum.IDLE, () => {
        const layer = map?.getLayer(titleLayerId);
        if (layer) {
          const vis = map.getLayoutProperty(titleLayerId, "visibility");
          const targetVis = visible
            ? LAYER_VISIBILITY.VISIBLE
            : LAYER_VISIBILITY.NONE;

          if (vis !== targetVis) {
            // Need update if value diff, this is used to avoid duplicate call to useEffect
            map.setLayoutProperty(titleLayerId, "visibility", targetVis);
          }
        }
      });
    }
    return () => {
      map?.off<MapMouseEventType>(MapEventEnum.CLICK, onClick);
      map?.off("touchstart", onTouchStart);
      map?.off("touchend", onTouchEnd);
      map?.off("draw.modechange", onDrawInteractionChange);
      map?.off("draw.selectionchange", onDrawInteractionChange);
      cleanPopup();
    };
  }, [
    config.urlParams.LAYERS,
    config.uuid,
    dispatch,
    map,
    setDrawRectSupportSupport,
    setMapLoading,
    titleLayerId,
    visible,
  ]);

  // Fetch all WMS layers then fetch all WMS fields for the collection
  useEffect(() => {
    if (!collection) return;

    setMapLoading?.(ProgressType.CIRCLE);

    const fetchLayers = () => {
      setResolvedTimeMode(undefined);
      setDiscreteTimeSliderValues?.(undefined);
      const layerName = getWmsLayerNames(collection)?.[0] || "";

      const wmsFieldsRequest: WithApiOptions<MapFeatureRequest> = {
        // We don't pass layername here because we want to get all the fields for all wfs links in the collection
        uuid: collection.id,
        enableGeoServerWhiteList: enableGeoServerWhiteList,
        // A 500 here marks WMS as unavailable, so fail fast instead of using
        // the default 10 retries with exponential back-off
        retries: 2,
      };

      if (layerName && layerName.trim().length > 0) {
        // We don't pass layername here because we want to get all the fields for all wms links in the collection
        const wmsLayersRequest: WithApiOptions<MapFeatureRequest> = {
          uuid: collection.id,
          retries: 2,
        };

        // Cancel in progress search if exist
        layerSearchRef.current?.abort();
        const search = dispatch(fetchGeoServerMapLayers(wmsLayersRequest));
        layerSearchRef.current = search;

        search
          .unwrap()
          .then((layers: MapLayerResponse[]) => {
            // Set fetched layers to wmsLayers because we successfully get the layers from geoserver capabilities
            if (layers && layers.length > 0 && !(search as any).aborted) {
              const wmsLayerOptions = formWmsLayerOptions(layers);
              if (wmsLayerOptions && wmsLayerOptions.length > 0) {
                setWmsLayers(wmsLayerOptions);
              }
              onWMSAvailabilityChange?.(true);
            }
            return layers;
          })
          .then((layersFromGeoserver: MapLayerResponse[]) => {
            dispatch(fetchGeoServerMapFields(wmsFieldsRequest))
              .unwrap()
              .then((mapFields: GeoserverFieldsResponse[]) => {
                // Successfully fetched fields, loading is completed
                setWmsFields(mapFields);

                // Only check discrete time slider when it is  ncWms layer,
                const shouldCheckDiscreteTimeSlider =
                  layersFromGeoserver[0].ncWmsLayerInfo !== undefined;
                // Using the return layer name from the ogcapi to make sure the layer name is correct, because the one in metadata could be wrong and cause issue for later wms request
                handleWmsLayerChange(
                  formWmsLayerOptions(layersFromGeoserver)[0].value || "",
                  shouldCheckDiscreteTimeSlider
                );
              })
              .catch((error: ErrorResponse) => {
                if (error.statusCode === 404) {
                  // Although no associated fields found for this layer, we can still display the layer
                  // using the return layer name from ogcapi
                  handleWmsLayerChange(
                    formWmsLayerOptions(layersFromGeoserver)[0].value || ""
                  );
                } else if (
                  error.statusCode === HttpStatusCode.Unauthorized ||
                  error.statusCode === HttpStatusCode.InternalServerError
                ) {
                  // If is not allowed likely due to whitelist, we should set the wms not support to block display WMS layer
                  onWMSAvailabilityChange?.(false);
                } else {
                  console.warn("Failed to fetch fields, ok to ignore", error);
                }
              })
              .finally(() => {
                setMapLoading?.(undefined);
                setIsFetchingWmsLayers(false);
              });
          })
          .catch((error) => {
            // Fail or terminated fetch layer, assume WMS not available
            if (error.name !== "AbortError") {
              // If abort means there is another result coming, so we cannot
              // set value conclusively for now.
              onWMSAvailabilityChange?.(false);
            }
          })
          .finally(() => {
            setMapLoading?.(undefined);
            setIsFetchingWmsLayers(false);
          });
      } else {
        setIsFetchingWmsLayers(false);
        setMapLoading?.(undefined);
      }
    };
    const layerName = getWmsLayerNames(collection)?.[0] || "";
    if (layerName && layerName.trim().length > 0) {
      setIsFetchingWmsLayers(true);
      onWMSAvailabilityChange?.(true); // Show the loading status again

      fetchLayers();
    } else {
      setIsFetchingWmsLayers(false);
      onWMSAvailabilityChange?.(false);
      setMapLoading?.(undefined);
    }
  }, [
    collection,
    dispatch,
    enableGeoServerWhiteList,
    handleWmsLayerChange,
    onWMSAvailabilityChange,
    setDiscreteTimeSliderValues,
    setMapLoading,
    setWmsFields,
  ]);

  return (
    <>
      {visible && (
        <MapLayerSelect
          layersOptions={wmsLayers}
          selectedLayer={selectedWmsLayer}
          handleSelectLayer={(value: string) => handleWmsLayerChange(value)}
          isLoading={isFetchingWmsLayers}
          loadingText="Fetching Geoserver Layers..."
        />
      )}

      <TestHelper
        id={map?.getContainer().id || ""}
        getGeoServerTileLayer={() => titleLayerId}
        isGeoServerVisible={() => visible}
      />
    </>
  );
};

export default GeoServerLayer;
