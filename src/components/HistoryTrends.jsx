import { useState } from "react";
import { approvedSprints, comparePeriods, historyPeriods } from "../history.js";
import { addDaysISO, sprintDigits } from "../utils.js";
import "./HistoryTrends.css";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format;
const percent = value => value == null ? "Unavailable" : number(value) + "%";
const points = ({ earned, allocated }) => number(earned) + " / " + number(allocated);
const dates = ({ quarterStart, quarterEnd }) => quarterStart + " – " + quarterEnd;

function Breakdown({ data }) {
  return <details className="trends__breakdown">
    <summary>Metric breakdown</summary>
    <dl>
      {data.contributions.map(metric => <div key={metric.label}>
        <dt>{metric.label}</dt><dd>{points(metric)} pts</dd>
      </div>)}
    </dl>
    <div>Hours used / available · {number(data.used)} / {number(data.capacity)} ({percent(data.utilization)})</div>
    <div>Closed / assigned · {data.closed} / {data.assigned} ({percent(data.closure)})</div>
    <div>Reopen events / closures · {data.reopened} / {data.closed} ({percent(data.reopen)})</div>
    <div>Grades · {[...data.grades].map(([grade, n]) => grade + " × " + n).join(", ") || "None measured"}</div>
    <p>Scoring caps hours at 100%. Rates above show measured values.</p>
    {data.excluded > 0 && <p>Hours, tickets and grades exclude {data.excluded} cross-period sprint(s).
      Points include their prorated share.</p>}
  </details>;
}

function Score({ score, min, max }) {
  const position = value => 100 * (value - min) / (max - min) + "%";
  return <td><strong>{percent(score)}</strong>
    {score != null && <div className="trends__track" aria-hidden="true">
      <span style={{ left: position(Math.min(0, score)), width: 100 * Math.abs(score) / (max - min) + "%",
        background: score < 0 ? "var(--negative)" : "var(--accent)" }} />
      <i style={{ left: position(100) }} />
    </div>}
  </td>;
}

function PeriodTable({ periods, sprints, onView }) {
  const rows = periods.map(p => ({ ...p, data: comparePeriods([p]).combined }));
  const values = rows.map(r => r.data?.attainment ?? 0);
  values.push(...sprints.map(s => s.attainment ?? 0));
  const min = Math.min(0, ...values), max = Math.max(100, ...values);
  return <div className="trends__scroll" role="region" tabIndex={0} aria-label="Official results by date">
    <table aria-label="Attainment by evaluation period">
      <thead><tr>
        <th>Evaluation period</th><th>Attainment</th><th>Earned / allocated</th>
        <th>Eligible days</th><th>Source</th>
      </tr></thead>
      <tbody>{rows.map(({ id, plan, status, snapshot, sources, data }, index) => {
        const last = rows[index - 1]?.plan.quarterEnd;
        const gap = last && addDaysISO(last, 1) < plan.quarterStart;
        const score = data?.attainment;
        return <tr key={id}>
          <th scope="row">
            {gap && <small>Gap since {last}</small>}
            <strong>{plan.quarterLabel}</strong>
            <div>{dates(plan)}</div>
            {data && <Breakdown data={data} />}
          </th>
          {!data ? <td colSpan={4}>{snapshot ? "No allocation" : status}</td> : <>
            <Score score={score} min={min} max={max} />
            <td>{points(data)}<div>Target {number(plan.quarterBase)}</div></td>
            <td>{snapshot.summary.tw} / {snapshot.eligibleDates.length}
              <div>{snapshot.sprintResults.filter(r => r.bp > 0).length} sprint(s)</div>
            </td>
            <td>
              {status === "Needs review" && <strong>{status}</strong>}
              {sources.map(({ id, version, snapshot: source }) => {
                const label = (source.scope === "full" ? "Full" : "Sprint " + sprintDigits(source.sprints[0].number)) + " v" + version;
                return <button key={id} type="button" className="btn btn--xs" aria-label={`View ${label} · ${dates(plan)}`}
                  onClick={() => onView(id)}>{label}</button>;
              })}
            </td>
          </>}
        </tr>;
      })}</tbody>
    </table>
    {sprints.length > 0 && <details>
      <summary>Approved sprints · {sprints.length}</summary>
      <p>Separate from confirmed period totals. The line marks 100% of each sprint’s allocation.</p>
      <table aria-label="Approved sprint attainment">
        <thead><tr><th>Sprint dates</th><th>Attainment</th><th>Source</th></tr></thead>
        <tbody>{sprints.map(({ id, sprint, version, attainment }) => <tr key={id}>
          <th scope="row">{sprint.startDate} – {sprint.endDate}</th>
          <Score score={attainment} min={min} max={max} />
          <td><button type="button" className="btn btn--xs" onClick={() => onView(id)}
            aria-label={`View sprint ${sprint.number} v${version} from ${sprint.startDate}`}>
            Sprint {sprintDigits(sprint.number)} v{version}
          </button></td>
        </tr>)}</tbody>
      </table>
    </details>}
  </div>;
}

export function HistoryTrends({ history, onView }) {
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [pair, setPair] = useState(false);
  const all = historyPeriods(history);
  if (!all.length) return <p>No official result</p>;
  const confirmed = all.filter(p => p.snapshot);
  const start = from || confirmed.at(-4)?.id || all[0].id;
  const end = through || all.at(-1).id;
  const periods = all.filter(p => pair ? p.id === start || p.id === end : p.id >= start && p.id <= end);
  const { count, combined, differences, change } = comparePeriods(periods);
  const options = all.map(p => <option key={p.id} value={p.id}>{p.plan.quarterLabel} · {dates(p.plan)}</option>);
  return <section className="trends" aria-label="Official performance">
    <h3>Official performance</h3>
    {all.length > 1 && <div className="trends__filters">
      <label>From<select className="input" value={start} onChange={e => {
        setFrom(e.target.value);
        if (e.target.value > end) setThrough("");
      }}>{options}</select></label>
      <label>Through<select className="input" value={end} onChange={e => {
        setThrough(e.target.value);
        if (e.target.value < start) setFrom(all[0].id);
      }}>{options}</select></label>
      {all.length > 2 && <label><input type="checkbox" checked={pair} onChange={e => setPair(e.target.checked)} />
        Compare endpoints only</label>}
    </div>}
    <div aria-live="polite">
      {!count ? "No official result" : count === 1 ? "One confirmed period sets a baseline." : combined ?
        <><strong>{percent(combined.attainment)} combined</strong> · {points(combined)} points across {count} confirmed periods.
          {" "}Change between the last two shown with results · {change > 0 ? "+" : ""}{number(change)} percentage points.
          <Breakdown data={combined} /></> :
        <p>{count} confirmed periods. Results shown separately because these differ · {differences.join(", ")}.</p>}
    </div>
    {count > 0 && <p>Attainment is earned points divided by allocated points. The line marks 100%.</p>}
    <PeriodTable periods={periods} sprints={approvedSprints(history, periods)} onView={onView} />
  </section>;
}
