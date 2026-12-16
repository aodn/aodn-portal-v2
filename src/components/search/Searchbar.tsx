import React, {
  Dispatch,
  FC,
  KeyboardEvent,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  CircularProgress,
  Fade,
  Paper,
  Popper,
  ClickAwayListener,
} from "@mui/material";
import InputWithSuggester from "./InputWithSuggester";
import { border, borderRadius, color, gap } from "@/styles/constants";
import SearchbarButtonGroup, {
  SearchbarButtonNames,
} from "./SearchbarButtonGroup";
import useRedirectSearch from "@/hooks/useRedirectSearch";
import useElementSize from "@/hooks/useElementSize";
import {
  POPUP_MIN_WIDTH_DESKTOP,
  POPUP_MIN_WIDTH_LAPTOP,
  POPUP_MIN_WIDTH_TABLET,
  POPUP_MIN_WIDTH_XL,
} from "./constants";
import {
  NavigationType,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { pageDefault, pageReferer } from "@/components/common/constants";
import useBreakpoint from "@/hooks/useBreakpoint";
import useScrollToElement from "@/hooks/useScrollToElement";
import { HEADER_HEIGHT, HEADER_HEIGHT_MOBILE } from "@/app/layout/constant";
import { portalTheme } from "@/styles";
import {
  clearComponentParam,
  ParameterState,
  unFlattenToParameterState,
  updateParameterStates,
  updateSearchText,
} from "@/app/store/componentParamReducer";
import { useAppDispatch, useAppSelector } from "@/app/store/hooks";
import ActiveFiltersChips from "./ActiveFiltersChips";

import { createPortal } from "react-dom";

// These three only ever render inside the Popper below, so they are a free
// code-split boundary. Keeping them static pulled mapbox-gl + mapbox-gl-draw
// (LocationFilter), @mui/x-charts (DateRangeFilter) and ~1 MB of organisation
// logos (Filters) into the landing page's critical path for a popover that is
// closed on first paint.
const DateRangeFilter = lazy(
  () => import("@/components/filter/DateRangeFilter")
);
const LocationFilter = lazy(() => import("@/components/filter/LocationFilter"));
const Filters = lazy(() => import("@/components/filter/Filters"));

interface SearchbarProps {
  chipsContainer?: HTMLElement | null;
  setShouldExpandSearchbar?: Dispatch<React.SetStateAction<boolean>>;
}

const Searchbar: FC<SearchbarProps> = ({
  chipsContainer,
  setShouldExpandSearchbar,
}) => {
  const location = useLocation();
  const navigationType = useNavigationType();
  const isLandingPage = location.pathname === pageDefault.landing;
  const dispatch = useAppDispatch();
  const { isMobile, isTablet } = useBreakpoint();
  const [open, setOpen] = useState(false);
  const [boxRef, setBoxRef] = useState<HTMLDivElement | null>(null);
  const [activeButton, setActiveButton] = useState<SearchbarButtonNames>(
    SearchbarButtonNames.Filter
  );
  const [shouldExpandAllButtons, setShouldExpandAllButtons] = useState<boolean>(
    location.pathname === pageDefault.landing
  );
  const [pendingSearch, setPendingSearch] = useState<boolean>(false);
  const { width: searchbarWidth } = useElementSize(boxRef);
  const redirectSearch = useRedirectSearch();
  const popperRef = useRef<any>(null);
  const params = useAppSelector((state) => state.paramReducer);
  const { scrollToElement } = useScrollToElement({
    ref: { current: boxRef },
    offset: (isMobile ? HEADER_HEIGHT_MOBILE : HEADER_HEIGHT) + 5,
  });

  // The landing page URL holds only its own params (e.g. ?featured=), never a
  // search, so it is not read. Otherwise a tab click there would reset the
  // search and put ?featured= into it.
  const urlParamState: ParameterState | undefined = useMemo(() => {
    const param = location?.search?.substring(1);
    return param && !isLandingPage
      ? unFlattenToParameterState(param)
      : undefined;
  }, [location.search, isLandingPage]);

  // The search page copies Redux into the URL, e.g. after a map search.
  // React can apply that URL seconds later. Reading it back then would undo
  // the filters picked since. Back/forward and refresh (POP) still read it.
  const isSearchPageUrlCopy =
    navigationType !== NavigationType.Pop &&
    location.state?.referer === pageReferer.SEARCH_PAGE_REFERER &&
    location.state?.requireSearch === false;

  const boxRefCallback = useCallback((node: HTMLDivElement | null) => {
    if (node !== null) setBoxRef(node);
  }, []);

  const handleEnterPressed = useCallback(
    (
      event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
      isSearchbarFocused: boolean
    ) => {
      if (event.key === "Enter" && !isSearchbarFocused) {
        dispatch(updateSearchText(event.currentTarget.value));
        redirectSearch(pageReferer.COMPONENT_COMPLEX_TEXT_REFERER);
      }
    },
    [dispatch, redirectSearch]
  );

  const handleClickButton = useCallback(
    (button: SearchbarButtonNames) => {
      scrollToElement();
      if (
        button === SearchbarButtonNames.Search ||
        (open && button === activeButton)
      ) {
        setOpen(false);
      } else {
        setActiveButton(button);
        setOpen(true);
      }
    },
    [scrollToElement, open, activeButton]
  );

  const handleClickAway = useCallback(
    (event: MouseEvent | TouchEvent) => {
      if (!boxRef?.contains(event.target as Node)) {
        setOpen(false);
      }
    },
    [boxRef]
  );

  // Sync URL to Redux on initial load/navigation
  useEffect(() => {
    if (isSearchPageUrlCopy) return;
    if (urlParamState) {
      dispatch(updateParameterStates(urlParamState));
    } else if (location.pathname === pageDefault.landing) {
      // Only clear if we are explicitly on the landing page
      dispatch(clearComponentParam());
    }
  }, [dispatch, urlParamState, location.pathname, isSearchPageUrlCopy]);

  useEffect(() => {
    if (open && popperRef.current) {
      popperRef.current.update();
    }
  }, [params, open]);

  return (
    <Box width="100%" ref={boxRefCallback}>
      <Paper
        id="searchbar-paper"
        elevation={0}
        sx={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          height: "100%",
          border: isLandingPage
            ? `${border.xs} ${portalTheme.palette.primary1}`
            : `${border.sm} ${color.blue.dark}`,
          borderRadius: isLandingPage
            ? portalTheme.designTokens.borderRadius.md
            : borderRadius.small,
          backgroundColor: { xs: "transparent", sm: "#fff" },
          paddingY: "1px",
        }}
      >
        <InputWithSuggester
          handleEnterPressed={handleEnterPressed}
          handleScrollToTop={scrollToElement}
          setPendingSearch={setPendingSearch}
          setActiveButton={setActiveButton}
          setShouldExpandSearchbar={setShouldExpandSearchbar}
          setShouldExpandAllButtons={setShouldExpandAllButtons}
          suggesterWidth={searchbarWidth}
          containerRef={boxRef}
        />
        <SearchbarButtonGroup
          pendingSearch={pendingSearch}
          activeButton={activeButton}
          handleClickButton={handleClickButton}
          shouldExpandAllButtons={shouldExpandAllButtons}
          shouldShrinkAllButtons={isMobile}
          isPopupOpen={open}
          spacing={isLandingPage ? gap.lg : undefined}
          searchButtonSx={
            isLandingPage ? { borderRadius: borderRadius.small } : undefined
          }
          sx={{
            pr: gap.md,
            width: "auto",
          }}
        />
      </Paper>
      <ClickAwayListener onClickAway={handleClickAway}>
        <Popper
          popperRef={popperRef}
          modifiers={[
            {
              name: "offset",
              options: {
                offset: [0, 4],
              },
            },
            {
              name: "flip",
              enabled: false,
            },
          ]}
          style={{
            width: searchbarWidth,
            borderRadius: portalTheme.designTokens.borderRadius.md,
            zIndex: 99,
            ...(isMobile
              ? { minWidth: searchbarWidth }
              : isTablet
                ? { minWidth: POPUP_MIN_WIDTH_TABLET }
                : {}),
          }}
          sx={{
            ...(!isMobile &&
              !isTablet && {
                minWidth: {
                  md: `min(${POPUP_MIN_WIDTH_LAPTOP}px, calc(100vw - 32px))`,
                  lg: `min(${POPUP_MIN_WIDTH_DESKTOP}px, calc(100vw - 48px))`,
                  xl: `min(${POPUP_MIN_WIDTH_XL}px, calc(100vw - 64px))`,
                },
              }),
          }}
          open={open}
          anchorEl={boxRef}
          placement="bottom-end"
          disablePortal
          transition
        >
          {({ TransitionProps }) => (
            <Fade {...TransitionProps} timeout={200}>
              <Paper
                elevation={location.pathname === pageDefault.search ? 2 : 1}
                sx={{
                  borderRadius: portalTheme.designTokens.borderRadius.md,
                  bgcolor: "#fff",
                }}
                data-testid="searchbar-popup"
              >
                <Fade in={true} key={activeButton} timeout={200}>
                  <Box>
                    <Suspense
                      fallback={
                        <Box
                          role="status"
                          aria-label="Loading filter"
                          sx={{
                            minHeight: 160,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexDirection: "column",
                            gap: 2,
                          }}
                        >
                          <CircularProgress aria-hidden="true" />
                        </Box>
                      }
                    >
                      {activeButton === SearchbarButtonNames.Date && (
                        <DateRangeFilter />
                      )}
                      {activeButton === SearchbarButtonNames.Location && (
                        <LocationFilter />
                      )}
                      {activeButton === SearchbarButtonNames.Filter && (
                        <Filters />
                      )}
                    </Suspense>
                  </Box>
                </Fade>
              </Paper>
            </Fade>
          )}
        </Popper>
      </ClickAwayListener>
      {chipsContainer ? (
        createPortal(<ActiveFiltersChips />, chipsContainer)
      ) : (
        <ActiveFiltersChips />
      )}
    </Box>
  );
};

export default Searchbar;
