import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";

const OPTION_COLORS = ["#2A6FDB", "#C13A3A", "#1B8A5A", "#B9791A"];

export interface ResponseDistributionChartProps {
  data: { label: string; count: number }[];
  height?: number;
}

export function ResponseDistributionChart({ data, height = 180 }: ResponseDistributionChartProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--parakh-text-muted)" }} axisLine={false} tickLine={false} />
        <YAxis hide />
        <Bar dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={420}>
          {data.map((entry, index) => (
            <Cell key={entry.label} fill={OPTION_COLORS[index % OPTION_COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
