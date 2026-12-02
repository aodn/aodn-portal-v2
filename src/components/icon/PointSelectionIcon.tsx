import { FC } from "react";
import { IconProps } from "./types";

// Pin shape in a 40 x 40 box. The map draws the placed points with it too.
export const POINT_PIN_PATH =
  "M20 3C13.37 3 8 8.3 8 14.85c0 8.63 10.53 20.35 11.07 20.94a1.25 1.25 0 0 0 1.86 0C21.47 35.2 32 23.48 32 14.85 32 8.3 26.63 3 20 3Zm0 16.6a4.75 4.75 0 1 1 0-9.5 4.75 4.75 0 0 1 0 9.5Z";

// Map pin for the point selection tool
export const PointSelectionIcon: FC<IconProps> = ({
  width = 40,
  height = 40,
  color = "currentColor",
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={width}
    height={height}
    viewBox="0 0 40 40"
    fill={color}
    aria-hidden="true"
    focusable="false"
    data-testid="PointSelectionIcon"
  >
    <path fillRule="evenodd" d={POINT_PIN_PATH} />
  </svg>
);
