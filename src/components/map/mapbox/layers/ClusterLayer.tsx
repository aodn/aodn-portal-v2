import { FC, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import MapContext from "../MapContext";
import { GeoJSONSource } from "mapbox-gl";
import MapPopup from "../component/MapPopup";
import {
  defaultMouseEnterEventHandler,
  defaultMouseLeaveEventHandler,
  findSuitableVisiblePoint,
  LayerBasicType,
} from "./Layers";
import SpatialExtents from "../component/SpatialExtents";
import SpiderDiagram from "../component/SpiderDiagram";
import { TestHelper } from "../../../common/test/helper";
import { FeatureCollection, Point } from "geojson";
import {
  MapDefaultConfig,
  MapEventEnum,
  SINGLE_POINT_SYMBOLOGY,
} from "../constants";
import { mergeWithDefaults } from "@/utils/ObjectUtils";
import { generateFeatureCollectionFrom } from "@/utils/GeoJsonUtils";
import CardPopup from "../component/CardPopup";
import { addDataLayer } from "../layerOrder";
import theme from "@/styles/themeRC8";
import { cssFontFamilyToMapboxTextFont } from "@/utils/MapUtils";

interface ClusterSize {
  default?: number | string;
  medium: number | string;
  large: number | string;
  extra_large: number | string;
}

interface ClusterLayerConfig {
  pointCountThresholds: ClusterSize;
  clusterMaxZoom: number;
  clusterRadius: number;
  clusterCircleSize: ClusterSize;
  clusterCircleColor: ClusterSize;
  clusterCircleOpacity: number;
  clusterCircleStrokeWidth: number;
  clusterCircleStrokeColor: string;
  clusterCircleFontFamily: string[];
  clusterCircleTextSize: number;
  unclusterPointColor: string;
  unclusterPointOpacity: number;
  unclusterPointStrokeWidth: number;
  unclusterPointStrokeColor: string;
  unclusterPointRadius: number;
}

interface ClusterLayerProps extends LayerBasicType {
  // Some method inherit from LayerBasicType
  clusterLayerConfig?: Partial<ClusterLayerConfig>;
}

const defaultClusterLayerConfig: ClusterLayerConfig = {
  // point count thresholds define the boundaries between different cluster sizes.
  pointCountThresholds: {
    medium: 20,
    large: 30,
    extra_large: 50,
  },
  clusterMaxZoom: MapDefaultConfig.MAX_ZOOM,
  clusterRadius: 50,
  // circle sizes define the radius(px) of the circles used to represent clusters on the map.
  clusterCircleSize: {
    default: 20,
    medium: 30,
    large: 40,
    extra_large: 60,
  },
  //cluster circle colors define the colors used for the circles representing clusters of different sizes.
  clusterCircleColor: {
    default: "#00B080",
    medium: "#F0E442",
    large: "#E69F00",
    extra_large: "#D083AE",
  },
  clusterCircleOpacity: 0.8,
  clusterCircleStrokeWidth: 1,
  clusterCircleStrokeColor: "#fff",
  clusterCircleTextSize: parseFloat(String(theme.typography.heading4.fontSize)),
  clusterCircleFontFamily: cssFontFamilyToMapboxTextFont(
    theme.typography.heading4.fontFamily,
    { fontWeight: theme.typography.heading4.fontWeight }
  ),
  unclusterPointColor: SINGLE_POINT_SYMBOLOGY.COLOR,
  unclusterPointOpacity: SINGLE_POINT_SYMBOLOGY.OPACITY,
  unclusterPointStrokeWidth: SINGLE_POINT_SYMBOLOGY.STROKE_WIDTH,
  unclusterPointStrokeColor: SINGLE_POINT_SYMBOLOGY.STROKE_COLOR,
  unclusterPointRadius: SINGLE_POINT_SYMBOLOGY.RADIUS,
};

// These function help to get the correct id and reduce the need to set those id in the
// useEffect list
export const getLayerId = (id: string | undefined) => `cluster-layer-${id}`;

export const getClusterSourceId = (layerId: string) => `${layerId}-source`;

export const getClusterLayerId = (layerId: string) => `${layerId}-clusters`;

export const getUnclusterPointId = (layerId: string) =>
  `${layerId}-unclustered-point`;

const ClusterLayer: FC<ClusterLayerProps> = ({
  featureCollection = generateFeatureCollectionFrom(undefined),
  selectedUuids,
  onClickMapPoint: onDatasetSelected,
  tabNavigation,
  preferCurrentCentroid = true,
  clusterLayerConfig,
}: ClusterLayerProps) => {
  const { map } = useContext(MapContext);
  const lastVisiblePointRef = useRef<FeatureCollection<Point> | undefined>(
    undefined
  );
  // Bumped each time the GeoJSON source is created. A style event that does
  // not recreate the source can skip setData when the input collection is the
  // same reference already pushed.
  const sourceGenerationRef = useRef(0);
  const appliedSourceRef = useRef<
    | {
        generation: number;
        collection: FeatureCollection<Point>;
      }
    | undefined
  >(undefined);

  const [layerId, clusterSourceId, clusterLayer, unclusterPointLayer] =
    useMemo(() => {
      const layerId = getLayerId(map?.getContainer().id);
      const clusterSourceId = getClusterSourceId(layerId);
      const clusterLayer = getClusterLayerId(layerId);
      const unclusterPointLayer = getUnclusterPointId(layerId);
      return [layerId, clusterSourceId, clusterLayer, unclusterPointLayer];
    }, [map]);

  // This is used to render the cluster circle and add event handle to circles
  useEffect(() => {
    if (map === null) return;

    // This situation is map object created, hence not null, but not completely loaded
    // ,and therefore you will have problem setting source and layer. Set up a listener
    // to update the state and then this effect can be call again when map loaded.
    const createLayers = () => {
      // Function may call multiple times due to useEffect, it is not possible to avoid
      // these changes so use this check to avoid duplicate add
      if (map?.getSource(clusterSourceId)) return;

      const config = mergeWithDefaults(
        defaultClusterLayerConfig,
        clusterLayerConfig
      );

      map?.setMaxZoom(config.clusterMaxZoom);

      sourceGenerationRef.current += 1;
      map?.addSource(clusterSourceId, {
        type: "geojson",
        data: findSuitableVisiblePoint(
          generateFeatureCollectionFrom(undefined),
          map
        ),
        cluster: true,
        clusterMaxZoom: config.clusterMaxZoom,
        clusterRadius: 50,
      });

      // Add layers for multiple items, that is the cluster
      if (map) {
        addDataLayer(map, {
          id: clusterLayer,
          type: "circle",
          source: clusterSourceId,
          filter: ["has", "point_count"],
          paint: {
            "circle-stroke-width": config.clusterCircleStrokeWidth,
            "circle-stroke-color": config.clusterCircleStrokeColor,
            "circle-opacity": config.clusterCircleOpacity,
            "circle-color": [
              "step",
              ["get", "point_count"],
              config.clusterCircleColor.default,
              config.pointCountThresholds.medium,
              config.clusterCircleColor.medium,
              config.pointCountThresholds.large,
              config.clusterCircleColor.large,
              config.pointCountThresholds.extra_large,
              config.clusterCircleColor.extra_large,
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              config.clusterCircleSize.default,
              config.pointCountThresholds.medium,
              config.clusterCircleSize.medium,
              config.pointCountThresholds.large,
              config.clusterCircleSize.large,
              config.pointCountThresholds.extra_large,
              config.clusterCircleSize.extra_large,
            ],
          },
        });

        addDataLayer(map, {
          id: `${layerId}-cluster-count`,
          type: "symbol",
          source: clusterSourceId,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["concat", ["get", "point_count_abbreviated"], " +"],
            "text-font": config.clusterCircleFontFamily,
            "text-size": config.clusterCircleTextSize,
          },
        });
        // Layer for only 1 item in the circle
        addDataLayer(map, {
          id: unclusterPointLayer,
          type: "circle",
          source: clusterSourceId,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-opacity": config.unclusterPointOpacity,
            "circle-color": config.unclusterPointColor,
            "circle-radius": config.unclusterPointRadius,
            "circle-stroke-width": config.unclusterPointStrokeWidth,
            "circle-stroke-color": config.unclusterPointStrokeColor,
          },
        });
      }

      // Change the cursor to a pointer for cluster circle/uncluster point
      map?.on("mouseenter", clusterLayer, defaultMouseEnterEventHandler);
      map?.on("mouseenter", unclusterPointLayer, defaultMouseEnterEventHandler);
      // Change the cursor back to default when it leaves the cluster circle/unclustered points
      map?.on("mouseleave", clusterLayer, defaultMouseLeaveEventHandler);
      map?.on("mouseleave", unclusterPointLayer, defaultMouseLeaveEventHandler);
    };

    map?.once(MapEventEnum.IDLE, createLayers);

    // When user change the map style, for example change base map, all layer will be removed
    // as per mapbox design, we need to listen to that even and add back the layer
    map?.on(MapEventEnum.STYLEDATA, createLayers);

    return () => {
      map?.off(MapEventEnum.STYLEDATA, createLayers);
      map?.off(MapEventEnum.IDLE, createLayers);
      map?.off("mouseenter", clusterLayer, defaultMouseEnterEventHandler);
      map?.off(
        "mouseenter",
        unclusterPointLayer,
        defaultMouseEnterEventHandler
      );

      map?.off("mouseleave", clusterLayer, defaultMouseLeaveEventHandler);
      map?.off(
        "mouseleave",
        unclusterPointLayer,
        defaultMouseLeaveEventHandler
      );
      // Clean up resource when you click on the next spatial extents, map is
      // still working in this page.
      if (map?.isStyleLoaded()) {
        if (map?.getLayer(clusterLayer)) map?.removeLayer(clusterLayer);

        if (map?.getLayer(`${layerId}-cluster-count`))
          map?.removeLayer(`${layerId}-cluster-count`);

        if (map?.getLayer(unclusterPointLayer))
          map?.removeLayer(unclusterPointLayer);

        if (map?.getLayer(`${layerId}-unclustered-count`))
          map?.removeLayer(`${layerId}-unclustered-count`);

        // Then remove the source
        if (map?.getSource(clusterSourceId)) map?.removeSource(clusterSourceId);
      }
    };
    // Make sure map is the only dependency so that it will not trigger twice run
    // where you will add source and remove layer accidentally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const updateSource = useCallback(() => {
    if (!map?.getSource(clusterSourceId)) return;

    const generation = sourceGenerationRef.current;
    if (
      appliedSourceRef.current?.generation === generation &&
      appliedSourceRef.current.collection === featureCollection
    ) {
      return;
    }

    const newData = findSuitableVisiblePoint(
      featureCollection,
      map,
      lastVisiblePointRef.current,
      preferCurrentCentroid
    );

    (map.getSource(clusterSourceId) as GeoJSONSource).setData(newData);
    lastVisiblePointRef.current = newData;
    appliedSourceRef.current = { generation, collection: featureCollection };
  }, [map, clusterSourceId, featureCollection, preferCurrentCentroid]);

  useEffect(() => {
    updateSource();
    map?.on(MapEventEnum.STYLEDATA, updateSource);
    return () => {
      map?.off(MapEventEnum.STYLEDATA, updateSource);
    };
  }, [map, updateSource]);

  return (
    <>
      <MapPopup layerId={unclusterPointLayer} tabNavigation={tabNavigation} />
      <CardPopup layerId={unclusterPointLayer} tabNavigation={tabNavigation} />
      <SpatialExtents
        layerId={unclusterPointLayer}
        selectedUuids={selectedUuids}
        addedLayerIds={[clusterLayer, unclusterPointLayer]}
        onDatasetSelected={onDatasetSelected}
      />
      <SpiderDiagram
        clusterLayer={clusterLayer}
        clusterSourceId={clusterSourceId}
        unclusterPointLayer={unclusterPointLayer}
        onClickMapPoint={onDatasetSelected}
        tabNavigation={tabNavigation}
        featureCollection={featureCollection}
      />
      <TestHelper
        id={map?.getContainer().id || ""}
        getHeatmapLayer={() => clusterLayer}
      />
    </>
  );
};

export default ClusterLayer;
