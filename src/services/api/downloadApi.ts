import { createAsyncThunk } from "@reduxjs/toolkit";
import { ErrorResponse, errorHandling } from "@/utils/ErrorBoundary";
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
import { DownloadExecutionResponse } from "@/app/store/DownloadStatusDefinitions";
import {
  ogcAxiosWithRetry,
  WithApiOptions,
  withRetryOptions,
} from "@/services/api/ogcClient";

const WFS_DOWNLOAD_TIMEOUT =
  Number(import.meta.env.VITE_WFS_DOWNLOADING_TIMEOUT) || 1200000; // Default 20 minutes timeout for WFS downloads
const SIZE_ESTIMATE_TIMEOUT =
  Number(import.meta.env.VITE_WFS_ESTIMATE_TIMEOUT) || 300000; // Default 5 minutes timeout for WFS size estimation

const toIsoDateOrUnspecified = (value: string, endOfDay = false): string =>
  value === "non-specified"
    ? value
    : formatUtcDateTime(
        endOfDay
          ? toUtcEndOfDay(toAppDayjs(value))
          : toUtcStartOfDay(toAppDayjs(value))
      );

const processDatasetDownload = createAsyncThunk<
  DownloadExecutionResponse,
  WithApiOptions<DatasetDownloadRequest>,
  { rejectValue: ErrorResponse }
>(
  "download/downloadDataset",
  async (arg: WithApiOptions<DatasetDownloadRequest>, thunkAPI: any) => {
    const { request, retryConfig } = withRetryOptions(arg);
    return ogcAxiosWithRetry
      .post<DownloadExecutionResponse>(
        "/ogc/processes/download/execution",
        request,
        retryConfig
      )
      .then((response) => response.data)
      .catch(errorHandling(thunkAPI));
  }
);

const processWFSDownload = createAsyncThunk<
  any,
  WithApiOptions<WFSDownloadRequest>,
  { rejectValue: ErrorResponse }
>(
  "download/downloadWFS",
  async (arg: WithApiOptions<WFSDownloadRequest>, thunkAPI: any) => {
    try {
      const { request, retryConfig } = withRetryOptions(arg);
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
          ...retryConfig,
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
  WithApiOptions<WFSDownloadRequest>,
  { rejectValue: ErrorResponse }
>(
  "download/estimateWFSSize",
  async (arg: WithApiOptions<WFSDownloadRequest>, thunkAPI: any) => {
    try {
      const { request, retryConfig } = withRetryOptions(arg);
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
          ...retryConfig,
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

export {
  processDatasetDownload,
  processWFSDownload,
  processWFSEstimateSize,
  processCoEstimateSize,
};
