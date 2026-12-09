import { useNavigate } from "react-router-dom";
import { pageDefault } from "../components/common/constants";

// Set on the logo click, before the router commits the leave. A search that
// finishes afterwards must not queue another search-url rewrite.
let searchLeft = false;
let cancelSearchRewrite: (() => void) | null = null;

export const searchLeaveStarted = () => searchLeft;

export const clearSearchLeave = () => {
  searchLeft = false;
};

export const bindSearchRewriteCancel = (cancel: () => void) => {
  cancelSearchRewrite = cancel;
  return () => {
    if (cancelSearchRewrite === cancel) cancelSearchRewrite = null;
  };
};

const leaveSearch = () => {
  searchLeft = true;
  cancelSearchRewrite?.();
};

const useRedirectHome = () => {
  const navigate = useNavigate();

  return (referer: string, fromNavigate: boolean = true) => {
    leaveSearch();
    navigate(pageDefault.landing, {
      state: {
        referer: referer,
        fromNavigate: fromNavigate,
      },
    });
  };
};

export default useRedirectHome;
