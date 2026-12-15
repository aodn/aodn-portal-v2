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
import { http, HttpResponse } from "msw";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { ThemeProvider } from "@mui/material/styles";
import { portalTheme } from "@/styles";
import store from "@/app/store/store";
import { SearchKeys } from "@/components/search/constants";
import {
  NEWS_CARDS_DATA,
  NewsCardData,
} from "@/pages/landing-page/features/news/constants";
import News from "@/pages/landing-page/features/news/News";
import { server } from "@/__mocks__/server";

const imosCard: NewsCardData = {
  ...NEWS_CARDS_DATA[0],
  id: 1,
  tab: SearchKeys.IMOS,
  title: "IMOS test card",
};
const aadCard: NewsCardData = {
  ...NEWS_CARDS_DATA[0],
  id: 2,
  tab: SearchKeys.AAD,
  title: "AAD test card",
};

// The status lookup of the featured datasets, answered per test
const mockStatuses = (statuses: Record<string, string>) =>
  server.use(
    http.get("*/api/v1/ogc/collections", ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("properties")).toBe("id,status");
      return HttpResponse.json({
        collections: Object.entries(statuses)
          .filter(([id]) => params.get("filter")?.includes(`'${id}'`))
          .map(([id, status]) => ({ id, properties: { status } })),
        links: [],
        total: 0,
        search_after: [],
      });
    })
  );

// Shows the current URL, so tests can check what News writes to it
const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{`${pathname}${search}`}</span>;
};

const newsTree = (url = "/", cards?: NewsCardData[]) => (
  <Provider store={store}>
    <ThemeProvider theme={portalTheme}>
      <MemoryRouter initialEntries={[url]}>
        <News cards={cards} />
        <LocationProbe />
      </MemoryRouter>
    </ThemeProvider>
  </Provider>
);

const renderNews = (url = "/", cards?: NewsCardData[]) =>
  render(newsTree(url, cards));

const getPill = (label: string) =>
  screen.getByRole("button", { name: new RegExp(`^${label}$`) });

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  mockStatuses({});
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

describe("News", () => {
  it("shows a pill for IMOS and every contributor", () => {
    renderNews();
    ["IMOS", "AAD", "AIMS", "CSIRO", "GA", "IMAS", "NCI", "eAtlas", "WAMSI"]
      .map(getPill)
      .forEach((pill) => expect(pill).toBeInTheDocument());
  });

  it("disables only the pills without cards", () => {
    renderNews("/", [imosCard, aadCard]);
    expect(getPill("IMOS")).toBeEnabled();
    expect(getPill("AAD")).toBeEnabled();
    expect(getPill("AIMS")).toBeDisabled();
    expect(getPill("WAMSI")).toBeDisabled();
  });

  it("switches the cards when a pill is clicked", async () => {
    renderNews("/", [imosCard, aadCard]);
    expect(screen.getByText("IMOS test card")).toBeInTheDocument();
    await userEvent.setup().click(getPill("AAD"));
    expect(getPill("AAD")).toHaveAttribute("aria-current", "true");
    expect(screen.getAllByRole("button", { current: true })).toHaveLength(1);
    expect(screen.getAllByText("AAD test card")).not.toHaveLength(0);
    expect(screen.queryByText("IMOS test card")).not.toBeInTheDocument();
  });

  it.each([
    ["/?featured=AAD", "AAD"],
    ["/?featured=aad", "AAD"],
    ["/?featured=AIMS", "IMOS"],
    ["/?featured=unknown", "IMOS"],
    ["/", "IMOS"],
  ])("opens %s with the %s pill selected", (url, label) => {
    renderNews(url, [imosCard, aadCard]);
    expect(getPill(label)).toHaveAttribute("aria-current", "true");
    expect(screen.getAllByRole("button", { current: true })).toHaveLength(1);
  });

  it("does not scroll to the section for a featured tab", () => {
    renderNews("/?featured=AAD", [imosCard, aadCard]);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("puts the clicked tab in the URL", async () => {
    renderNews("/", [imosCard, aadCard]);
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/);

    await userEvent.setup().click(getPill("AAD"));
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/\?featured=aad$/
    );
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls to the section once for ?section= and keeps the param", async () => {
    renderNews("/?featured=aad&section=featured-datasets", [imosCard, aadCard]);
    expect(getPill("AAD")).toHaveAttribute("aria-current", "true");

    await waitFor(() =>
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
    );
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
      behavior: "instant",
    });
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/\?featured=aad&section=featured-datasets$/
    );

    // A tab click keeps the param but does not scroll again
    await userEvent.setup().click(getPill("IMOS"));
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/\?featured=imos&section=featured-datasets$/
    );
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("does not show the select organisation prompt", () => {
    renderNews();
    expect(
      screen.queryByText(/Select a contributing organisation/)
    ).not.toBeInTheDocument();
  });

  it("shows no dataset counts or more datasets button", () => {
    renderNews();
    expect(getPill("IMOS")).toHaveTextContent(/^IMOS$/);
    expect(
      screen.queryByRole("button", { name: "More datasets" })
    ).not.toBeInTheDocument();
  });

  it("labels each card with its dataset's status", async () => {
    const ongoingCard: NewsCardData = {
      ...imosCard,
      id: 3,
      title: "Ongoing card",
      uuid: "ongoing-uuid",
    };
    const completedCard: NewsCardData = {
      ...imosCard,
      id: 4,
      title: "Completed card",
      uuid: "completed-uuid",
    };
    const unknownCard: NewsCardData = {
      ...imosCard,
      id: 5,
      title: "Unknown card",
      uuid: "unknown-uuid",
    };
    mockStatuses({
      "ongoing-uuid": "onGoing",
      "completed-uuid": "completed",
      "unknown-uuid": "",
    });
    renderNews("/", [ongoingCard, completedCard, unknownCard]);

    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(screen.getAllByText("Ongoing")).toHaveLength(1);
    expect(screen.queryByText(/on going/i)).not.toBeInTheDocument();
  });

  it("drops the statuses of earlier cards when a new lookup fails", async () => {
    const card: NewsCardData = {
      ...imosCard,
      id: 7,
      title: "Reused card",
      uuid: "reused-uuid",
    };
    const newCard: NewsCardData = {
      ...imosCard,
      id: 8,
      title: "New card",
      uuid: "new-uuid",
    };
    mockStatuses({ "reused-uuid": "completed" });
    const { rerender } = renderNews("/", [card]);
    expect(await screen.findByText("Completed")).toBeInTheDocument();

    let failures = 0;
    server.use(
      http.get("*/api/v1/ogc/collections", () => {
        failures += 1;
        return new HttpResponse(null, { status: 503 });
      })
    );
    rerender(newsTree("/", [card, newCard]));

    // Hidden while the new lookup is pending, and after it gives up
    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
    await waitFor(() => expect(failures).toBe(3), { timeout: 3000 });
    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
  });
});
