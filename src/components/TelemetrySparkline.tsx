import React from 'react';

interface TelemetrySparklineProps {
  values: number[];
  max?: number;
  color?: string;
  height?: number;
}

export const TelemetrySparkline: React.FC<TelemetrySparklineProps> = ({
  values,
  max = 100,
  color = '#10B981',
  height = 28,
}) => {
  const width = 200;
  const safeValues = values.length > 1 ? values : [0, 0];
  const stepX = width / Math.max(1, safeValues.length - 1);

  const points = safeValues
    .map((v, idx) => {
      const clamped = Math.max(0, Math.min(max, v));
      const x = idx * stepX;
      const y = height - (clamped / max) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" style={{ height }}>
      <line
        x1="0"
        y1={height - 1}
        x2={width}
        y2={height - 1}
        stroke="#22262F"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
};
