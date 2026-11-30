import { useEffect, useState } from "react";
import { useAppDispatch } from "@/app/store/hooks";
import {
  fetchResultNoStore,
  jsonToOGCCollections,
} from "@/app/store/searchReducer";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { toDatasetStatus } from "@/utils/DatasetStatusUtils";
import { createFilterString } from "@/utils/StringUtils";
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

  useEffect(() => {
    const uuids = cards
      .map(getNewsCardUuid)
      .filter((uuid): uuid is string => !!uuid);
    if (uuids.length === 0) return;

    const request = dispatch(
      fetchResultNoStore({
        filter: createFilterString(uuids),
        properties: "id,status",
      })
    );
    request
      .unwrap()
      .then((json) => {
        const next: Record<string, DatasetStatus> = {};
        jsonToOGCCollections(json).collections.forEach((collection) => {
          const status = toDatasetStatus(collection.getStatus());
          if (status) next[collection.id] = status;
        });
        setStatuses(next);
      })
      // Errors are already tracked by the OGC axios instance
      .catch(() => {});
    return () => request.abort();
  }, [cards, dispatch]);

  return statuses;
};

export default useNewsCardStatuses;
