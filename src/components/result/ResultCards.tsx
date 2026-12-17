import {
  FC,
  RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Box, Grid, SxProps } from "@mui/material";
import {
  CollectionsQueryType,
  DEFAULT_SEARCH_PAGE_SIZE,
  FULL_LIST_PAGE_SIZE,
} from "@/app/store/searchReducer";
import useTabNavigation, { OpenType } from "../../hooks/useTabNavigation";
import GridResultCard from "./GridResultCard";
import ListResultCard from "./ListResultCard";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import { SearchResultLayoutEnum } from "../common/buttons/ResultListLayoutButton";
import useFetchData from "../../hooks/useFetchData";
import useBreakpoint from "../../hooks/useBreakpoint";
import useDownloadAvailability from "@/hooks/useDownloadAvailability";
import AdminScreenContext from "@/components/admin/AdminScreenContext";
import { GRID_CARD_HEIGHT, LIST_CARD_HEIGHT } from "./constants";
import { ResultCardBasicEvent, ResultCardBasicProps } from "./types";
import { detailPageDefault, pageReferer } from "../common/constants";
import ShowMoreDetailBtn from "../common/buttons/ShowMoreDetailBtn";

export type { ResultCardBasicType } from "./types";

interface ResultCardsListType
  extends ResultCardBasicEvent, ResultCardBasicProps {
  count: number;
  total: number;
  contents: CollectionsQueryType;
  isDownloadable: (collection: OGCCollection) => boolean;
  renderLoadMoreButton: () => JSX.Element;
  loadMoreRef?: (node: HTMLDivElement | null) => void;
  layout?:
    | Exclude<SearchResultLayoutEnum, SearchResultLayoutEnum.FULL_MAP>
    | undefined;
}

export interface ResultCardsType
  extends ResultCardBasicEvent, ResultCardBasicProps {
  scrollRootRef?: RefObject<HTMLDivElement>;
  layout:
    | Exclude<SearchResultLayoutEnum, SearchResultLayoutEnum.FULL_MAP>
    | undefined;
  contents: CollectionsQueryType;
  selectedUuids: string[] | undefined;
}

// Simplified cards have no buttons, so there is nothing to check
const NO_COLLECTIONS: OGCCollection[] = [];

const renderListCards: FC<ResultCardsListType> = ({
  sx = {} as SxProps,
  contents,
  count,
  total,
  isDownloadable,
  renderLoadMoreButton,
  loadMoreRef,
  onClickCard,
  onMouseEnterCard,
  onMouseLeaveCard,
  onClickDetail,
  onClickLinks,
  onClickDownload,
  selectedUuid,
  layout,
  isSimplified,
}) => {
  if (!count || !total || !contents) return;

  const isFullListView = layout === SearchResultLayoutEnum.FULL_LIST;

  return (
    <Box
      sx={sx}
      data-testid="resultcard-result-list"
      // Clear only after the pointer leaves the list. Leaving one card for
      // the next was dispatching a clear that the bookmark EXPAND replay
      // applied after the next card had already been selected.
      onMouseLeave={() => {
        if (!isSimplified) onMouseLeaveCard?.(undefined);
      }}
    >
      <Grid container spacing={1} sx={{ width: "100%" }}>
        {contents.result.collections.map(
          (collection: OGCCollection, index: number) => (
            <Grid
              key={index}
              sx={{
                // Must hardcode, else the box will expand if not enough height
                height: isSimplified ? "auto" : LIST_CARD_HEIGHT,
                maxHeight: LIST_CARD_HEIGHT,
              }}
              size={{
                xs: 12,
                sm: 6,
                md: isFullListView ? 6 : 12,
                lg: isFullListView ? 4 : 12,
              }}
            >
              <ListResultCard
                content={collection}
                onClickCard={onClickCard}
                onMouseEnterCard={onMouseEnterCard}
                onClickDetail={onClickDetail}
                onClickLinks={onClickLinks}
                onClickDownload={
                  isDownloadable(collection) ? onClickDownload : undefined
                }
                selectedUuid={selectedUuid}
                isSimplified={isSimplified}
              />
            </Grid>
          )
        )}
        {renderLoadMoreButton && count < total && (
          <Grid sx={{ display: "flex", justifyContent: "center" }} size={12}>
            {isFullListView && (
              <Box ref={loadMoreRef} aria-hidden sx={{ height: 1 }} />
            )}
            {renderLoadMoreButton()}
          </Grid>
        )}
      </Grid>
    </Box>
  );
};

