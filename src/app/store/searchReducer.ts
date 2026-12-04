import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios, { AxiosError } from "axios";
import axiosRetry, { isNetworkError, isRetryableError } from "axios-retry";
import { ParameterState, Vocab } from "./componentParamReducer";
import {
  SearchControl,
  SearchParameters,
  SuggesterParameters,
} from "./searchTypes";
import {
  cqlDefaultFilters,
  DatasetGroup,
  IsNotNull,
  ParameterVocabsIn,
  PlatformFilter,
  PolygonOperation,
  TemporalAfterOrBefore,
  TemporalDuring,
  UpdateFrequency,
  Status,
  StaticAreasFilter,
  ExcludeDatasetScope,
} from "@/components/common/cqlFilters";
import { OGCCollection, OGCCollections } from "./OGCCollectionDefinitions";
import {
  createErrorResponse,
  errorHandling,
  ErrorResponse,
} from "@/utils/ErrorBoundary";
import { mergeWithDefaults } from "@/utils/ObjectUtils";
import { toDatasetStatus } from "@/utils/DatasetStatusUtils";
import { createFilterString } from "@/utils/StringUtils";
import { getSearchSessionId } from "@/utils/SearchSession";
import {
  CoEstimateRequest,
  DatasetDownloadRequest,
  WFSDownloadRequest,
} from "@/pages/detail-page/context/DownloadDefinitions";
import {
  formatUtcDateTime,
  toAppDayjs,
  toUtcEndOfDay,
  toUtcStartOfDay,
} from "@/utils/DateUtils";
import {
  getDateConditionFrom,
  getFormatFrom,
  getKeyFrom,
  getMultiPolygonFrom,
} from "@/utils/DownloadConditionUtils";
import { DownloadFileType } from "@/pages/detail-page/features/download/constants";
import { trackSearchResultParameters } from "@/analytics/searchParamsEvent";
import { trackHttpRequestError } from "@/analytics/httpRequestErrEvent";
import {
  MapFeatureRequest,
  MapFeatureResponse,
  GeoserverFieldsResponse,
  MapLayerResponse,
  DownloadLayersResponse,
} from "./GeoserverDefinitions";
import { Health } from "./systemDefinition";
import {
  TileManifest,
  TilePointValueResponse,
  TileProductsResponse,
} from "./GriddedTileDefinitions";
import { DownloadExecutionResponse } from "./DownloadStatusDefinitions";
import { DatasetStatus } from "./datasetEnums";
import { DatasetMetadata } from "./DatasetMetadataDefinitions";

export { DatasetFrequency, DatasetStatus } from "./datasetEnums";
export type {
  SearchControl,
  SearchParameters,
  SuggesterParameters,
} from "./searchTypes";

type OGCSearchParameters = {
  q?: string;
  filter?: string;
  properties?: string;
  sortby?: string;
};

export interface CollectionsQueryType {
  result: OGCCollections;
  query: SearchParameters;
}

interface ObjectValue {
  collectionsQueryResult: CollectionsQueryType;
  parameterVocabsResult: Array<Vocab>;
}
export const DEFAULT_SEARCH_PAGE_SIZE = 11;
export const FULL_LIST_PAGE_SIZE = 21;

const DEFAULT_SEARCH_SCORE = import.meta.env.VITE_ELASTIC_RELEVANCE_SCORE;
const TIMEOUT = 60000;
const WFS_DOWNLOAD_TIMEOUT =
  Number(import.meta.env.VITE_WFS_DOWNLOADING_TIMEOUT) || 1200000; // Default 20 minutes timeout for WFS downloads
const SIZE_ESTIMATE_TIMEOUT =
  Number(import.meta.env.VITE_WFS_ESTIMATE_TIMEOUT) || 300000; // Default 5 minutes timeout for WFS size estimation

const jsonToOGCCollections = (json: any): OGCCollections => {
  return new OGCCollections(
    json.collections.map((collection: any) =>
      Object.assign(new OGCCollection(), collection)
    ),
    json.links,
    json.total,
    json.search_after
  );
};

