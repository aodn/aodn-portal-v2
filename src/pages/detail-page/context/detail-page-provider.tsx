import { ErrorResponse } from "@/utils/ErrorBoundary";
import { useParams } from "react-router-dom";
import { FC, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  fetchDatasetMetadataByUuid,
  fetchResultByUuidNoStore,
} from "@/app/store/searchReducer";
import { DatasetMetadata } from "@/app/store/DatasetMetadataDefinitions";
import { DetailPageContext } from "./detail-page-context";
import {
  OGCCollection,
  ORIGINAL_NETCDFS_KEY,
} from "@/app/store/OGCCollectionDefinitions";
import { DownloadServiceType } from "@/app/store/datasetEnums";
import { useAppDispatch } from "@/app/store/hooks";
import {
  defaultMapSubsettingCapabilities,
  DownloadConditionType,
  evaluateSubsettingSupport,
  IDownloadCondition,
  MapSubsettingCapabilities,
  OriginalNetcdfsCoverage,
  SubsettingType,
} from "./DownloadDefinitions";
import { periodNumberToDayjs } from "@/components/map/mapbox/layers/pmtiles/Common";
import "mapbox-gl/dist/mapbox-gl.css";
import "@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css";
import { AnalyticsEvent } from "@/analytics/analyticsEvents";
import { trackCustomEvent } from "@/analytics/customEventTracker";
import {
  LayerName,
  LayerSwitcherLayer,
} from "@/components/map/mapbox/controls/menu/MapLayerSwitcher";

interface DetailPageProviderProps {
  children: ReactNode;
}

// Exported for unit tests. Reads the original NetCDFs key of
// `dataset_metadata`. Returns null when it gives no answer, so the map layer
// decides as before.
export const toOriginalNetcdfsCoverage = (
  metadata: DatasetMetadata | undefined
): OriginalNetcdfsCoverage | null => {
  const item = metadata?.[ORIGINAL_NETCDFS_KEY];
  // No `time` key means an older backend that does not send it
  if (!item || item.time === undefined) return null;
  const { time } = item;
  const min = time ? periodNumberToDayjs(time.min_date) : undefined;
  const max = time ? periodNumberToDayjs(time.max_date) : undefined;
  return {
    hasTime: time !== null,
    timeRange: min && max && !min.isAfter(max) ? { min, max } : undefined,
    hasSpatial: item.lat != null && item.lng != null,
  };
};

