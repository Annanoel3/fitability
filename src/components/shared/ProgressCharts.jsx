import React from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, BarChart, Bar } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Sizes are in rem so the charts' labels follow the Text size setting.
const TICK = { fontSize: "0.75rem", fill: "hsl(var(--muted-foreground))" };
const TOOLTIP_STYLE = {
  background: "hsl(var(--popover))",
  color: "hsl(var(--popover-foreground))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "0.5rem",
  fontSize: "0.875rem",
};

function NumbersTable({ caption, columns, rows }) {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer py-3 text-sm font-medium text-foreground underline">
        Show these numbers as a table
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left text-foreground">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-border">
              {columns.map(c => <th key={c} scope="col" className="py-2 pr-3 font-semibold">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-border last:border-0">
                {row.map((cell, j) => (
                  j === 0
                    ? <th key={j} scope="row" className="py-2 pr-3 font-medium">{cell}</th>
                    : <td key={j} className="py-2 pr-3">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const show = (n) => (typeof n === "number" ? String(n) : "not logged");

/**
 * The two charts on the Progress page. Each chart has the same facts written out:
 * a sentence that is always on screen, and a table that opens with one tap.
 * The drawings themselves are hidden from screen readers (aria-hidden) and are
 * hidden for everyone when Simplified layout is on (simplified-hide).
 *
 * last7: [{ day, label, fullLabel, count, minutes }] oldest first, always 7 rows
 * trend: [{ day, label, pain?, energy? }] oldest first, up to 14 rows
 */
export default function ProgressCharts({ last7, trend, activitySummary, trendSummary }) {
  const hasActivity = last7.some(d => d.count > 0);

  return (
    <Tabs defaultValue="activity" className="w-full">
      <TabsList className="w-full grid grid-cols-2 h-auto">
        <TabsTrigger value="activity" className="min-h-[2.75rem] whitespace-normal">Activity</TabsTrigger>
        <TabsTrigger value="pain" className="min-h-[2.75rem] whitespace-normal">Pain and energy</TabsTrigger>
      </TabsList>

      <TabsContent value="activity" className="mt-4">
        <section aria-labelledby="activity-chart-heading" className="bg-card rounded-2xl border border-border p-5">
          <h2 id="activity-chart-heading" className="font-heading font-semibold text-foreground mb-2">
            Workout minutes, last 7 days
          </h2>
          <p className="text-sm text-foreground">{activitySummary}</p>
          {hasActivity && (
            <>
              <div className="simplified-hide h-52 mt-4" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={last7}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={TICK} stroke="hsl(var(--border))" />
                    <YAxis tick={TICK} stroke="hsl(var(--border))" allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "hsl(var(--muted))" }} />
                    <Bar dataKey="minutes" fill="hsl(var(--chart-1))" radius={[6, 6, 0, 0]} name="Minutes" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <NumbersTable
                caption="Workouts finished and minutes for each of the last 7 days"
                columns={["Day", "Workouts finished", "Minutes"]}
                rows={last7.map(d => [d.fullLabel, d.count, d.minutes])}
              />
            </>
          )}
        </section>
      </TabsContent>

      <TabsContent value="pain" className="mt-4">
        <section aria-labelledby="pain-chart-heading" className="bg-card rounded-2xl border border-border p-5">
          <h2 id="pain-chart-heading" className="font-heading font-semibold text-foreground mb-2">
            {trend.length > 1 ? `Pain and energy, last ${trend.length} logged days` : "Pain and energy"}
          </h2>
          <p className="text-sm text-foreground">{trendSummary}</p>
          {trend.length > 0 && (
            <>
              {trend.length > 1 && (
                <div className="simplified-hide h-56 mt-4" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="label" tick={TICK} stroke="hsl(var(--border))" />
                      <YAxis domain={[0, 10]} tick={TICK} stroke="hsl(var(--border))" allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "0.75rem" }} />
                      {/* Solid line with round dots = pain. Dashed line with square dots = energy. */}
                      <Line
                        type="monotone" dataKey="pain" name="Pain (solid line)"
                        stroke="hsl(var(--chart-2))" strokeWidth={3} dot={{ r: 3 }} connectNulls isAnimationActive={false}
                      />
                      <Line
                        type="monotone" dataKey="energy" name="Energy (dashed line)"
                        stroke="hsl(var(--chart-1))" strokeWidth={3} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              <NumbersTable
                caption="Pain and energy, each out of 10, for each logged day"
                columns={["Day", "Pain out of 10", "Energy out of 10"]}
                rows={trend.map(d => [d.fullLabel, show(d.pain), show(d.energy)])}
              />
              <p className="text-xs text-muted-foreground mt-2">
                Pain and energy come from your progress logs. On days with only a daily check-in, the check-in is used.
                Its energy answer counts as High 9, Medium 6, Low 3, Exhausted 1. Its pain and mood answer counts as
                Great 0, Good 2, Fair 4, Bad 7, Severe pain 9.
              </p>
            </>
          )}
        </section>
      </TabsContent>
    </Tabs>
  );
}