const initialState: ObjectValue = {
  collectionsQueryResult: {
    result: new OGCCollections(),
    query: {},
  },
  parameterVocabsResult: new Array<Vocab>(),
};

// ---------------------------------------------------------------------
// 1. Create a **dedicated** axios instance for the OGC endpoint
//     (you can reuse the default `axios` if you want global retries)
const ogcAxiosWithRetry = axios.create({
  baseURL: "/api/v1",
  timeout: 15_000,
});

// 2. Attach retry logic
axiosRetry(ogcAxiosWithRetry, {
  retries: 10,
  retryDelay: (retryCount) => {
    // exponential back-off: start with 1000ms
    return 1000 * Math.pow(2, retryCount - 1);
  },

  // -----------------------------------------------------------------
  // 3. **Which errors should trigger a retry?**
  // -----------------------------------------------------------------
  retryCondition: (error) => {
    // 1. Network / DNS / timeout errors
    if (isNetworkError(error)) return true;

    // 2. 5xx server errors + a few 4xx that are usually transient
    if (error.response) {
      const code = error.response.status;
      return code >= 500 || [408, 429].includes(code);
    }

    // 3. Timeout (axios sets `code: 'ECONNABORTED'`)
    if (error.code === "ECONNABORTED") return true;

    // 4. Any other retryable error flagged by axios-retry
    return isRetryableError(error);
  },
});

// Centralized HTTP error tracking — fires once per final failure
// (after retries), so every request through this instance is covered.
ogcAxiosWithRetry.interceptors.response.use(
  (response) => response,
  (error) => {
    trackHttpRequestError(error);
    return Promise.reject(error);
  }
);

/**
 * Optional per-request override of the ogcAxiosWithRetry retry count. Mix it
 * into a thunk argument, then use withRetryOptions() to split it from the
 * request so it is not sent to the backend as a query parameter.
 */
type RetryOptions = {
  maxRetries?: number;
  /** Delay in ms before the given retry attempt (1-based). */
  retryDelay?: (retryCount: number) => number;
  /**
   * Statuses to treat as a normal answer instead of an error, so they are
   * not logged as HTTP errors. Defaults to axios (2xx only).
   */
  validateStatus?: (status: number) => boolean;
};

type WithApiOptions<T> = T & RetryOptions;

/** 2xx plus 401 and 404, for endpoints where those are normal answers. */
const isOkOrUnauthorizedOrNotFound = (status: number) =>
  (status >= 200 && status < 300) || status === 401 || status === 404;

const withRetryOptions = <T extends object>({
  maxRetries,
  retryDelay,
  validateStatus,
  ...request
}: WithApiOptions<T>) => ({
  request: request as Omit<
    WithApiOptions<T>,
    "maxRetries" | "retryDelay" | "validateStatus"
  >,
  // Empty when nothing is set, so the ogcAxiosWithRetry defaults apply
  retryConfig: {
    ...(maxRetries !== undefined || retryDelay !== undefined
      ? {
          "axios-retry": {
            ...(maxRetries !== undefined && { retries: maxRetries }),
            ...(retryDelay !== undefined && { retryDelay }),
          },
        }
      : {}),
    ...(validateStatus !== undefined && { validateStatus }),
  },
});

/**
 Define search functions
 */
