import React, {
  memo,
  useCallback,
  useEffect,
  useState,
  useMemo,
  startTransition,
} from "react";
import type {
  LngLatBounds,
  Map as MapboxMap,
  MapEvent,
  ProjectionSpecification,
  StyleSpecification,
} from "mapbox-gl";
// ESM build of mapbox-gl with the worker configured; see mapboxgl.ts
import mapboxgl from "@/components/map/mapbox/mapboxgl";
import MapContext, { ProgressType } from "./MapContext";
import "mapbox-gl/dist/mapbox-gl.css";
import ERSIWorldImagery from "./styles/ESRIWorldImagery.json";
import debounce from "lodash/debounce";
import { TestHelper } from "../../common/test/helper";
import { MapDefaultConfig, MapEventEnum } from "./constants";
import { getSavedBaseMapId } from "@/utils/BaseMapStorageUtils";
import { CircularProgress, LinearProgress, Paper } from "@mui/material";
import { portalTheme } from "../../../styles";
import { InfoStatusType } from "../../info/InfoDefinition";
import InfoCard from "../../info/InfoCard";

export interface MapBasicType {
  animate?: boolean;
  announcement?: string;
  bbox?: LngLatBounds;
  centerLongitude?: number;
  centerLatitude?: number;
  progress?: ProgressType | undefined;
  minZoom?: number;
  maxZoom?: number;
  onLoad?: () => void;
  onZoomEvent?: (event: MapEvent | undefined) => void;
  onMoveEvent?: (event: MapEvent | undefined) => void;
  panelId: string;
  projection?: ProjectionSpecification | string;
  zoom?: number;
}

// A page that remembers the user's base map in localStorage under its own key
export interface BaseMapPreference {
  storageKey: string;
  defaultStyleId: string;
}

interface MapProps extends MapBasicType {
  baseMap?: BaseMapPreference;
}

// Styles can be found here https://developers.arcgis.com/rest/basemap-styles/
// but require feeds.
const styles = [
  {
    id: "1",
    name: "Street Map",
    style: "mapbox://styles/mapbox/streets-v12",
  },
  {
    id: "2",
    name: "Topographic Map",
    style: "mapbox://styles/mapbox/outdoors-v12",
  },
  {
    id: "3",
    name: "Satellite Map",
    style: "mapbox://styles/mapbox/satellite-v9",
    dark: true,
  },
  {
    id: "4",
    name: "World Imagery",
    style: ERSIWorldImagery as StyleSpecification,
    dark: true,
    attribution:
      "Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
  },
  // Add more styles as needed
];

// The base map last picked under this key, else the page default, else the app default
const getInitialStyle = (baseMap?: BaseMapPreference) => {
  const savedId = baseMap && getSavedBaseMapId(baseMap.storageKey);
  return (
    styles.find((s) => s.id === savedId) ??
    styles.find((s) => s.id === baseMap?.defaultStyleId) ??
    styles[MapDefaultConfig.DEFAULT_STYLE]
  );
};

const isDarkBaseMap = (styleId: string): boolean =>
  styles.find((s) => s.id === styleId)?.dark === true;

const { WEST_LON, EAST_LON, NORTH_LAT, SOUTH_LAT } =
  MapDefaultConfig.BBOX_ENDPOINTS;
const defaultBbox = new mapboxgl.LngLatBounds([
  WEST_LON,
  SOUTH_LAT,
  EAST_LON,
  NORTH_LAT,
]);

// One whole world is this wide at zoom 0, and doubles every zoom level.
const WORLD_WIDTH_AT_ZOOM_0 = 512;

const progressBar = (loading: ProgressType | undefined) => {
  switch (loading) {
    case ProgressType.CIRCLE:
      return (
        <Paper
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            position: "absolute",
            backgroundColor: "black",
            opacity: 0.15,
            height: "100%",
            width: "100%",
            zIndex: 500,
          }}
        >
          <CircularProgress
            sx={{ color: "#4ecdc4", opacity: 1 }}
            thickness={6}
          />
        </Paper>
      );
    case ProgressType.LINEAR:
      return (
        <LinearProgress
          sx={{ color: "#4ecdc4", height: 8 }}
          data-testid="map-loading"
        />
      );
    default:
      return <></>;
  }
};

