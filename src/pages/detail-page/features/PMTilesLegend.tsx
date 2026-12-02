import { FC } from "react";
import { Box, Divider, Typography, useTheme } from "@mui/material";
import {
  BaseMapTone,
  DENSITY_COLOR_BANDS,
} from "@/components/map/mapbox/layers/pmtiles/Common";

interface PMTilesLegendProps {
  // Same tone the map paints with, so swatches match the hexes.
  tone: BaseMapTone;
}

const formatCount = (value: number): string => value.toLocaleString("en-US");

/** "1 - 200", "201 - 1,000", ... the last band is open-ended ("50,001+"). */
export const legendBandLabels = (tone: BaseMapTone): string[] => {
  const bands = DENSITY_COLOR_BANDS[tone];
  return bands.map(({ min }, i) => {
    const next = bands[i + 1];
    return next
      ? `${formatCount(min)} - ${formatCount(next.min - 1)}`
      : `${formatCount(min)}+`;
  });
};

const HexagonSwatch: FC<{ fill: string; stroke: string }> = ({
  fill,
  stroke,
}) => (
  <svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true">
    <polygon
      points="10,1 18.5,6 18.5,16 10,21 1.5,16 1.5,6"
      fill={fill}
      stroke={stroke}
      strokeWidth="1"
    />
  </svg>
);

const PMTilesLegend: FC<PMTilesLegendProps> = ({ tone }) => {
  const theme = useTheme();
  const labels = legendBandLabels(tone);

  return (
    <Box
      data-testid="pmtiles-legend"
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        columnGap: "24px",
        rowGap: "8px",
        px: "20px",
        py: "12px",
      }}
    >
      <Typography
        variant="body2Regular"
        color={theme.palette.text1}
        sx={{ flexShrink: 0 }}
      >
        Data Records
      </Typography>
      <Divider orientation="vertical" flexItem />
      {DENSITY_COLOR_BANDS[tone].map(({ min, color }, i) => (
        <Box
          key={min}
          sx={{ display: "flex", alignItems: "center", gap: "8px" }}
        >
          <HexagonSwatch fill={color} stroke={theme.palette.text1} />
          <Typography variant="body2Regular" color={theme.palette.text1}>
            {labels[i]}
          </Typography>
        </Box>
      ))}
    </Box>
  );
};

export default PMTilesLegend;
