/**
 * Where the camera should look and how far back it should sit so the whole
 * sculpture fits, given its current size. Pure, so the maths is testable.
 */
export interface Framing {
  /** Height of the orbit target (the sculpture's vertical middle). */
  readonly targetY: number;
  /** Distance from the target that fits the form in view. */
  readonly distance: number;
}

/**
 * @param height    sculpture height
 * @param extent    largest radius from the axis
 * @param fovDeg    vertical field of view of the camera
 * @param aspect    viewport width / height
 * @param freeWidth  fraction (0..1] of the viewport width not covered by panels
 * @param freeHeight fraction (0..1] of the viewport height not covered by panels
 */
export function frameSculpture(
  height: number,
  extent: number,
  fovDeg: number,
  aspect: number,
  freeWidth = 1,
  freeHeight = 1,
): Framing {
  // Never frame smaller than a small "empty stage", so the first rings don't
  // fill the screen and the camera doesn't rush in and out.
  const h = Math.max(height, 1.6);
  const r = Math.max(extent, 1.1);
  const radius = Math.hypot(h / 2, r) * 1.25;
  const vFov = (fovDeg * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.1));
  const fitV = radius / Math.sin(vFov / 2);
  const fitH = radius / Math.sin(hFov / 2);
  return { targetY: height / 2, distance: Math.max(fitV / freeHeight, fitH / freeWidth) };
}
