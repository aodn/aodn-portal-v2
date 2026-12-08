import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { MemoryRouter } from "react-router-dom";
import store from "@/app/store/store";
import {
  clearComponentParam,
  updateLayout,
} from "@/app/store/componentParamReducer";
import { SearchResultLayoutEnum } from "@/components/common/buttons/ResultListLayoutButton";
import { pageReferer } from "@/components/common/constants";
import { portalTheme } from "@/styles";
import * as useRedirectSearchModule from "@/hooks/useRedirectSearch";

vi.mock("@/hooks/useBreakpoint", () => ({
  default: () => ({
    isUnderLaptop: false,
    isMobile: false,
  }),
}));

vi.mock("../layout/ResultSection", () => ({
  default: ({
    onChangeLayout,
    currentLayout,
  }: {
    onChangeLayout: (layout: SearchResultLayoutEnum) => void;
    currentLayout?: SearchResultLayoutEnum;
  }) => (
    <div>
      <span data-testid="current-layout">{currentLayout ?? ""}</span>
      <button
        type="button"
        onClick={() => onChangeLayout(SearchResultLayoutEnum.FULL_LIST)}
      >
        Set full list
      </button>
      <button
        type="button"
        onClick={() => onChangeLayout(SearchResultLayoutEnum.FULL_MAP)}
      >
        Set full map
      </button>
    </div>
  ),
}));

vi.mock("../layout/MapSection", () => ({
  default: ({
    showFullMap,
    onToggleClicked,
  }: {
    showFullMap: boolean;
    onToggleClicked?: (isFullMap: boolean) => void;
  }) => (
    <button
      type="button"
      data-testid="map-toggle"
      onClick={() => onToggleClicked?.(!showFullMap)}
    >
      {showFullMap ? "Exit fullscreen" : "Fullscreen"}
    </button>
  ),
}));

import SearchPage from "../SearchPage";

const mockRedirectSearch = vi.fn();

const renderPage = () =>
  render(
    <Provider store={store}>
      <ThemeProvider theme={portalTheme}>
        <MemoryRouter initialEntries={["/search"]}>
          <SearchPage />
        </MemoryRouter>
      </ThemeProvider>
    </Provider>
  );

describe("SearchPage map toggle", () => {
  beforeEach(() => {
    store.dispatch(clearComponentParam());
    store.dispatch(updateLayout(SearchResultLayoutEnum.LIST));
    mockRedirectSearch.mockReset();
    vi.spyOn(useRedirectSearchModule, "default").mockImplementation(
      () => mockRedirectSearch
    );
  });

  it("writes the restored layout to the URL when exiting full map", async () => {
    const layoutsAtRedirect: Array<SearchResultLayoutEnum | undefined> = [];
    mockRedirectSearch.mockImplementation(() => {
      layoutsAtRedirect.push(store.getState().paramReducer.layout);
    });

    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Set full list" }));
    await waitFor(() => {
      expect(store.getState().paramReducer.layout).toBe(
        SearchResultLayoutEnum.FULL_LIST
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Set full map" }));
    await waitFor(() => {
      expect(store.getState().paramReducer.layout).toBe(
        SearchResultLayoutEnum.FULL_MAP
      );
      expect(screen.getByTestId("map-toggle")).toHaveTextContent(
        "Exit fullscreen"
      );
    });

    layoutsAtRedirect.length = 0;
    fireEvent.click(screen.getByTestId("map-toggle"));

    await waitFor(() => {
      expect(store.getState().paramReducer.layout).toBe(
        SearchResultLayoutEnum.FULL_LIST
      );
    });

    expect(mockRedirectSearch).toHaveBeenCalledWith(
      pageReferer.SEARCH_PAGE_REFERER,
      true,
      false
    );
    // redirectSearch must see FULL_LIST, not a stale FULL_MAP, or the
    // URL→redux sync leaves the page stuck in full map.
    expect(layoutsAtRedirect.at(-1)).toBe(SearchResultLayoutEnum.FULL_LIST);
  });
});
