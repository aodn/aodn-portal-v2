import type { Map as MapboxMap } from "mapbox-gl";
import { POINT_PIN_PATH } from "@/components/icon/PointSelectionIcon";
import { DRAW_SELECTION_SYMBOLOGY } from "../../constants";

// Name of the pin image in the map style
export const POINT_PIN_IMAGE_ID = "aodn-point-pin";

const { POINT } = DRAW_SELECTION_SYMBOLOGY;
// Draw at 2x so the pin stays sharp on high density screens
const PIXEL_RATIO = 2;
// Where the pin sits inside the icon's 40 x 40 box
const PIN_BOX = { x: 8, y: 3, width: 24, height: 33 };
// The hole in the pin head. It is filled white, like the icon on a white tooltip.
const PIN_HOLE = { x: 20, y: 14.85, radius: 4.75 };

// Draw the point tool pin on a canvas, so the map shows the same pin.
// Returns null when canvas is not available, e.g. in unit tests.
export const createPointPinImage = (): ImageData | null => {
  if (typeof Path2D === "undefined") return null;

  // Size of one icon unit in canvas px
  const scale = (POINT.HEIGHT / PIN_BOX.height) * PIXEL_RATIO;
  // Room for the white outline around the pin
  const pad = POINT.STROKE_WIDTH * PIXEL_RATIO;
  const width = Math.ceil(PIN_BOX.width * scale + pad * 2);
  const height = Math.ceil(PIN_BOX.height * scale + pad * 2);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(pad, pad);
  ctx.scale(scale, scale);
  ctx.translate(-PIN_BOX.x, -PIN_BOX.y);
  const pin = new Path2D(POINT_PIN_PATH);

  // The stroke is centred on the edge, so double it to get the outline width
  ctx.lineWidth = (POINT.STROKE_WIDTH * 2 * PIXEL_RATIO) / scale;
  ctx.lineJoin = "round";
  ctx.strokeStyle = POINT.STROKE_COLOR;
  ctx.stroke(pin);

  ctx.fillStyle = POINT.COLOR;
  ctx.fill(pin, "evenodd");

  ctx.beginPath();
  ctx.arc(PIN_HOLE.x, PIN_HOLE.y, PIN_HOLE.radius, 0, Math.PI * 2);
  ctx.fillStyle = POINT.STROKE_COLOR;
  ctx.fill();

  return ctx.getImageData(0, 0, width, height);
};

// Use on the map's "styleimagemissing" event. Mapbox drops all images when the
// base map changes, so the pin is added again when it is needed.
export const addMissingPointPinImage = (map: MapboxMap, id: string): void => {
  if (id !== POINT_PIN_IMAGE_ID || map.hasImage(POINT_PIN_IMAGE_ID)) return;
  const image = createPointPinImage();
  if (image) {
    map.addImage(POINT_PIN_IMAGE_ID, image, { pixelRatio: PIXEL_RATIO });
  }
};
