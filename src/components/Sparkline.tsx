export function Sparkline({ values, positive }: { values: number[]; positive?: boolean }) {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 120 42" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 120;
      const y = 38 - ((value - min) / span) * 32;
      return `${x},${y}`;
    })
    .join(" ");
  const up = positive ?? values[values.length - 1] >= values[0];
  return (
    <svg className="spark" viewBox="0 0 120 42" preserveAspectRatio="none" aria-hidden>
      <polyline fill="none" stroke={up ? "#3ecf8e" : "#ef6d76"} strokeWidth="2" points={points} />
    </svg>
  );
}

export function PriceChart({ points }: { points: Array<{ t: number; close: number }> }) {
  if (points.length < 2) return null;
  const values = points.map((point) => point.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 640;
      const y = 220 - ((value - min) / span) * 190;
      return `${index === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg className="chart" viewBox="0 0 640 240" preserveAspectRatio="none">
      <path d={d} fill="none" stroke={up ? "#3ecf8e" : "#ef6d76"} strokeWidth="2.5" />
    </svg>
  );
}