export const DetailPageProvider: FC<DetailPageProviderProps> = ({
  children,
}) => {
  const { uuid } = useParams();
  const dispatch = useAppDispatch();
  const [collection, setCollection] = useState<OGCCollection | undefined>(
    undefined
  );
  const [fetchError, setFetchError] = useState<{
    uuid: string;
    notFound: boolean;
  }>();
  const [collectionUuid, setCollectionUuid] = useState(uuid);
  if (collectionUuid !== uuid) {
    setCollectionUuid(uuid);
    setCollection(undefined);
    setFetchError(undefined);
  }
  const currentError = fetchError?.uuid === uuid ? fetchError : undefined;
  const isCollectionNotFound = currentError?.notFound === true;
  const isTemporaryError = currentError?.notFound === false;
  const [downloadConditions, _setDownloadConditions] = useState<
    IDownloadCondition[]
  >([]);
  const [selectedWmsLayer, setSelectedWmsLayer] = useState<string>("");
  const [selectedCoKey, setSelectedCoKey] = useState<string>("");
  const [lastSelectedMapLayer, setLastSelectedMapLayer] =
    useState<LayerSwitcherLayer<LayerName> | null>(null);
  const [downloadService, setDownloadService] = useState<DownloadServiceType>(
    DownloadServiceType.Unavailable
  );
  const [mapSubsettingCapabilities, setMapSubsettingCapabilities] =
    useState<MapSubsettingCapabilities>(defaultMapSubsettingCapabilities);
  const [coverageResult, setCoverageResult] = useState<{
    uuid: string;
    coverage: OriginalNetcdfsCoverage | null;
  }>();
  // Only use a result for this collection and this download
  const isOriginalNetcdfs =
    downloadService === DownloadServiceType.OriginalNetcdfs;
  const originalNetcdfsCoverage =
    isOriginalNetcdfs && coverageResult && coverageResult.uuid === uuid
      ? coverageResult.coverage
      : null;

  const getAndSetDownloadConditions = useCallback(
    (
      type: DownloadConditionType,
      conditions: IDownloadCondition[]
    ): IDownloadCondition[] => {
      let p: IDownloadCondition[] = [];
      _setDownloadConditions((prev) => {
        p = prev.filter((condition) => condition.type === type);
        return prev
          .filter((condition) => condition.type !== type)
          .concat(conditions);
      });
      return p;
    },
    []
  );

  const removeDownloadCondition = useCallback(
    (condition: IDownloadCondition) => {
      _setDownloadConditions((prev) =>
        prev.filter(
          (cs) => !(cs.type === condition.type && cs.id === condition.id)
        )
      );
    },
    []
  );

  const clearDownloadConditions = useCallback(
    (types: DownloadConditionType[]) =>
      _setDownloadConditions((prev) =>
        prev.filter((c) => !types.includes(c.type))
      ),
    []
  );

  // Mirrors `selectedCoKey` synchronously so rapid switches compare against
  // the latest selection, not a stale render value.
  const selectedCoKeyRef = useRef("");
  // Bumped on every real dataset change. Debounced time-range commits capture
  // the generation when scheduled and are rejected if it is no longer current.
  const selectionGenerationRef = useRef(0);
  const [selectionGeneration, setSelectionGeneration] = useState(0);

  const selectCoKey = useCallback(
    (key: string) => {
      const prev = selectedCoKeyRef.current;
      if (key === prev) return;
      selectedCoKeyRef.current = key;
      // The initial default selection ("" → key) is not a dataset change, so
      // keep any existing time subset. A real change invalidates it because
      // the new dataset has its own temporal bounds.
      if (prev) {
        selectionGenerationRef.current += 1;
        setSelectionGeneration(selectionGenerationRef.current);
        clearDownloadConditions([DownloadConditionType.DATE_RANGE]);
      }
      setSelectedCoKey(key);
    },
    [clearDownloadConditions]
  );

  const isCurrentSelectionGeneration = useCallback(
    (generation: number) => generation === selectionGenerationRef.current,
    []
  );

  useEffect(() => {
    if (!uuid) return;
    let cancelled = false;
    dispatch(fetchResultByUuidNoStore({ uuid }))
      .unwrap()
      .then((collection) => {
        if (cancelled) return;
        if (!collection) {
          setFetchError({ uuid, notFound: false });
          return;
        }
        setCollection(collection);
        setFetchError(undefined);

        // Track analytics when user views a dataset details page
        trackCustomEvent(AnalyticsEvent.DETAILS_PAGE_DATASET, {
          details_page_dataset_group: Array.isArray(
            collection.properties?.dataset_group
          )
            ? collection.properties.dataset_group.join(",")
            : undefined,
          details_page_dataset_id: uuid,
          details_page_dataset_title: collection.title,
        });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Error fetching collection by UUID:", error);
        setFetchError({
          uuid,
          notFound: error instanceof ErrorResponse && error.statusCode === 404,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, uuid]);

  // Original NetCDFs: ask which filters the files support. While this loads,
  // or if it fails, the map layer decides as before.
  useEffect(() => {
    if (!uuid || !isOriginalNetcdfs) return;
    let cancelled = false;
    dispatch(fetchDatasetMetadataByUuid({ uuid }))
      .unwrap()
      .then((metadata) => {
        if (cancelled) return;
        setCoverageResult({
          uuid,
          coverage: toOriginalNetcdfsCoverage(metadata),
        });
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("Cannot get the original NetCDFs coverage:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, uuid, isOriginalNetcdfs]);

  // Layer-aware: GeoServer time support does not imply PMTiles time (and vice versa).
  const isSubsettingSupported = useCallback(
    (type: SubsettingType) =>
      evaluateSubsettingSupport(type, mapSubsettingCapabilities, {
        PMTiles: LayerName.PMTiles,
        GeoServer: LayerName.GeoServer,
        GriddedRaster: LayerName.GriddedRaster,
      }),
    [mapSubsettingCapabilities]
  );

  return (
    <DetailPageContext.Provider
      value={{
        collection,
        setCollection,
        isCollectionNotFound,
        isTemporaryError,
        downloadConditions,
        getAndSetDownloadConditions,
        removeDownloadCondition,
        clearDownloadConditions,
        selectedWmsLayer,
        setSelectedWmsLayer,
        selectedCoKey,
        setSelectedCoKey: selectCoKey,
        selectionGeneration,
        isCurrentSelectionGeneration,
        lastSelectedMapLayer,
        setLastSelectedMapLayer,
        downloadService,
        setDownloadService,
        originalNetcdfsCoverage,
        mapSubsettingCapabilities,
        setMapSubsettingCapabilities,
        isSubsettingSupported,
      }}
    >
      {children}
    </DetailPageContext.Provider>
  );
};
