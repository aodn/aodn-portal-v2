import { FC } from "react";
import { Box, IconButton, Stack, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import {
  DownloadConditionType,
  PointCondition,
} from "@/pages/detail-page/context/DownloadDefinitions";
import BaseConditionCard from "./BaseConditionCard";
import { portalTheme } from "@/styles";

interface PointConditionCardProps {
  pointConditions: PointCondition[];
  onRemove?: (condition: PointCondition) => void;
  disable?: boolean;
}

const SOFT_SHADOW = "1px 1px 4px 0 rgba(0, 0, 0, 0.10)";
// 4 decimals is about 11 m, close enough to show where the point is
const COORD_DECIMALS = 4;

const Coord: FC<{ label: string; value: number }> = ({ label, value }) => (
  <Stack direction="row" spacing={0.5} alignItems="baseline">
    <Typography
      variant="body2Regular"
      sx={{ color: portalTheme.palette.text2 }}
    >
      {label}:
    </Typography>
    <Typography
      variant="body2Regular"
      sx={{
        color: portalTheme.palette.text2,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {value.toFixed(COORD_DECIMALS)}
    </Typography>
  </Stack>
);

const PointConditionCard: FC<PointConditionCardProps> = ({
  pointConditions,
  onRemove,
  disable,
}) => (
  <BaseConditionCard type={DownloadConditionType.POINT} disable={disable}>
    <Stack spacing={1.5} data-testid="point-condition-box">
      {pointConditions.map((condition, index) => {
        const [lon, lat] = condition.point;
        return (
          <Stack
            key={condition.id}
            data-testid={`point-row-${index + 1}`}
            direction="row"
            alignItems="center"
            sx={{
              pl: 1.5,
              pr: 1.25,
              py: 1,
              backgroundColor: "common.white",
              borderRadius: "6px",
              boxShadow: SOFT_SHADOW,
            }}
          >
            <Box
              aria-label={`point ${index + 1}`}
              sx={{
                width: 30,
                height: 30,
                flexShrink: 0,
                display: "grid",
                placeItems: "center",
                borderRadius: "50%",
                border: `1px solid ${portalTheme.palette.primary1}`,
                ...portalTheme.typography.body1Medium,
                color: portalTheme.palette.text1,
              }}
            >
              {index + 1}
            </Box>
            <Stack
              direction="row"
              spacing={2}
              justifyContent="center"
              flexWrap="wrap"
              sx={{ flex: 1, minWidth: 0, pl: 2 }}
            >
              <Coord label="Lat" value={lat} />
              <Coord label="Lon" value={lon} />
            </Stack>
            {onRemove && (
              <IconButton
                data-testid={`remove-point-${index + 1}`}
                aria-label={`remove point ${index + 1}`}
                size="small"
                onClick={() => onRemove(condition)}
                disabled={disable}
              >
                <CloseIcon
                  sx={{ fontSize: 16, color: portalTheme.palette.grey700 }}
                />
              </IconButton>
            )}
          </Stack>
        );
      })}
    </Stack>
  </BaseConditionCard>
);

export default PointConditionCard;
