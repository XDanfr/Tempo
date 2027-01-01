// Tempo's approved "Make Time" motion study, in the icon's 108 x 108 coordinates.
// Geometry/timing is intentionally independent of Canvas so it can be ported to
// Jetpack Compose (DrawScope + Path.quadraticBezierTo) without reauthoring motion.
export const TEMPO_MOTION_MS = 1600;

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const back = value => {
  const t = clamp(value), strength = 1.15;
  return 1 + (strength + 1) * (t - 1) ** 3 + strength * (t - 1) ** 2;
};
const between = (t, a, b, easing = smooth) => easing((t - a) / (b - a));
const rect = (x, y, w, h, r) => ({ x, y, w, h, r });
const morph = (a, b, t) => rect(mix(a.x, b.x, t), mix(a.y, b.y, t),
  mix(a.w, b.w, t), mix(a.h, b.h, t), mix(a.r, b.r, t));

const KEYFRAMES = [
  [0, rect(39, 39, 30, 30, 11)],
  [.17, rect(33, 43, 42, 22, 11)],
  [.31, rect(45, 30, 18, 48, 9)],
  [.41, rect(47, 30, 14, 48, 5)],
];
const FINAL = {
  left: rect(30, 30, 14, 48, 5),
  middle: rect(47, 30, 14, 21, 5),
  right: rect(64, 30, 14, 34, 5),
  middleLower: rect(47, 55, 14, 23, 5),
  rightLower: rect(64, 68, 14, 10, 5),
};

export function sampleTempoGeometry(time) {
  const t = clamp(time);
  let seed = KEYFRAMES.at(-1)[1];
  if (t <= .41) {
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      const [a, from] = KEYFRAMES[i], [b, to] = KEYFRAMES[i + 1];
      if (t <= b) { seed = morph(from, to, between(t, a, b)); break; }
    }
  }
  const splitLeft = between(t, .41, .65, back);
  const splitRight = between(t, .455, .675, back);
  const left = morph(seed, FINAL.left, splitLeft);
  const middle = morph(seed, rect(47, 30, 14, 48, 5), between(t, .41, .65));
  const right = morph(seed, rect(64, 30, 14, 48, 5), splitRight);

  // Open actual timetable gaps: the upper cells retract as the lower cells grow
  // upward from the original 78-unit baseline. Both cuts finish before bounce.
  const cutMiddle = between(t, .595, .745);
  const cutRight = between(t, .620, .780);
  middle.h = mix(middle.h, FINAL.middle.h, cutMiddle);
  right.h = mix(right.h, FINAL.right.h, cutRight);
  const middleLower = rect(47, 78 - 23 * cutMiddle, 14, 23 * cutMiddle,
    Math.min(5, 23 * cutMiddle / 2));
  const rightLower = rect(64, 78 - 10 * cutRight, 14, 10 * cutRight,
    Math.min(5, 10 * cutRight / 2));
  const growth = between(t, .29, .70);
  const backing = rect(mix(22, 0, growth), mix(22, 0, growth),
    mix(64, 108, growth), mix(64, 108, growth), mix(32, 24, growth));

  // Damped spring, starting only once both gaps are open. Exactly zero at rest.
  const u = Math.min(1, Math.max(0, (t - .780) / .220));
  const spring = t <= .780 || t >= 1 ? 0
    : Math.sin(3.35 * Math.PI * u) * Math.exp(-3.15 * u);
  return {
    backing, left, middle, right, middleLower, rightLower,
    split: t >= .41, cutMiddle, cutRight,
    scaleX: 1 + .065 * spring, scaleY: 1 + .049 * spring,
    offsetY: -2.2 * spring, hueMix: between(t, .620, .780), spring,
  };
}

// Exact quadratic corners of the approved Tempo SVG; Canvas roundRect has
// circular corners and cannot produce a pixel-identical settled icon.
export function drawTempoQuadraticRect(ctx, shape) {
  const { x, y, w, h } = shape;
  if (w <= 0 || h <= 0) return false;
  const r = Math.max(0, Math.min(shape.r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  return true;
}
const hex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
function mixHex(from, to, t) {
  const a = hex(from), b = hex(to);
  return '#' + a.map((v, i) => Math.round(mix(v, b[i], t))
    .toString(16).padStart(2, '0')).join('');
}

export function drawTempoBrand(ctx, time, { fromBackground = '#142718' } = {}) {
  const t = clamp(time), g = sampleTempoGeometry(t);
  // The source M3E contained circle becomes the icon's solid backing as it grows.
  ctx.fillStyle = mixHex(fromBackground, '#142718', between(t, 0, .70));
  if (drawTempoQuadraticRect(ctx, g.backing)) ctx.fill();
  ctx.save();
  ctx.translate(54, 54 + g.offsetY);
  ctx.scale(g.scaleX, g.scaleY);
  ctx.translate(-54, -54);
  ctx.fillStyle = '#79B89D';
  if (g.cutMiddle > 0 && drawTempoQuadraticRect(ctx, g.middleLower)) ctx.fill();
  if (g.cutRight > 0 && drawTempoQuadraticRect(ctx, g.rightLower)) ctx.fill();
  ctx.fillStyle = '#B7F397';
  if (drawTempoQuadraticRect(ctx, g.left)) ctx.fill();
  if (g.split && drawTempoQuadraticRect(ctx, g.middle)) ctx.fill();
  if (g.split && drawTempoQuadraticRect(ctx, g.right)) ctx.fill();
  ctx.restore();
}
