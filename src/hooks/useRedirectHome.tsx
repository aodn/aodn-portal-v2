import { useNavigate } from "react-router-dom";
import { pageDefault } from "@/components/common/constants";

const useRedirectHome = () => {
  const navigate = useNavigate();

  // search: optional landing page query, e.g. "?featured=imos"
  return (referer: string, fromNavigate: boolean = true, search = "") => {
    navigate(`${pageDefault.landing}${search}`, {
      state: {
        referer: referer,
        fromNavigate: fromNavigate,
      },
    });
  };
};

export default useRedirectHome;
