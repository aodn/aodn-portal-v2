import { useEffect, useState } from "react";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { useAppDispatch } from "@/app/store/hooks";
import { fetchCollectionStatusesNoStore } from "@/app/store/searchReducer";
import {
  NewsCardData,
  getNewsCardUuid,
} from "@/pages/landing-page/features/news/constants";

// Status of each featured dataset by uuid, read from its record in one request.
// Datasets with no known status, and all of them until the request returns or
// if it fails, are left out so their card shows no status.
const useNewsCardStatuses = (
  cards: NewsCardData[]
): Record<string, DatasetStatus> => {
  const dispatch = useAppDispatch();
  const [statuses, setStatuses] = useState<Record<string, DatasetStatus>>({});
  const key = cards
    .map(getNewsCardUuid)
    .filter((uuid): uuid is string => !!uuid)
    .join(",");

  useEffect(() => {
    if (!key) return;

    const request = dispatch(fetchCollectionStatusesNoStore(key.split(",")));
    request
      .unwrap()
      .then(setStatuses)
      // Errors are already tracked by the OGC axios instance
      .catch(() => {});
    return () => request.abort();
  }, [key, dispatch]);

  return statuses;
};

export default useNewsCardStatuses;
