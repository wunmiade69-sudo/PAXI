/** Presentation only: the server has already selected and credited the prize. */
export function rotationForSegment(start: number, index: number, count: number): number {
  const segmentAngle = 360 / count;
  const targetAngle = 270 - (index * segmentAngle + segmentAngle / 2);
  const delta = ((targetAngle - start) % 360 + 360) % 360;
  return start + 1800 + delta;
}
