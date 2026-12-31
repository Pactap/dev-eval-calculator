import { useEffect, useRef, useMemo } from "react";
import {
  Chart as ChartJS,
  BarController, LineController, DoughnutController, RadarController,
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement,
  Filler, Tooltip, Legend,
} from "chart.js";
import { Boundary } from "../ErrorBoundary.jsx";
import { reportCharts } from "../analyticsCharts.js";
import "./ReportSummary.css";

ChartJS.register(
  BarController, LineController, DoughnutController, RadarController,
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement,
  Filler, Tooltip, Legend,
);

function ChartCanvas({ config, title, caption }) {
  const ref = useRef(null);
  useEffect(() => {
    const font = { family: getComputedStyle(ref.current).fontFamily, size: 12 };
    const { plugins, scales } = config.options;
    if (plugins.legend?.labels) plugins.legend.labels.font = font;
    for (const axis of Object.values(scales || {})) {
      for (const part of [axis.ticks, axis.title, axis.pointLabels]) {
        if (part) part.font = font;
      }
    }
    const chart = new ChartJS(ref.current, config);
    return () => chart.destroy();
  }, [config]);
  return (
    <div className="analytics-card__canvas">
      <canvas ref={ref} role="img" aria-label={`${title}. ${caption}`} />
    </div>
  );
}

const groups = [
  { title: "Score breakdown", note: "The dashed target line shows each sprint’s base. Strengths reflect average reward multipliers.", start: 0, end: 4 },
  { title: "Hours and tickets", note: "Used hours include completed work and collaboration. Efficiency measures tickets marked closed as a share of tickets assigned.", start: 4, end: 7 },
];

export function AnalyticsView({ sprints, sprintResults, insights, theme }) {
  const charts = useMemo(() => reportCharts(sprintResults, sprints, theme === "dark"), [sprintResults, sprints, theme]);

  return (
    <section id="report-charts" className="analytics" aria-label="Performance charts">
      {groups.map(({ title, note, start, end }) => (
        <section className="card report-plots" key={title}>
          <h2>{title}</h2>
          <p>{note}</p>
          <div className="report-plots__grid">
            {charts.slice(start, end).map(({ title, config, empty }, i) => {
              const caption = insights.captions[start + i];
              return (
                <Boundary key={title} label={title}>
                  <figure className={start + i === 4 ? "report-plots__wide" : undefined}>
                    <figcaption>{title}</figcaption>
                    {config ? <>
                      <ChartCanvas config={config} title={title} caption={caption} />
                      <p>{caption}</p>
                    </> : <div className="analytics-card__empty">{empty}</div>}
                  </figure>
                </Boundary>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}
