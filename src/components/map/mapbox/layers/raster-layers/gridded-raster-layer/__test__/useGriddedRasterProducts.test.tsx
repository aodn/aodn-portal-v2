import { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "@/app/store/store";
import { ogcAxiosWithRetry } from "@/app/store/searchReducer";
import {
  DatasetType,
  OGCCollection,
} from "@/app/store/OGCCollectionDefinitions";
import { TileProductsResponse } from "@/app/store/GriddedTileDefinitions";
import useGriddedRasterProducts from "../useGriddedRasterProducts";

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>{children}</Provider>
);

const TEMPLATE =
  "/api/v1/ogc/collections/uuid-1/map/tiles/WebMercatorQuad/{z}/{tileRow}/{tileCol}" +
  "?dataset=d&variable=v&datetime={datetime}&f=png";

const payload = (id: string): TileProductsResponse => ({
  products: [
    {
      id,
      variable: "GSLA",
      tile_types: ["visual"],
      available_dates: ["2024-01-01T00:00:00Z", "2024-01-02T00:00:00Z"],
      visual_tile_url_template: TEMPLATE,
    },
  ],
});

const zarrCollection = (
  uuid: string,
  readableNames: Record<string, string> = {}
): OGCCollection =>
  ({
    id: uuid,
    getDatasetType: () => [DatasetType.ZARR],
    getCODatasetReadableName: (key: string) => readableNames[key],
  }) as unknown as OGCCollection;

const parquetCollection = (uuid: string): OGCCollection =>
  ({
    id: uuid,
    getDatasetType: () => [DatasetType.PARQUET],
  }) as unknown as OGCCollection;

describe("useGriddedRasterProducts", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests the uuid-scoped OGC products path", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: payload("a:one") } as any);

    const { result } = renderHook(
      () => useGriddedRasterProducts(zarrCollection("uuid-1")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.products).toHaveLength(1));
    expect(spy).toHaveBeenCalledWith(
      "/ogc/ext/tiles/collections/uuid-1/products",
      expect.anything()
    );
    expect(result.current.error).toBe(false);
  });

  it("treats an empty listing as success, not failure", async () => {
    vi.spyOn(ogcAxiosWithRetry, "get").mockResolvedValue({
      data: { products: [] },
    } as any);

    const { result } = renderHook(
      () => useGriddedRasterProducts(zarrCollection("uuid-empty")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.products).toEqual([]);
    expect(result.current.error).toBe(false);
  });

  it("degrades to no products with error set when discovery fails", async () => {
    vi.spyOn(ogcAxiosWithRetry, "get").mockRejectedValue(
      new Error("DAS is warming up")
    );

    const { result } = renderHook(
      () => useGriddedRasterProducts(zarrCollection("uuid-broken")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.products).toEqual([]);
    // Silent to the user, but not to the console.
    expect(console.warn).toHaveBeenCalled();
  });

  it("never lets a stale response overwrite a newer uuid's result", async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });

    vi.spyOn(ogcAxiosWithRetry, "get").mockImplementation((path: string) =>
      path.includes("uuid-old")
        ? (first as any)
        : (Promise.resolve({ data: payload("new:product") }) as any)
    );

    const { result, rerender } = renderHook(
      ({ uuid }: { uuid: string }) =>
        useGriddedRasterProducts(zarrCollection(uuid)),
      { wrapper, initialProps: { uuid: "uuid-old" } }
    );

    rerender({ uuid: "uuid-new" });
    await waitFor(() =>
      expect(result.current.products.map((p) => p.id)).toEqual(["new:product"])
    );

    // The superseded request answers late — it must not win.
    await act(async () => {
      resolveFirst({ data: payload("old:product") });
      await Promise.resolve();
    });
    expect(result.current.products.map((p) => p.id)).toEqual(["new:product"]);
  });

  it("keeps a previously successful listing when a later refetch fails", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValueOnce({ data: payload("a:one") } as any)
      .mockRejectedValueOnce(new Error("transient"));

    const { result } = renderHook(
      () => useGriddedRasterProducts(zarrCollection("uuid-refetch")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.products).toHaveLength(1));
    expect(result.current.error).toBe(false);

    // Nothing in the app currently triggers a spontaneous refetch — this
    // exercises the same code path retry() would drive, so the fix is
    // verified independently of whether a retry button is reachable.
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.error).toBe(true));
    // The layer must stay mounted with its last-known-good products, not
    // unmount itself by resetting to an empty list — otherwise the retry
    // button this error state is supposed to offer would disappear with it.
    expect(result.current.products.map((p) => p.id)).toEqual(["a:one"]);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("retry() starts a fresh attempt", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValue({ data: payload("a:one") } as any);

    const { result } = renderHook(
      () => useGriddedRasterProducts(zarrCollection("uuid-retry")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.error).toBe(true));

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.products).toHaveLength(1));
    expect(result.current.error).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("labels products with the collection's readable dataset name", async () => {
    vi.spyOn(ogcAxiosWithRetry, "get").mockResolvedValue({
      data: payload("model_sea_level_anomaly_gridded_realtime:gsla"),
    } as any);

    const { result } = renderHook(
      () =>
        useGriddedRasterProducts(
          zarrCollection("uuid-readable", {
            model_sea_level_anomaly_gridded_realtime:
              "OceanCurrent - Gridded sea level anomaly - Near real time",
          })
        ),
      { wrapper }
    );

    await waitFor(() => expect(result.current.products).toHaveLength(1));
    expect(result.current.products[0]).toMatchObject({
      id: "model_sea_level_anomaly_gridded_realtime:gsla",
      label: "OceanCurrent - Gridded sea level anomaly - Near real time — GSLA",
    });
  });

  it("relabels without fetching again for a new collection object with the same uuid", async () => {
    const spy = vi.spyOn(ogcAxiosWithRetry, "get").mockResolvedValue({
      data: payload("a_b:one"),
    } as any);

    const { result, rerender } = renderHook(
      ({ collection }: { collection: OGCCollection }) =>
        useGriddedRasterProducts(collection),
      { wrapper, initialProps: { collection: zarrCollection("uuid-same") } }
    );

    await waitFor(() => expect(result.current.products).toHaveLength(1));
    expect(result.current.products[0].label).toBe("a b — GSLA");

    rerender({
      collection: zarrCollection("uuid-same", { a_b: "Readable A B" }),
    });

    expect(result.current.products[0].label).toBe("Readable A B — GSLA");
    expect(result.current.loading).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("makes no request at all for a non-zarr collection", async () => {
    const spy = vi.spyOn(ogcAxiosWithRetry, "get");

    const { result } = renderHook(
      () => useGriddedRasterProducts(parquetCollection("uuid-parquet")),
      { wrapper }
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(spy).not.toHaveBeenCalled();
    expect(result.current.products).toEqual([]);
    expect(result.current.error).toBe(false);
  });

  it("makes no request when there is no collection", async () => {
    const spy = vi.spyOn(ogcAxiosWithRetry, "get");

    const { result } = renderHook(() => useGriddedRasterProducts(undefined), {
      wrapper,
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(spy).not.toHaveBeenCalled();
  });
});