const renderGridCards: FC<ResultCardsListType> = ({
  sx = {} as SxProps,
  contents,
  count,
  total,
  isDownloadable,
  renderLoadMoreButton,
  onClickCard,
  onMouseEnterCard,
  onMouseLeaveCard,
  onClickDetail,
  onClickLinks,
  onClickDownload,
  selectedUuid,
  isSimplified,
}) => {
  if (!count || !total || !contents) return;

  return (
    <Box
      sx={sx}
      data-testid="resultcard-result-grid"
      onMouseLeave={() => {
        if (!isSimplified) onMouseLeaveCard?.(undefined);
      }}
    >
      <Grid container spacing={1} sx={{ width: "100%" }}>
        {contents.result.collections.map(
          (collection: OGCCollection, index: number) => (
            <Grid
              key={index}
              sx={{
                // Must hardcode, else the box will expand if not enough height
                height: GRID_CARD_HEIGHT,
              }}
              size={{
                xs: 6,
                sm: 4,
                md: 6,
                lg: 6,
              }}
            >
              <GridResultCard
                content={collection}
                onClickCard={onClickCard}
                onMouseEnterCard={onMouseEnterCard}
                onClickDetail={onClickDetail}
                onClickLinks={onClickLinks}
                onClickDownload={
                  isDownloadable(collection) ? onClickDownload : undefined
                }
                selectedUuid={selectedUuid}
                isSimplified={isSimplified}
              />
            </Grid>
          )
        )}
        {renderLoadMoreButton && count < total && (
          <Grid sx={{ display: "flex", justifyContent: "center" }} size={12}>
            {renderLoadMoreButton()}
          </Grid>
        )}
      </Grid>
    </Box>
  );
};

