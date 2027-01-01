export function createTraffic(width: number, height: number, random?: () => number): {
  blocks: Array<{ lane: number; x: number; width: number; height: number; style: number }>;
  lanes: Array<{ y: number; speed: number }>;
  track: number;
};
