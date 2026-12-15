import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material/styles";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import NewsCard from "@/pages/landing-page/features/news/components/NewsCard";
import { SearchKeys } from "@/components/search/constants";
import AppTheme from "@/styles/theme";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { NewsCardData } from "@/pages/landing-page/features/news/constants";
import { pageReferer } from "@/components/common/constants";

const news: NewsCardData = {
  id: 1,
  tab: SearchKeys.AIMS,
  image: "/news.webp",
  imageSrcSet: "/news-card-400.webp 400w, /news.webp 600w",
  title: "Test news item",
  description: "A highlighted ocean dataset.",
  uuid: "test-uuid",
  link: "/details/test-uuid?tab=summary",
};

// Shows the state the detail page receives
const DetailProbe = () => {
  const { state } = useLocation();
  return <span data-testid="detail-state">{JSON.stringify(state)}</span>;
};

const renderCard = (status?: DatasetStatus) =>
  render(
    <ThemeProvider theme={AppTheme}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<NewsCard news={news} status={status} />} />
          <Route path="/details/:uuid" element={<DetailProbe />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );

describe("NewsCard", () => {
  it("provides a responsive image linked to the dataset in a new tab", () => {
    renderCard();

    const imageLink = screen.getByRole("link", { name: "Test news item" });
    expect(imageLink).toHaveAttribute("href", "/details/test-uuid?tab=summary");
    expect(imageLink).not.toHaveAttribute("target");
    expect(screen.getByRole("link", { name: "Read more" })).not.toHaveAttribute(
      "target"
    );
    expect(imageLink).toContainElement(screen.getByTestId("news-card-1"));

    expect(screen.getByAltText("Test news item")).toHaveAttribute(
      "srcset",
      "/news-card-400.webp 400w, /news.webp 600w"
    );
  });

  it.each(["Test news item", "Read more"])(
    "tells the detail page how to come back to its tab via %s",
    async (name) => {
      renderCard();
      await userEvent.setup().click(screen.getByRole("link", { name }));

      expect(
        JSON.parse(screen.getByTestId("detail-state").textContent ?? "")
      ).toEqual({
        referer: pageReferer.LANDING_PAGE_REFERER,
        landingSearch: "?featured=aims&section=featured-datasets",
      });
    }
  );

  it.each([
    [DatasetStatus.ONGOING, "Ongoing"],
    [DatasetStatus.COMPLETED, "Completed"],
  ])("labels a %s dataset as %s", (status, label) => {
    renderCard(status);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows no status label when the status is unknown", () => {
    renderCard();
    expect(screen.queryByText(/ongoing|on going|completed/i)).toBeNull();
  });
});
