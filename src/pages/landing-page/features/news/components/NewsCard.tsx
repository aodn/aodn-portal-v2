import { FC } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, CardMedia, Typography, alpha } from "@mui/material";
import EastIcon from "@mui/icons-material/East";
import { portalTheme } from "@/styles";
import {
  NewsCardData,
  getFeaturedSectionSearch,
} from "@/pages/landing-page/features/news/constants";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { pageReferer } from "@/components/common/constants";

interface NewsCardProps {
  news: NewsCardData;
  // The dataset's status; no label is shown when it is unknown
  status?: DatasetStatus;
}

const STATUS_LABEL: Record<DatasetStatus, string> = {
  [DatasetStatus.ONGOING]: "Ongoing",
  [DatasetStatus.COMPLETED]: "Completed",
};

const NewsCard: FC<NewsCardProps> = ({ news, status }) => {
  const white = portalTheme.palette.common.white;
  // "Back to Home" on the detail page uses this to return to this tab
  const linkState = {
    referer: pageReferer.LANDING_PAGE_REFERER,
    landingSearch: getFeaturedSectionSearch(news.tab),
  };
  return (
    <Box
      sx={{
        height: "100%",
        overflow: "hidden",
        borderRadius: 1,
        bgcolor: alpha(white, 0.04),
        minHeight: 252,
        border: `1px solid ${alpha(white, 0.14)}`,
        display: "flex",
        flexDirection: "column",
        color: white,
        transition: portalTheme.transitions.create(
          ["background-color", "border-color"],
          { duration: portalTheme.transitions.duration.short }
        ),
        "&:focus-within": {
          bgcolor: alpha(white, 0.1),
          borderColor: alpha(white, 0.3),
        },
        "@media (hover: hover)": {
          "&:hover": {
            bgcolor: alpha(white, 0.1),
            borderColor: alpha(white, 0.3),
          },
        },
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
      }}
    >
      <Box
        component={RouterLink}
        to={news.link}
        state={linkState}
        aria-label={news.title}
        sx={{ position: "relative", display: "block" }}
      >
        <CardMedia
          component="img"
          image={news.image}
          srcSet={news.imageSrcSet}
          sizes="(min-width: 900px) 33vw, (min-width: 600px) 50vw, 100vw"
          alt={news.title}
          loading="lazy"
          decoding="async"
          data-testid={`news-card-${news.id}`}
          sx={{ aspectRatio: "1.9", objectFit: "cover" }}
        />
        {status && (
          <Typography
            component="span"
            sx={{
              position: "absolute",
              top: 14,
              right: 13,
              px: 1.5,
              pt: 0,
              pb: "3px",
              minWidth: 77,
              height: 28,
              boxSizing: "border-box",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "999px",
              bgcolor: "rgba(14, 30, 42, 0.82)",
              color: "#EAF3F8",
              fontFamily: portalTheme.typography.body2Regular.fontFamily,
              fontSize: 14,
              fontWeight: 400,
              lineHeight: "18px",
              zIndex: 1,
            }}
          >
            {STATUS_LABEL[status]}
          </Typography>
        )}
      </Box>
      <Box
        sx={{
          p: "20px 20px 24px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexGrow: 1,
        }}
      >
        <Typography
          component="h4"
          variant="subtitle1"
          sx={{
            mb: "11px",
            fontFamily: portalTheme.typography.heading3.fontFamily,
            fontSize: 20,
            lineHeight: "26px",
            fontWeight: 500,
            color: white,
          }}
        >
          {news.title}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "#C2D3DE",
            fontSize: 14,
            lineHeight: "22px",
            alignSelf: "stretch",
          }}
        >
          {news.description}
        </Typography>
        <Button
          component={RouterLink}
          to={news.link}
          state={linkState}
          endIcon={<EastIcon />}
          sx={{
            alignSelf: "flex-end",
            mt: "auto",
            color: portalTheme.palette.primary6,
            fontSize: portalTheme.typography.title2Regular.fontSize,
            fontWeight: 400,
            lineHeight: "24px",
            "& .MuiButton-endIcon svg": { fontSize: 18 },
            textTransform: "none",
            px: 0,
          }}
        >
          Read more
        </Button>
      </Box>
    </Box>
  );
};

export default NewsCard;
