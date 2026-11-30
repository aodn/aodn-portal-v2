import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import NewsCard from "@/pages/landing-page/features/news/components/NewsCard";
import { SearchKeys } from "@/components/search/constants";
import AppTheme from "@/styles/theme";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { NewsCardData } from "@/pages/landing-page/features/news/constants";

const news: NewsCardData = {
  id: 1,
  tab: SearchKeys.IMOS,
  image: "/news.webp",
  imageSrcSet: "/news-card-400.webp 400w, /news.webp 600w",
  title: "Test news item",
  description: "A highlighted ocean dataset.",
  uuid: "test-uuid",
  link: "https://example.com/news",
};

describe("NewsCard", () => {
  it("provides a responsive image linked to the dataset in a new tab", () => {
    render(
      <ThemeProvider theme={AppTheme}>
        <NewsCard news={news} />
      </ThemeProvider>
    );

    const imageLink = screen.getByRole("link", { name: "Test news item" });
    expect(imageLink).toHaveAttribute("href", "https://example.com/news");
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

  it.each([
    [DatasetStatus.ONGOING, "Ongoing"],
    [DatasetStatus.COMPLETED, "Completed"],
  ])("labels a %s dataset as %s", (status, label) => {
    render(
      <ThemeProvider theme={AppTheme}>
        <NewsCard news={news} status={status} />
      </ThemeProvider>
    );
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows no status label when the status is unknown", () => {
    render(
      <ThemeProvider theme={AppTheme}>
        <NewsCard news={news} />
      </ThemeProvider>
    );
    expect(screen.queryByText(/ongoing|on going|completed/i)).toBeNull();
  });
});
