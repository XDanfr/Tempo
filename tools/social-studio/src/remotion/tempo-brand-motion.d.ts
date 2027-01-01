export const TEMPO_MOTION_MS: number;
export interface TempoRect { x: number; y: number; w: number; h: number; r: number }
export function sampleTempoGeometry(time: number): {
  backing: TempoRect; left: TempoRect; middle: TempoRect; right: TempoRect;
  middleLower: TempoRect; rightLower: TempoRect; split: boolean;
  cutMiddle: number; cutRight: number; scaleX: number; scaleY: number; offsetY: number;
};