const ReactMap = memo(
  ({
    animate = false,
    announcement = undefined,
    baseMap,
    bbox = defaultBbox,
    children,
    progress = undefined,
    minZoom = MapDefaultConfig.MIN_ZOOM,
    maxZoom = MapDefaultConfig.MAX_ZOOM,
    panelId,
    projection = MapDefaultConfig.PROJECTION,
    onLoad,
    onZoomEvent,
    onMoveEvent,
    zoom = MapDefaultConfig.ZOOM,
  }: React.PropsWithChildren<MapProps>) => {
    const [map, setMap] = useState<MapboxMap | null>(null);
    const [loading, setLoading] = useState<ProgressType | undefined>(progress);
    const [containerRef, setContainerRef] = useState<HTMLElement | null>(null);

    // 1. Create the debounced functions using useMemo
    const debounceOnZoomEvent = useMemo(
      () =>
        debounce((event: MapEvent | undefined) => {
          onZoomEvent?.(event);
        }, MapDefaultConfig.DEBOUNCE_BEFORE_EVENT_FIRE),
      [onZoomEvent] // Re-creates when the prop changes
    );

    const debounceOnMoveEvent = useMemo(
      () =>
        debounce((event: MapEvent | undefined) => {
          onMoveEvent?.(event);
        }, MapDefaultConfig.DEBOUNCE_BEFORE_EVENT_FIRE),
      [onMoveEvent]
    );

    const initializeMap = useCallback(() => {
      try {
        // Check if container exists
        const container = document.getElementById(panelId);
        if (!container) {
          return null;
        } else {
          setContainerRef(document.getElementById(panelId));
        }

        // Create new map instance. A 0-height container makes Chromium/Edge
        // (especially on Linux) throw "Failed to initialize WebGL".
        const newMap = new mapboxgl.Map({
          container: panelId,
          accessToken: import.meta.env.VITE_MAPBOX_ACCESS_TOKEN,
          style: getInitialStyle(baseMap).style,
          minZoom: minZoom,
          maxZoom: maxZoom,
          testMode: import.meta.env.MODE === "playwright-local",
          attributionControl: true,
          failIfMajorPerformanceCaveat: false,
          // Default 3px is too tight for a finger tap; larger values still
          // count as a click instead of a pan.
          clickTolerance: 15,
          localIdeographFontFamily:
            "'Open Sans', 'Open Sans CJK SC', sans-serif",
        });

        newMap.once(MapEventEnum.LOAD, () => {
          onLoad?.();
          // Make sure map draw complete before changing the controls
          setTimeout(() => {
            // Remove scale control if it exists
            const scaleElement = newMap
              .getContainer()
              .querySelector(".mapboxgl-ctrl-scale");
            if (scaleElement) {
              (scaleElement as HTMLElement).style.display = "none";
            }
          }, 0);
        });

        return newMap;
      } catch (err) {
        console.error("Map initialization failed:", err);
      }
    }, [panelId, minZoom, maxZoom, onLoad, baseMap]);

    useEffect(() => {
      const setupMap = () => {
        const map = initializeMap();
        if (!map) return;

        map.setProjection(projection);
        // Stop drag cause map to rotate.
        map.dragRotate.disable();
        // Keep pinch zoom but stop two-finger rotation and two-finger tilt.
        map.touchZoomRotate.disableRotation();
        map.touchPitch.disable();
        // Shift+arrow keys rotate and tilt; arrow pan and +/- zoom stay on.
        map.keyboard.disableRotation();

        // No map may zoom out past one whole world, or mapbox repeats
        // longitudes and stops keeping the view centred.
        const applyMinZoom = () => {
          const width = map.getContainer().offsetWidth;
          if (!width) return;
          map.setMinZoom(
            Math.max(minZoom, Math.log2(width / WORLD_WIDTH_AT_ZOOM_0))
          );
        };
        applyMinZoom();

        // If exist fit the map to this area, this useful if url pass around and
        // the bbox in the url is not the default area of the map
        // Use same function to save processing
        const cancelDebounceAndStartMove = (event: MapEvent) => {
          debounceOnMoveEvent.cancel();
          // Give start move event a chance to send to listener
          onMoveEvent?.(event);
        };

        const cancelDebounceAndStartZoom = (event: MapEvent) => {
          debounceOnZoomEvent.cancel();
          // Give start zoom event a chance to send to listener
          onZoomEvent?.(event);
        };

        map.on(MapEventEnum.MOVE_START, cancelDebounceAndStartMove);
        map.on(MapEventEnum.ZOOM_START, cancelDebounceAndStartZoom);

        // Do not setup here, the useEffect block will setup it correctly, if you set it here
        // you will get one extra data load which is of no use.
        // map.on("zoomend", debounceOnZoomEvent);
        // map.on("moveend", debounceOnMoveEvent);

        // Create a resize observer to the canvas so we know if its size have changed
        // we need to redraw the map
        const container = map.getContainer();
        const resizeObserver = new ResizeObserver((_) =>
          // https://stackoverflow.com/questions/70533564/mapbox-gl-flickers-when-resizing-the-container-div
          setTimeout(() => {
            try {
              if (container.offsetWidth > 0 || container.offsetHeight > 0) {
                map?.resize();
                applyMinZoom();
              }
            } catch (error: any) {
              /* empty */
            }
          }, 100)
        );
        resizeObserver.observe(container);

        if (import.meta.env.MODE === "playwright-local") {
          //map.showPadding = true;
          //map.showCollisionBoxes = true;
        }

        setMap(map);

        return () => {
          resizeObserver.unobserve(container);

          // We need this when the map destroy
          map.off(MapEventEnum.ZOOM_END, debounceOnZoomEvent);
          map.off(MapEventEnum.MOVE_END, debounceOnMoveEvent);
          map.off(MapEventEnum.MOVE_START, cancelDebounceAndStartMove);
          map.off(MapEventEnum.ZOOM_START, cancelDebounceAndStartZoom);
          map.remove();
          setMap(null);
        };
      };

      // Defer until BOTH width and height are non-zero. Edge often has a
      // positive width and height 0; creating WebGL then throws
      // "Failed to initialize WebGL".
      const container = document.getElementById(panelId);
      if (
        container &&
        (container.offsetWidth === 0 || container.offsetHeight === 0)
      ) {
        let mapCleanup: (() => void) | undefined;
        const ro = new ResizeObserver(() => {
          if (container.offsetWidth > 0 && container.offsetHeight > 0) {
            ro.disconnect();
            mapCleanup = setupMap() ?? undefined;
          }
        });
        ro.observe(container);
        return () => {
          ro.disconnect();
          mapCleanup?.();
        };
      }

      const cleanup = setupMap();

      return () => {
        cleanup?.();
      };
    }, [
      panelId,
      initializeMap,
      projection,
      minZoom,
      debounceOnZoomEvent,
      debounceOnMoveEvent,
      onMoveEvent,
      onZoomEvent,
    ]);

    useEffect(() => {
      if (!map || !bbox || !containerRef?.isConnected) return;
      // Turn off event to avoid looping
      map.off(MapEventEnum.ZOOM_END, debounceOnZoomEvent);
      map.off(MapEventEnum.MOVE_END, debounceOnMoveEvent);
      // DO NOT use fitBounds(), it will cause the zoom and padding adjust so
      // you end up map area drift.
      if (animate) {
        map.easeTo({
          center: bbox.getCenter(),
          zoom: zoom,
        });
      } else {
        map.jumpTo({
          center: bbox.getCenter(),
          zoom: zoom,
        });
      }
      // Re-attach after the programmatic move. An already-idle map never emits
      // idle again, so drag would not start a new search. Register idle with
      // map.on and this same function: map.once stores a wrapper, so map.off
      // of the original callback does not remove it.
      const onIdle = () => {
        map.off(MapEventEnum.IDLE, onIdle);
        map.on(MapEventEnum.ZOOM_END, debounceOnZoomEvent);
        map.on(MapEventEnum.MOVE_END, debounceOnMoveEvent);
      };
      if (map.idle()) {
        onIdle();
      } else {
        map.on(MapEventEnum.IDLE, onIdle);
      }
      return () => {
        map.off(MapEventEnum.IDLE, onIdle);
        map.off(MapEventEnum.ZOOM_END, debounceOnZoomEvent);
        map.off(MapEventEnum.MOVE_END, debounceOnMoveEvent);
      };
    }, [
      bbox,
      zoom,
      map,
      debounceOnZoomEvent,
      debounceOnMoveEvent,
      animate,
      containerRef?.isConnected,
    ]);

    useEffect(() => startTransition(() => setLoading(progress)), [progress]);

    // Only render if map is initialized and container is still connected
    if (!map || !containerRef?.isConnected) {
      return null;
    }

    return (
      <MapContext.Provider value={{ map: map, setLoading: setLoading }}>
        {progressBar(loading)}
        <Paper
          data-testid="announcement-panel"
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            position: "absolute",
            height: "100%",
            width: "100%",
            background: "transparent",
            pointerEvents: announcement?.startsWith("model")
              ? undefined
              : "none",
            visibility: announcement ? "visible" : "hidden",
          }}
        >
          <InfoCard
            infoContent={{
              body: announcement?.replace(/^model:/, "") || "",
            }}
            status={InfoStatusType.WARNING}
            sx={{
              boxShadow: "unset",
              width: "480px",
              height: "56px",
              bgcolor: portalTheme.palette.primary6,
              borderRadius: "6px",
            }}
            contentSx={{
              padding: 0,
              px: 2,
              textAlign: "center",
              ...portalTheme.typography.title2Regular,
            }}
          />
        </Paper>
        <TestHelper id={panelId} getMap={() => map} />
        {children}
      </MapContext.Provider>
    );
  }
);
ReactMap.displayName = "ReactMap";
export default ReactMap;

export { styles, getInitialStyle, isDarkBaseMap };
