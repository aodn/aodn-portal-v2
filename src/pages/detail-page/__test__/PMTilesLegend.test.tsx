import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import AppTheme from "@/styles/theme";
import { DENSITY_COLOR_BANDS } from "@/components/map/mapbox/layers/pmtiles/Common";
import PMTilesLegend, { legendBandLabels } from "../features/PMTilesLegend";

describe("PMTilesLegend", () => {
  afterEach(cleanup);

  it("labels each density band", () => {
    expect(legendBandLabels("dark")).toEqual([
      "1 - 200",
      "201 - 1,000",
      "1,001 - 10,000",
      "10,001 - 50,000",
      "50,001 - 100,000",
    ]);
  });

  it.each(["light", "dark"] as const)(
    "renders a swatch per band for the %s tone",
    (tone) => {
      const { container } = render(
        <ThemeProvider theme={AppTheme}>
          <PMTilesLegend tone={tone} />
        </ThemeProvider>
      );
      expect(screen.getByText("Data Records")).toBeInTheDocument();
      expect(screen.getByText("50,001 - 100,000")).toBeInTheDocument();
      const fills = Array.from(container.querySelectorAll("polygon")).map((p) =>
        p.getAttribute("fill")
      );
      expect(fills).toEqual(DENSITY_COLOR_BANDS[tone].map((b) => b.color));
    }
  );
});
