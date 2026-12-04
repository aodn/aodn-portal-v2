import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppDispatch } from "@/app/store/hooks";
import { fetchGriddedTileProducts } from "@/app/store/searchReducer";
import {
  GriddedRasterProduct,
  TileProductsResponse,
} from "@/app/store/GriddedTileDefinitions";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import { shouldQueryGriddedTiles, toGriddedRasterProducts } from "./Common";

interface GriddedRasterProductsResult {
  products: GriddedRasterProduct[];
  loading: boolean;
  error: boolean;
  retry: () => void;
}

interface SettledState {
  uuid: string;
  attempt: number;
  // Raw listing, so labels can follow the collection without a new request.
  response?: TileProductsResponse;
  error: boolean;
}

const NO_PRODUCTS: GriddedRasterProduct[] = [];

const useGriddedRasterProducts = (
  collection?: OGCCollection | null
): GriddedRasterProductsResult => {
  const dispatch = useAppDispatch();
  const uuid = collection?.id ?? "";
  const enabled = uuid !== "" && shouldQueryGriddedTiles(collection);

  const [settled, setSettled] = useState<SettledState | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    // This route depends on DAS being up. The shared instance retries 10x
    // with exponential back-off, which would keep a DAS warmup 503
    // generating background traffic, so use fewer retries with a linear delay.
    const request = dispatch(
      fetchGriddedTileProducts({
        uuid,
        maxRetries: 2,
        retryDelay: (n) => 1000 * n,
      })
    );

    request
      .unwrap()
      .then((response) => {
        // Throws on a malformed listing, so it is reported as an error here
        // rather than during render.
        toGriddedRasterProducts(response);
        setSettled({ uuid, attempt, response, error: false });
      })
      .catch((e) => {
        if (e?.name === "AbortError") return;
        console.warn(
          `Gridded raster tile product discovery failed for ${uuid}`,
          e
        );
        setSettled((prev) => {
          const priorResponse =
            prev?.uuid === uuid && !prev.error ? prev.response : undefined;
          return { uuid, attempt, response: priorResponse, error: true };
        });
      });

    return () => request.abort();
  }, [attempt, dispatch, enabled, uuid]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return useMemo(() => {
    // A result belongs to the uuid it was fetched for. Anything else is stale,
    // so it degrades to "no products" rather than painting another collection's.
    const current = settled?.uuid === uuid ? settled : undefined;
    // Labels use the readable dataset name from the collection's notebook
    // links. Built here, not in the fetch effect, so a new collection object
    // doesn't fetch again.
    const products = current?.response
      ? toGriddedRasterProducts(current.response, undefined, (dataset) =>
          collection?.getCODatasetReadableName(dataset)
        )
      : NO_PRODUCTS;
    return {
      products,
      loading: enabled && current?.attempt !== attempt,
      error: current?.error ?? false,
      retry,
    };
  }, [attempt, collection, enabled, retry, settled, uuid]);
};

export default useGriddedRasterProducts;