const searchResult = async (
  param: SearchParameters & { signal?: AbortSignal },
  thunkApi: any
) => {
  const p: OGCSearchParameters = {
    properties:
      param.properties !== undefined
        ? param.properties
        : // Including the keyword "bbox" to ensure spatial extents is returned
          "id,title,description,status,scope,ai_update_frequency,links,assets_summary,bbox",
  };

  if (param.text !== undefined && param.text.length !== 0) {
    p.q = param.text;
  }
  // DO NOT EXPOSE score externally, you should not allow share
  // url with score, alter UI behavior which is hard to control
  if (param.filter !== undefined && param.filter.length !== 0) {
    p.filter = param.filter;
  }

  if (param.sortby !== undefined && param.sortby.length !== 0) {
    p.sortby = param.sortby;
  }

  // Track search page url parameters, do not block the search
  setTimeout(() => trackSearchResultParameters(param), 500);

  return ogcAxiosWithRetry
    .get<string>("/ogc/collections", {
      params: p,
      timeout: TIMEOUT,
      signal: param.signal || thunkApi.signal,
    })
    .then((response) => response.data)
    .catch((error: Error | AxiosError | ErrorResponse) => {
      if (axios.isAxiosError(error) && error.response) {
        return thunkApi.rejectWithValue(
          createErrorResponse(
            error?.response?.status,
            error?.response?.data.details
              ? error?.response?.data.details
              : error?.response?.statusText,
            error?.response?.data.message,
            error?.response?.data.timestamp,
            error?.response?.data.parameters
          )
        );
      } else {
        return thunkApi.rejectWithValue(error);
      }
    });
};
// TODO: Why no param needed?
const searchParameterVocabs = async (
  _param: Map<string, string> | null,
  thunkApi: any
) =>
  ogcAxiosWithRetry
    .get<Array<Vocab>>("/ogc/ext/parameter/vocabs", {
      timeout: TIMEOUT,
    })
    .then((response) => response.data)
    .catch((error: Error | AxiosError | ErrorResponse) => {
      if (axios.isAxiosError(error) && error.response) {
        return thunkApi.rejectWithValue(
          createErrorResponse(
            error?.response?.status,
            error?.response?.data.details
              ? error?.response?.data.details
              : error?.response?.statusText,
            error?.response?.data.message,
            error?.response?.data.timestamp,
            error?.response?.data.parameters
          )
        );
      } else {
        return thunkApi.rejectWithValue(error);
      }
    });

const fetchSuggesterOptions = createAsyncThunk<
  any,
  SuggesterParameters,
  { rejectValue: ErrorResponse }
>(
  "search/fetchSuggesterOptions",
  async (params: SuggesterParameters, thunkApi: any) =>
    ogcAxiosWithRetry
      .get<any>("/ogc/ext/autocomplete", {
        params: params,
        timeout: TIMEOUT,
      })
      .then((response) => response.data)
      .catch((error: Error | AxiosError | ErrorResponse) => {
        if (axios.isAxiosError(error) && error.response) {
          return thunkApi.rejectWithValue(
            createErrorResponse(
              error?.response?.status,
              error?.response?.data.details
                ? error?.response?.data.details
                : error?.response?.statusText,
              error?.response?.data.message,
              error?.response?.data.timestamp,
              error?.response?.data.parameters
            )
          );
        } else {
          return thunkApi.rejectWithValue(error);
        }
      })
);

/**
 * Trunk for async action and update searcher, limited return properties to reduce load time,
 * default it, title,description
 */
const fetchResultWithStore = createAsyncThunk<
  OGCCollections,
  SearchParameters,
  { rejectValue: ErrorResponse }
>("search/fetchResultWithStore", searchResult);
/**
 * Trunk for async action and update searcher, limited return properties to reduce load time,
 * default it, title,description. This one do not attach extraReducer and must return string due to redux expect
 * payload to be string. The caller need to call the jsonToCollections to convert it to OGCCollections class instance
 */
const fetchResultNoStore = createAsyncThunk<
  string,
  SearchParameters,
  { rejectValue: ErrorResponse }
>("search/fetchResultNoStore", searchResult);

const fetchResultAppendStore = createAsyncThunk<
  OGCCollections,
  SearchParameters,
  { rejectValue: ErrorResponse }
>("search/fetchResultAppendStore", searchResult);

const fetchResultByUuidNoStore = createAsyncThunk<
  OGCCollection,
  string,
  { rejectValue: ErrorResponse }
>("search/fetchResultByUuidNoStore", async (id: string, thunkApi: any) =>
  ogcAxiosWithRetry
    .get<OGCCollection>(`/ogc/collections/${id}`)
    .then((response) => Object.assign(new OGCCollection(), response.data))
    .catch(errorHandling(thunkApi))
);

const fetchCollectionStatusesNoStore = createAsyncThunk<
  Record<string, DatasetStatus>,
  string[],
  { rejectValue: ErrorResponse }
