import { useMemo } from "react";
import { generateQrMatrix } from "../export/qrCode";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
  label?: string;
}

export function QrCodeSvg({
  value,
  size = 132,
  darkColor = "#111613",
  lightColor = "#ffffff",
  label,
}: QrCodeSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const quiet = 2;
  const total = matrix.length + quiet * 2;

  const rects: string[] = [];
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label ?? value}
      shapeRendering="crispEdges"
      style={{ display: "block", borderRadius: 16 }}
    >
      <rect x={0} y={0} width={total} height={total} fill={lightColor} />
      <path d={rects.join("")} fill={darkColor} />
    </svg>
  );
}
