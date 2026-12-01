import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import PointConditionCard from "@/pages/detail-page/features/download/subset-conditions/PointConditionCard";
import { PointCondition } from "@/pages/detail-page/context/DownloadDefinitions";

// BaseConditionCard owns layout and expand state. It is not under test here.
vi.mock(
  "@/pages/detail-page/features/download/subset-conditions/BaseConditionCard",
  () => ({
    default: ({ children }: any) => <div>{children}</div>,
  })
);

describe("PointConditionCard", () => {
  const points = [
    new PointCondition("point-a", [151.21234, -33.86789]),
    new PointCondition("point-b", [147.3, -42.9]),
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows each point as lat and lon with 4 decimals", () => {
    render(<PointConditionCard pointConditions={points} />);

    const first = within(screen.getByTestId("point-row-1"));
    expect(first.getByText("-33.8679")).toBeInTheDocument();
    expect(first.getByText("151.2123")).toBeInTheDocument();
    expect(screen.getByTestId("point-row-2")).toBeInTheDocument();
  });

  it("removes the clicked point", () => {
    const onRemove = vi.fn();
    render(<PointConditionCard pointConditions={points} onRemove={onRemove} />);

    userEvent.click(screen.getByTestId("remove-point-2"));

    return waitFor(() => {
      expect(onRemove).toHaveBeenCalledExactlyOnceWith(points[1]);
    });
  });

  it("has no remove button without onRemove", () => {
    render(<PointConditionCard pointConditions={points} />);

    expect(screen.queryByTestId("remove-point-1")).not.toBeInTheDocument();
  });
});