>("search/fetchCollectionStatusesNoStore", (uuids: string[], thunkApi: any) =>
  ogcAxiosWithRetry
    .get<string>("/ogc/collections", {
      params: {
        filter: appendFilter(
          createFilterString(uuids),
          `page_size=${uuids.length}`
        ),
        properties: "id,status",
      },
      signal: thunkApi.signal,
      "axios-retry": { retries: 2, retryDelay: (n: number) => 500 * n },
    })
    .then((response) => {
      const statuses: Record<string, DatasetStatus> = {};
      jsonToOGCCollections(response.data).collections.forEach((c) => {
        const status = toDatasetStatus(c.getStatus());
        if (status) statuses[c.id] = status;
      });
      return statuses;
    })
    .catch(errorHandling(thunkApi))
);

const toIsoDateOrUnspecified = (value: string, endOfDay = false): string =>
  value === "non-specified"
    ? value
    : formatUtcDateTime(
        endOfDay
          ? toUtcEndOfDay(toAppDayjs(value))
          : toUtcStartOfDay(toAppDayjs(value))
      );

const fetchDatasetMetadataByUuid = createAsyncThunk<
  DatasetMetadata,
  WithApiOptions<{ uuid: string }>,
  { rejectValue: ErrorResponse }
>(
  "search/fetchDatasetMetadataByUuid",
  async (arg: WithApiOptions<{ uuid: string }>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<DatasetMetadata>(
        `/ogc/collections/${request.uuid}/items/dataset_metadata`,
        retryConfig
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

const processDatasetDownload = createAsyncThunk<
  DownloadExecutionResponse,
  DatasetDownloadRequest,
  { rejectValue: ErrorResponse }
>(
  "download/downloadDataset",
  async (request: DatasetDownloadRequest, thunkAPI: any) => {
    return ogcAxiosWithRetry
      .post<DownloadExecutionResponse>(
        "/ogc/processes/download/execution",
        request,
        {
          // 429 here means this recipient is already at the per-user
          // concurrency limit - a stable rejection, not transient server
          // load. The shared instance's default retryCondition treats 429
          // as retryable (10x exponential back-off, up to ~17 minutes),
          // which would leave the user staring at a spinner instead of the
          // "you're at your limit" message.
          "axios-retry": {
            retryCondition: (error) =>
              error.response?.status !== 429 &&
              (isNetworkError(error) ||
                isRetryableError(error) ||
                error.code === "ECONNABORTED"),
          },
        }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkAPI));
  }
);

const processWFSDownload = createAsyncThunk<
  any,
  WFSDownloadRequest,
  { rejectValue: ErrorResponse }
>(
  "download/downloadWFS",
  async (request: WFSDownloadRequest, thunkAPI: any) => {
    try {
      // Extract download conditions
      const dateRange = getDateConditionFrom(request.downloadConditions);
      const multiPolygon = getMultiPolygonFrom(request.downloadConditions);
      const format = getFormatFrom(request.downloadConditions);

      const requestBody = {
        inputs: {
          uuid: request.uuid,
          start_date: toIsoDateOrUnspecified(dateRange.start),
          end_date: toIsoDateOrUnspecified(dateRange.end, true),
          multi_polygon: multiPolygon,
          layer_name: request.layerName,
          output_format: format,
        },
        outputs: {},
        subscriber: {
          successUri: "",
          inProgressUri: "",
          failedUri: "",
        },
      };

      return ogcAxiosWithRetry.post(
        "/ogc/processes/downloadWfs/execution",
        requestBody,
        {
          adapter: "fetch", // Use fetch adapter for streaming
          responseType: "stream",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "Cache-Control": "no-cache",
          },
          timeout: WFS_DOWNLOAD_TIMEOUT,
          signal: thunkAPI.signal,
        }
      );
    } catch (error) {
      errorHandling(thunkAPI);
    }
  }
);

const processWFSEstimateSize = createAsyncThunk<
  any,
  WFSDownloadRequest,
  { rejectValue: ErrorResponse }
>(
  "download/estimateWFSSize",
  async (request: WFSDownloadRequest, thunkAPI: any) => {
    try {
      const dateRange = getDateConditionFrom(request.downloadConditions);
      const multiPolygon = getMultiPolygonFrom(request.downloadConditions);
      const format = getFormatFrom(request.downloadConditions);

      const requestBody = {
        inputs: {
          uuid: request.uuid,
          layer_name: request.layerName,
          start_date: toIsoDateOrUnspecified(dateRange.start),
          end_date: toIsoDateOrUnspecified(dateRange.end, true),
          output_format: format,
          multi_polygon: multiPolygon,
        },
      };

      return ogcAxiosWithRetry.post(
        "/ogc/processes/estimateWfsDownload/execution",
        requestBody,
        {
          adapter: "fetch",
          responseType: "stream",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "Cache-Control": "no-cache",
          },
          timeout: SIZE_ESTIMATE_TIMEOUT,
          signal: thunkAPI.signal,
        }
      );
    } catch (error) {
      errorHandling(thunkAPI);
    }
  }
);