const ResultCards: FC<ResultCardsType> = ({
  scrollRootRef,
  layout,
  contents,
  onMouseEnterCard,
  onMouseLeaveCard,
  onClickDetail,
  onClickLinks,
  onClickDownload,
  sx,
  selectedUuids,
}) => {
  const { isUnderLaptop } = useBreakpoint();
  const tabNavigation = useTabNavigation();
  const { fetchRecord } = useFetchData();
  const [loadMoreNode, setLoadMoreNode] = useState<HTMLDivElement | null>(null);
  const isLoadingMoreRef = useRef(false);
  const { enableGeoServerWhiteList } = useContext(AdminScreenContext);
  const isDownloadable = useDownloadAvailability(
    isUnderLaptop ? NO_COLLECTIONS : contents.result.collections,
    enableGeoServerWhiteList
  );

  const [count, total] = useMemo(() => {
    const count = contents.result.collections.length;
    const total = contents.result.total;
    return [count, total];
  }, [contents.result.collections.length, contents.result.total]);

  const selectedUuid = useMemo(() => selectedUuids?.[0], [selectedUuids]);

  const loadMoreResults = useCallback(async () => {
    if (isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    try {
      await fetchRecord(
        false,
        layout === SearchResultLayoutEnum.FULL_LIST
          ? FULL_LIST_PAGE_SIZE
          : DEFAULT_SEARCH_PAGE_SIZE
      );
    } finally {
      isLoadingMoreRef.current = false;
    }
  }, [fetchRecord, layout]);

  const onClickBtnDetail = useCallback(
    (uuid: string, type: OpenType | undefined) => {
      onClickDetail?.(uuid);
      tabNavigation(
        uuid,
        detailPageDefault.SUMMARY,
        pageReferer.SEARCH_PAGE_REFERER,
        undefined,
        type
      );
    },
    [tabNavigation, onClickDetail]
  );

  const onClickBtnDownload = useCallback(
    (uuid: string, type: OpenType | undefined) => {
      onClickDownload?.(uuid);
      tabNavigation(
        uuid,
        detailPageDefault.SUMMARY,
        pageReferer.SEARCH_PAGE_REFERER,
        "download-section",
        type
      );
    },
    [tabNavigation, onClickDownload]
  );

  const onClickBtnLinks = useCallback(
    (uuid: string, type: OpenType | undefined) => {
      onClickLinks?.(uuid);
      tabNavigation(
        uuid,
        detailPageDefault.DATA_ACCESS,
        pageReferer.SEARCH_PAGE_REFERER,
        undefined,
        type
      );
    },
    [tabNavigation, onClickLinks]
  );

  const renderLoadMoreButton = useCallback(() => {
    return (
      <ShowMoreDetailBtn
        id="result-card-load-more-btn"
        isShowingMore={false} // Always false since we're loading more, not toggling
        setIsShowingMore={() => loadMoreResults()}
      />
    );
  }, [loadMoreResults]);

  // Request the next page only when the end of the list approaches the viewport.
  useEffect(() => {
    if (
      layout !== SearchResultLayoutEnum.FULL_LIST ||
      count >= total ||
      !loadMoreNode ||
      typeof IntersectionObserver === "undefined"
    )
      return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMoreResults();
      },
      {
        root: isUnderLaptop ? null : scrollRootRef?.current,
        rootMargin: "200px 0px",
      }
    );
    observer.observe(loadMoreNode);
    return () => observer.disconnect();
  }, [
    count,
    total,
    layout,
    loadMoreResults,
    loadMoreNode,
    scrollRootRef,
    isUnderLaptop,
  ]);

  if (!contents) return;

  if (layout === SearchResultLayoutEnum.FULL_LIST) {
    // Render full list view
    return renderListCards({
      sx,
      contents,
      count,
      total,
      isDownloadable,
      renderLoadMoreButton,
      loadMoreRef: setLoadMoreNode,
      onMouseEnterCard: onMouseEnterCard,
      onMouseLeaveCard: onMouseLeaveCard,
      onClickDetail: onClickBtnDetail,
      onClickLinks: onClickBtnLinks,
      onClickDownload: onClickBtnDownload,
      selectedUuid,
      layout: SearchResultLayoutEnum.FULL_LIST,
      isSimplified: isUnderLaptop,
    });
  } else if (layout === SearchResultLayoutEnum.GRID) {
    // Render grid view
    return renderGridCards({
      sx,
      contents,
      count,
      total,
      isDownloadable,
      renderLoadMoreButton,
      onMouseEnterCard: onMouseEnterCard,
      onMouseLeaveCard: onMouseLeaveCard,
      onClickDetail: onClickBtnDetail,
      onClickLinks: onClickBtnLinks,
      onClickDownload: onClickBtnDownload,
      selectedUuid,
      layout: SearchResultLayoutEnum.GRID,
      isSimplified: isUnderLaptop,
    });
  } else {
    // Default render list view
    return renderListCards({
      sx,
      contents,
      count,
      total,
      isDownloadable,
      renderLoadMoreButton,
      onMouseEnterCard: onMouseEnterCard,
      onMouseLeaveCard: onMouseLeaveCard,
      onClickDetail: onClickBtnDetail,
      onClickLinks: onClickBtnLinks,
      onClickDownload: onClickBtnDownload,
      selectedUuid,
      layout: SearchResultLayoutEnum.LIST,
      isSimplified: isUnderLaptop,
    });
  }
};

export default ResultCards;
