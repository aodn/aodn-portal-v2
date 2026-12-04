import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchGriddedTileProducts, ogcAxiosWithRetry } from "../searchReducer";
import {
  processWFSDownload,
  processWFSEstimateSize,
  processCoEstimateSize,
  processDatasetDownload,
} from "@/services/api/downloadApi";
import {
  WFSDownloadRequest,
  DatasetDownloadRequest,
  CoEstimateRequest,
  DateRangeCondition,
  FormatCondition,
} from "@/pages/detail-page/context/DownloadDefinitions";
import { DownloadFileType } from "@/pages/detail-page/features/download/constants";
import { configureStore } from "@reduxjs/toolkit";

describe("searchReducer async thunks", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("processDatasetDownload preserves the request and returns jobID", async () => {
    const request: DatasetDownloadRequest = {
      inputs: {
        uuid: "collection-id",
        key: "dataset.zarr",
        recipient: "user@example.com",
        start_date: "2026-01-01",
        end_date: "2026-01-31",
        multi_polygon: "non-specified",
        output_format: "netcdf",
        collection_title: "Collection title",
        full_metadata_link: "https://example.com/details/collection-id",
        estimated_size_bytes: 987654,
      },
      outputs: {},
      subscriber: {
        successUri: "place_holder",
        inProgressUri: "place_holder",
        failedUri: "place_holder",
      },
    };
    const response = {
      message: { message: "Job submitted" },
      status: { message: "200" },
      jobID: "123e4567-e89b-12d3-a456-426614174000",
    };
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "post")
      .mockResolvedValue({ data: response } as any);
    const store = configureStore({ reducer: (state = {}) => state });

    const retryCondition = vi.fn();
    const result = await store.dispatch(
      processDatasetDownload({ ...request, retryCondition }) as any
    );

    // Retry options are split from the body and passed as axios config
    expect(spy).toHaveBeenCalledWith(
      "/ogc/processes/download/execution",
      request,
      { "axios-retry": { retryCondition } }
    );
    expect(result.payload).toEqual(response);
  });

  it("processDatasetDownload passes the caller's retryCondition to axios-retry", async () => {
    const request: DatasetDownloadRequest = {
      inputs: {
        uuid: "collection-id",
        key: "dataset.zarr",
        recipient: "user@example.com",
        start_date: "2026-01-01",
        end_date: "2026-01-31",
        multi_polygon: "non-specified",
        output_format: "netcdf",
        collection_title: "Collection title",
        full_metadata_link: "https://example.com/details/collection-id",
        estimated_size_bytes: 987654,
      },
      outputs: {},
      subscriber: {
        successUri: "place_holder",
        inProgressUri: "place_holder",
        failedUri: "place_holder",
      },
    };
    const spy = vi.spyOn(ogcAxiosWithRetry, "post").mockResolvedValue({
      data: {},
    } as any);
    const store = configureStore({ reducer: (state = {}) => state });
    const retryCondition = vi.fn();

    await store.dispatch(
      processDatasetDownload({ ...request, retryCondition }) as any
    );

    expect((spy.mock.calls[0][2] as any)["axios-retry"].retryCondition).toBe(
      retryCondition
    );
  });

  it("processWFSDownload sends correct request body", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "post")
      .mockResolvedValue({ data: {} } as any);

    const mockRequest: WFSDownloadRequest = {
      uuid: "test-uuid",
      layerName: "test-layer",
      downloadConditions: [
        new DateRangeCondition("d1", "2020-01-01", "2020-01-02"),
        new FormatCondition("f1", "CSV"),
      ],
    };

    const store = configureStore({
      reducer: (state = {}) => state,
    });

    await store.dispatch(processWFSDownload(mockRequest) as any);

    expect(spy).toHaveBeenCalledWith(
      "/ogc/processes/downloadWfs/execution",
      expect.objectContaining({
        inputs: {
          uuid: "test-uuid",
          start_date: "2020-01-01T00:00:00Z",
          end_date: "2020-01-02T23:59:59Z",
          multi_polygon: "non-specified",
          layer_name: "test-layer",
          output_format: "CSV",
        },
        outputs: {},
        subscriber: {
          successUri: "",
          inProgressUri: "",
          failedUri: "",
        },
      }),
      expect.objectContaining({
        adapter: "fetch",
        responseType: "stream",
      })
    );
  });

  it("processWFSEstimateSize sends correct request body", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "post")
      .mockResolvedValue({ data: {} } as any);

    const mockRequest: WFSDownloadRequest = {
      uuid: "test-uuid",
      layerName: "test-layer",
      downloadConditions: [
        new DateRangeCondition("d1", "2020-01-01", "2020-01-02"),
        new FormatCondition("f1", "CSV"),
      ],
    };

    const store = configureStore({
      reducer: (state = {}) => state,
    });

    await store.dispatch(processWFSEstimateSize(mockRequest) as any);

    expect(spy).toHaveBeenCalledWith(
      "/ogc/processes/estimateWfsDownload/execution",
      expect.objectContaining({
        inputs: {
          uuid: "test-uuid",
          layer_name: "test-layer",
          start_date: "2020-01-01T00:00:00Z",
          end_date: "2020-01-02T23:59:59Z",
          output_format: "CSV",
          multi_polygon: "non-specified",
        },
      }),
      expect.objectContaining({
        adapter: "fetch",
        responseType: "stream",
      })
    );
  });

  it("processCoEstimateSize uses the CSV size when the format is Excel", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "post")
      .mockResolvedValue({ data: {} } as any);

    const mockRequest: CoEstimateRequest = {
      uuid: "test-uuid",
      downloadConditions: [new FormatCondition("f1", DownloadFileType.EXCEL)],
    };

    const store = configureStore({
      reducer: (state = {}) => state,
    });

    await store.dispatch(processCoEstimateSize(mockRequest) as any);

    expect(spy).toHaveBeenCalledWith(
      "/ogc/processes/estimateCOdownload/execution",
      expect.objectContaining({
        inputs: expect.objectContaining({
          uuid: "test-uuid",
          output_format: DownloadFileType.CSV,
        }),
      }),
      expect.objectContaining({
        adapter: "fetch",
        responseType: "stream",
      })
    );
  });

  it("fetchGriddedTileProducts requests the uuid-scoped OGC products path", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: { products: [] } } as any);

    const store = configureStore({
      reducer: (state = {}) => state,
    });

    await store.dispatch(
      fetchGriddedTileProducts({
        uuid: "test-uuid",
        retries: 2,
        retryDelay: (n) => 1000 * n,
      }) as any
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const [path, config] = spy.mock.calls[0];
    expect(path).toBe("/ogc/ext/tiles/collections/test-uuid/products");
    // No query params — the listing takes none.
    expect(config).not.toHaveProperty("params");
    expect(config?.signal).toBeDefined();
    // The caller's retries/retryDelay are forwarded to axios-retry, not
    // sent as query params.
    expect((config as any)["axios-retry"]).toEqual(
      expect.objectContaining({ retries: 2, retryDelay: expect.any(Function) })
    );
  });
});