// Estimate the size of a Cloud Optimised (zarr/parquet) download.
// Mirrors the WFS estimate SSE flow, but hits the CO estimate endpoint and
// identifies the dataset by `key` (from the KEY condition) instead of a layer.
const processCoEstimateSize = createAsyncThunk<
  any,
  CoEstimateRequest,
  { rejectValue: ErrorResponse }
>(
  "download/estimateCoSize",
  async (request: CoEstimateRequest, thunkAPI: any) => {
    try {
      const dateRange = getDateConditionFrom(request.downloadConditions);
      const multiPolygon = getMultiPolygonFrom(request.downloadConditions);
      const format = getFormatFrom(request.downloadConditions);
      const key = getKeyFrom(request.downloadConditions);
      // Temporary: the estimate endpoint returns no size for Excel, so show
      // the CSV estimate. The download itself still requests Excel.
      const estimateFormat =
        format === DownloadFileType.EXCEL ? DownloadFileType.CSV : format;

      const requestBody = {
        inputs: {
          uuid: request.uuid,
          key,
          start_date: toIsoDateOrUnspecified(dateRange.start),
          end_date: toIsoDateOrUnspecified(dateRange.end, true),
          output_format: estimateFormat,
          multi_polygon: multiPolygon,
        },
      };

      return ogcAxiosWithRetry.post(
        "/ogc/processes/estimateCOdownload/execution",
        requestBody,
        {
          adapter: "fetch",
          responseType: "stream",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "Cache-Control": "no-cache",
          },
          timeout: SIZE_ESTIMATE_TIMEOUT,
          signal: thunkAPI.signal,
        }
      );
    } catch (error) {
      errorHandling(thunkAPI);
    }
  }
);

const fetchParameterVocabsWithStore = createAsyncThunk<
  Array<Vocab>,
  Map<string, string> | null,
  { rejectValue: ErrorResponse }
>("search/fetchParameterVocabsWithStore", searchParameterVocabs);

