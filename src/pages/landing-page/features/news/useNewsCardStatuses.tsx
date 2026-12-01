import { useEffect, useState } from "react";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { useAppDispatch } from "@/app/store/hooks";
import { fetchCollectionStatusesNoStore } from "@/app/store/searchReducer";
import { NewsCardData } from "@/pages/landing-page/features/news/constants";

type Statuses = Record<string, DatasetStatus>;

// Status of each featured dataset by uuid, read from its record in one request.
// Datasets with no known status, and all of them until the request returns or
// if it fails, are left out so their card shows no status.
const useNewsCardStatuses = (cards: NewsCardData[]): Statuses => {
  const dispatch = useAppDispatch();
  // Kept with the cards they were read for, so statuses of earlier cards are
  // never shown while a new lookup is pending or after it fails
  const [result, setResult] = useState<{ key: string; statuses: Statuses }>();
  const key = cards.map((card) => card.uuid).join(",");

  useEffect(() => {
    if (!key) return;

    const request = dispatch(fetchCollectionStatusesNoStore(key.split(",")));
    request
      .unwrap()
      .then((statuses) => setResult({ key, statuses }))
      // Errors are already tracked by the OGC axios instance
      .catch(() => {});
    return () => request.abort();
  }, [key, dispatch]);

  return result?.key === key ? result.statuses : {};
};

export default useNewsCardStatuses;
