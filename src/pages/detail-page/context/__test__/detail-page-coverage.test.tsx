import { FC, useEffect } from "react";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { useParams } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "@/__mocks__/server";
import store from "@/app/store/store";
import { ogcAxiosWithRetry } from "@/app/store/searchReducer";
import {
  DatasetMetadata,
  DatasetMetadataItem,
} from "@/app/store/DatasetMetadataDefinitions";
import { DownloadServiceType } from "@/app/store/datasetEnums";
import { dateDefault } from "@/components/common/constants";
import {
  DetailPageProvider,
  toOriginalNetcdfsCoverage,
} from "@/pages/detail-page/context/detail-page-provider";
import { useDetailPageContext } from "@/pages/detail-page/context/detail-page-context";

vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useParams: vi.fn(),
}));

const UUID = "netcdfs-uuid";
const COLLECTION_ENDPOINT = "/api/v1/ogc/collections/:uuid";
const METADATA_ENDPOINT =
  "/api/v1/ogc/collections/:uuid/items/dataset_metadata";

// The original NetCDFs key, as DAS sends it
const netcdfsKey = (
  overrides: Partial<DatasetMetadataItem> = {}
): DatasetMetadata => ({
  original_netcdfs: {
    uuid: UUID,
    dname: "original_netcdfs",
    type: "data_index",
    time: { min_date: 20150707, max_date: 20251130 },
    lat: { min: -45.2, max: -9.8 },
    lng: { min: 110.1, max: 156.0 },
    depth: null,
    ...overrides,
  },
});

describe("toOriginalNetcdfsCoverage", () => {
  it("reads the time and the box of the files", () => {
    const coverage = toOriginalNetcdfsCoverage(netcdfsKey());
    expect(coverage?.hasTime).toBe(true);
    expect(coverage?.hasSpatial).toBe(true);
    expect(coverage?.timeRange?.min.format(dateDefault.DATE_FORMAT)).toBe(
      "2015-07-07"
    );
    expect(coverage?.timeRange?.max.format(dateDefault.DATE_FORMAT)).toBe(
      "2025-11-30"
    );
  });

  it("reads null as no file has it", () => {
    const coverage = toOriginalNetcdfsCoverage(
      netcdfsKey({ time: null, lat: null, lng: null })
    );
    expect(coverage).toEqual({
      hasTime: false,
      timeRange: undefined,
      hasSpatial: false,
    });
  });

  it("returns null when the backend sends no time", () => {
    expect(
      toOriginalNetcdfsCoverage(netcdfsKey({ time: undefined }))
    ).toBeNull();
  });

  it("returns null without the original NetCDFs key", () => {
    expect(toOriginalNetcdfsCoverage({})).toBeNull();
    expect(toOriginalNetcdfsCoverage(undefined)).toBeNull();
  });

  it("keeps the time filter when the days are wrong", () => {
    const coverage = toOriginalNetcdfsCoverage(
      netcdfsKey({ time: { min_date: 20251130, max_date: 20150707 } })
    );
    expect(coverage?.hasTime).toBe(true);
    expect(coverage?.timeRange).toBeUndefined();
  });
});

describe("DetailPageProvider original NetCDFs coverage", () => {
  const originalRetry = ogcAxiosWithRetry.defaults["axios-retry"];

  // Sets the download type, then shows what the provider knows
  const Consumer: FC<{ downloadService: DownloadServiceType }> = ({
    downloadService,
  }) => {
    const { collection, setDownloadService, originalNetcdfsCoverage } =
      useDetailPageContext();
    useEffect(() => {
      setDownloadService(downloadService);
    }, [downloadService, setDownloadService]);
    return (
      <div>
        <div data-testid="title">{collection?.title}</div>
        <div data-testid="coverage">
          {originalNetcdfsCoverage
            ? `time:${originalNetcdfsCoverage.hasTime},` +
              `spatial:${originalNetcdfsCoverage.hasSpatial}`
            : "unknown"}
        </div>
      </div>
    );
  };

  const renderPage = (downloadService: DownloadServiceType) =>
    render(
      <Provider store={store}>
        <DetailPageProvider>
          <Consumer downloadService={downloadService} />
        </DetailPageProvider>
      </Provider>
    );

  beforeAll(() => {
    server.listen({ onUnhandledRequest: "error" });
    // Fail at once, without the retry delay
    ogcAxiosWithRetry.defaults["axios-retry"] = { retries: 0 };
  });

  beforeEach(() => {
    vi.mocked(useParams).mockReturnValue({ uuid: UUID });
    server.use(
      http.get(COLLECTION_ENDPOINT, () =>
        HttpResponse.json({ id: UUID, title: "Dataset" })
      )
    );
  });

  afterEach(() => {
    cleanup();
    server.resetHandlers();
    vi.restoreAllMocks();
  });

  afterAll(() => {
    server.close();
    ogcAxiosWithRetry.defaults["axios-retry"] = originalRetry;
  });

  it("gets the coverage for an original NetCDFs download", async () => {
    // Like SST Himawari: files have time but no box
    server.use(
      http.get(METADATA_ENDPOINT, () =>
        HttpResponse.json(netcdfsKey({ lat: null, lng: null }))
      )
    );
    renderPage(DownloadServiceType.OriginalNetcdfs);
    await waitFor(() =>
      expect(screen.getByTestId("coverage")).toHaveTextContent(
        "time:true,spatial:false"
      )
    );
  });

  it("does not ask for other downloads", async () => {
    const onMetadata = vi.fn(() => HttpResponse.json(netcdfsKey()));
    server.use(http.get(METADATA_ENDPOINT, onMetadata));
    renderPage(DownloadServiceType.CloudOptimised);
    await waitFor(() =>
      expect(screen.getByTestId("title")).toHaveTextContent("Dataset")
    );
    expect(onMetadata).not.toHaveBeenCalled();
    expect(screen.getByTestId("coverage")).toHaveTextContent("unknown");
  });

  it("stays unknown when the call fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The default handler answers 404
    renderPage(DownloadServiceType.OriginalNetcdfs);
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(screen.getByTestId("coverage")).toHaveTextContent("unknown");
  });
});