const fetchGeoServerMapFeature = createAsyncThunk<
  MapFeatureResponse,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>(
  "geoserver/fetchGeoServerMapFeature",
  (arg: WithApiOptions<MapFeatureRequest>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<MapFeatureResponse>(
        `/ogc/collections/${request.uuid}/items/wms_map_feature`,
        {
          params: request,
          timeout: TIMEOUT,
          signal: thunkApi.signal,
          ...retryConfig,
        }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

const fetchGeoServerMapFields = createAsyncThunk<
  Array<GeoserverFieldsResponse>,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>(
  "geoserver/fetchGeoServerMapFields",
  (arg: WithApiOptions<MapFeatureRequest>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<MapFeatureResponse>(
        `/ogc/collections/${request.uuid}/items/wms_fields`,
        {
          params: request,
          timeout: TIMEOUT,
          signal: thunkApi.signal,
          ...retryConfig,
        }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

const fetchGeoServerFieldValues = createAsyncThunk<
  Record<string, Array<object>>,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>(
  "geoserver/fetchGeoServerFieldValues",
  (arg: WithApiOptions<MapFeatureRequest>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<MapFeatureResponse>(
        `/ogc/collections/${request.uuid}/items/wfs_field_value`,
        {
          params: request,
          timeout: TIMEOUT,
          signal: thunkApi.signal,
          ...retryConfig,
        }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

// TODO: refactor types and names that also used in fetchGeoServerMapFields
const fetchGeoServerMapLayers = createAsyncThunk<
  Array<MapLayerResponse>,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>(
  "geoserver/fetchGeoServerMapLayers",
  (arg: WithApiOptions<MapFeatureRequest>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<MapLayerResponse>(
        `/ogc/collections/${request.uuid}/items/wms_layers`,
        {
          params: request,
          timeout: TIMEOUT,
          signal: thunkApi.signal,
          ...retryConfig,
        }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

/**
 * WFS layers a collection can download, none if it cannot. A WFS link alone
 * does not mean it can be downloaded.
 *
 * Rejects when the check fails (5xx, network error or timeout, after any
 * retries) or is aborted.
 *
 * Background availability checks skip retries. The detail page uses the
 * shared retry policy.
 */
const fetchGeoServerDownloadLayers = createAsyncThunk<
  Array<DownloadLayersResponse>,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>("geoserver/fetchGeoServerDownloadLayers", (arg, thunkApi) => {
  const { request, retryConfig } = withRetryOptions(arg);
  return ogcAxiosWithRetry
    .get<DownloadLayersResponse[]>(
      `/ogc/collections/${request.uuid}/items/wfs_layers`,
      {
        params: request,
        timeout: TIMEOUT,
        signal: thunkApi.signal,
        ...retryConfig,
      }
    )
    .then((response) =>
      response.status === 200 && Array.isArray(response.data)
        ? response.data
        : []
    )
    .catch(errorHandling(thunkApi));
});

const fetchGriddedTileProducts = createAsyncThunk<
  TileProductsResponse,
  WithApiOptions<MapFeatureRequest>,
  { rejectValue: ErrorResponse }
>(
  "griddedTiles/fetchGriddedTileProducts",
  (arg: WithApiOptions<MapFeatureRequest>, thunkApi: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .get<TileProductsResponse>(
        `/ogc/ext/tiles/collections/${request.uuid}/products`,
        { signal: thunkApi.signal, ...retryConfig }
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkApi));
  }
);

const fetchGriddedTilePointValue = createAsyncThunk<
  TilePointValueResponse,
  { url: string },
  { rejectValue: ErrorResponse }
>(
  "griddedTiles/fetchGriddedTilePointValue",
  (request: { url: string }, thunkApi: any) =>
    ogcAxiosWithRetry
      .get<TilePointValueResponse>(request.url, {
        baseURL: "",
        signal: thunkApi.signal,
        // Interactive click: fail fast rather than back off 10x.
        "axios-retry": { retries: 1 },
      })
      .then((response) => response.data)
      .catch(errorHandling(thunkApi))
);

const fetchGriddedTileManifest = createAsyncThunk<
  TileManifest,
  { url: string },
  { rejectValue: ErrorResponse }
>(
  "griddedTiles/fetchGriddedTileManifest",
  (request: { url: string }, thunkApi: any) =>
    ogcAxiosWithRetry
      .get<TileManifest>(request.url, {
        // The url is the backend's own visual_manifest_url_template, already
        // rooted at /api/v1 — don't prefix the instance baseURL again.
        baseURL: "",
        signal: thunkApi.signal,
        // Only feeds legend tick labels; don't hammer DAS during warmup.
        "axios-retry": { retries: 1, retryDelay: () => 1000 },
      })
      .then((response) => response.data)
      .catch(errorHandling(thunkApi))
);

const fetchSystemHealthNoStore = createAsyncThunk<
  Health,
  void,
  { rejectValue: ErrorResponse }
>("system/fetchSystemHealthNoStore", async (_, thunkApi) =>
  ogcAxiosWithRetry
    .get<Health>("/ogc/manage/health", { signal: thunkApi.signal })
    .then((response) => response.data)
    .catch(errorHandling(thunkApi))
);
/**
 * Appends a filter condition using AND operation.
 */
const appendFilter = (
  f: string | undefined,
  a: string | undefined
): string | undefined => (f === undefined ? a : f + " AND " + a);

const createSuggesterParamFrom = (
  paramState: ParameterState
): SuggesterParameters => {
  const suggesterParam: SuggesterParameters = {};
  suggesterParam.input = paramState.searchText ? paramState.searchText : "";
  if (paramState.parameterVocabs) {
    const filterGenerator = cqlDefaultFilters.get(
      "PARAMETER_VOCABS_IN"
    ) as ParameterVocabsIn;
    suggesterParam.filter = filterGenerator(paramState.parameterVocabs);
  }
  return suggesterParam;
};
// The longer the text user query, there higher the score it require, this makes sense
// because user make specific query and result should be specific too.
// const calculateScore = (
//   base: number | undefined,
//   text: string | undefined
// ): number => {
//   const pump = text ? (text.length / 2 > 50 ? 50 : text.length / 2) : 0;
//   return base ? Number(base) + Number(pump) : Number(pump);
// };

// Given a ParameterState object, we convert it to the correct Restful parameters
// always call this function and do not handcraft it elsewhere, some control isn't
// part the ParameterState and therefore express as optional argument here
const createSearchParamFrom = (
  i: ParameterState,
  control?: SearchControl
): SearchParameters => {
  const p: SearchParameters = {};
  p.sortby = i.sortby;
  p.text = i.searchText;

  const c = mergeWithDefaults<SearchControl>(
    {
      score: DEFAULT_SEARCH_SCORE,
    },
    control
  );

  // The score control how relevant the records
  // ! DO NO USE SCORE !, it will cause no result in some case because
  // some text search only hit the filter which cause score become null
  // if you set score you got nothing.
  // p.filter = `score>=${calculateScore(c.score, p.text)}`;

  // One value per tab so Elasticsearch keeps this session on the same shards.
  // Escape ' as '' so a quote cannot close the CQL string literal.
  p.filter = appendFilter(
    p.filter,
    `preference='${getSearchSessionId().replace(/'/g, "''")}'`
  );

  // Control how many record return in 1 page.
  if (c.pagesize) {
    p.filter = appendFilter(p.filter, `page_size=${c.pagesize}`);
  }

  if (c.searchafter) {
    // Escape ' as '' so a quote in the cursor does not close the CQL string literal
    p.filter = appendFilter(
      p.filter,
      `search_after='${c.searchafter.join("||").replace(/'/g, "''")}'`
    );
  }

  if (i.datasetGroup) {
    const f = cqlDefaultFilters.get("DATASET_GROUP") as DatasetGroup;
    p.filter = appendFilter(p.filter, f(i.datasetGroup));
  }

  if (i.hasCOData) {
    // Filter records that have cloud optimized data OR have a downloadable link
    const coDataFilter = (cqlDefaultFilters.get("IS_NOT_NULL") as IsNotNull)(
      "assets_summary"
    );
    const downloadLinkFilter = "links_airole_contains='download'";
    p.filter = appendFilter(
      p.filter,
      `(${coDataFilter} OR ${downloadLinkFilter})`
    );
  }

  if (i.excludeDocument) {
    const f = cqlDefaultFilters.get(
      "EXCLUDE_DATASET_SCOPE"
    ) as ExcludeDatasetScope;
    p.filter = appendFilter(p.filter, f("document"));
  }

  if (i.updateFreq) {
    const f = cqlDefaultFilters.get("UPDATE_FREQUENCY") as UpdateFrequency;
    p.filter = appendFilter(p.filter, f(i.updateFreq));
  }

  if (i.datasetStatus) {
    const f = cqlDefaultFilters.get("STATUS") as Status;
    p.filter = appendFilter(p.filter, f(i.datasetStatus));
  }

  const rangeStart = i.dateTimeFilterRange?.start;
  const rangeEnd = i.dateTimeFilterRange?.end;
  const hasStart = rangeStart !== undefined;
  const hasEnd = rangeEnd !== undefined;
  if (hasStart && hasEnd) {
    const f = cqlDefaultFilters.get("BETWEEN_TIME_RANGE") as TemporalDuring;
    p.filter = appendFilter(p.filter, f(rangeStart, rangeEnd));
  } else if (hasEnd) {
    const f = cqlDefaultFilters.get("BEFORE_TIME") as TemporalAfterOrBefore;
    p.filter = appendFilter(p.filter, f(rangeEnd));
  } else if (hasStart) {
    const f = cqlDefaultFilters.get("AFTER_TIME") as TemporalAfterOrBefore;
    p.filter = appendFilter(p.filter, f(rangeStart));
  }

  if (i.bbox) {
    const f = cqlDefaultFilters.get(
      i.includeNoGeometry ? "BBOX_POLYGON_OR_EMPTY_EXTENTS" : "BBOX_POLYGON"
    ) as PolygonOperation;
    p.filter = appendFilter(p.filter, f(i.bbox));
  }

  let spatialFilter: string | undefined;

  if (i.staticAreas && i.staticAreas.length > 0) {
    const f = cqlDefaultFilters.get("STATIC_AREAS") as StaticAreasFilter;
    spatialFilter = f(i.staticAreas);
  }

  if (i.polygon) {
    const f = cqlDefaultFilters.get("INTERSECT_POLYGON") as PolygonOperation;
    const polygonFilter = f(i.polygon);
    spatialFilter = spatialFilter
      ? `(${spatialFilter} OR ${polygonFilter})`
      : polygonFilter;
  }

  if (spatialFilter) {
    p.filter = appendFilter(p.filter, spatialFilter);
  }

  if (i.parameterVocabs && i.parameterVocabs.length > 0) {
    const f = cqlDefaultFilters.get("PARAMETER_VOCABS_IN") as ParameterVocabsIn;
    const parameterVocabFilter = f(i.parameterVocabs);
    if (parameterVocabFilter) {
      p.filter = appendFilter(p.filter, parameterVocabFilter);
    }
  }

  if (i.platform && i.platform.length > 0) {
    const f = cqlDefaultFilters.get(
      "UPDATE_PLATFORM_FILTER_VARIABLES"
    ) as PlatformFilter;
    p.filter = appendFilter(p.filter, f(i.platform));
  }

  return p;
};

const searcher = createSlice({
  name: "search",
  initialState: initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchResultWithStore.fulfilled, (state, action) => {
        state.collectionsQueryResult.result = jsonToOGCCollections(
          // payload must be serializable aka no class method, so we need to defer class creation until here
          action.payload
        );
        state.collectionsQueryResult.query = action.meta.arg;
      })
      .addCase(fetchResultAppendStore.fulfilled, (state, action) => {
        // payload must be serializable aka no class method, so we need to defer class creation until here
        const new_collections = jsonToOGCCollections(action.payload);
        // Create a new instance so in case people need to use useState it signal an update
        const collections = state.collectionsQueryResult.result.clone();
        collections.merge(new_collections);

        state.collectionsQueryResult.result = collections;
        state.collectionsQueryResult.query = action.meta.arg;
      })
      .addCase(fetchParameterVocabsWithStore.fulfilled, (state, action) => {
        state.parameterVocabsResult = action.payload;
      });
  },
});

export {
  createSuggesterParamFrom,
  createSearchParamFrom,
  fetchSuggesterOptions,
  fetchResultWithStore,
  fetchResultNoStore,
  fetchResultAppendStore,
  fetchResultByUuidNoStore,
  fetchCollectionStatusesNoStore,
  fetchDatasetMetadataByUuid,
  fetchParameterVocabsWithStore,
  fetchGeoServerMapFeature,
  fetchGeoServerMapFields,
  fetchGeoServerMapLayers,
  fetchGeoServerDownloadLayers,
  isOkOrUnauthorizedOrNotFound,
  fetchGeoServerFieldValues,
  fetchSystemHealthNoStore,
  fetchGriddedTileProducts,
  fetchGriddedTilePointValue,
  fetchGriddedTileManifest,
  processDatasetDownload,
  processWFSDownload,
  processWFSEstimateSize,
  processCoEstimateSize,
  jsonToOGCCollections,
  ogcAxiosWithRetry,
  withRetryOptions,
};
export type { RetryOptions, WithApiOptions };

export default searcher.reducer;
