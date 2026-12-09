import { renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { pageDefault } from "@/components/common/constants";
import useRedirectHome, {
  bindSearchRewriteCancel,
  clearSearchLeave,
  searchLeaveStarted,
} from "@/hooks/useRedirectHome";

const navigate = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
}));

afterEach(() => {
  clearSearchLeave();
  navigate.mockClear();
});

test("leaving search cancels a queued rewrite and blocks a later one", () => {
  const cancel = vi.fn();
  const unbind = bindSearchRewriteCancel(cancel);
  const { result } = renderHook(() => useRedirectHome());

  result.current("AODNSiteLogo");

  expect(cancel).toHaveBeenCalledOnce();
  expect(searchLeaveStarted()).toBe(true);
  expect(navigate).toHaveBeenCalledWith(
    pageDefault.landing,
    expect.objectContaining({
      state: expect.objectContaining({ referer: "AODNSiteLogo" }),
    })
  );
  unbind();
});
