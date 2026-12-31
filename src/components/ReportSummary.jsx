import { sprintDigits } from "../utils.js";
import "./ReportSummary.css";

const tone = n => n >= 0.005 ? "report-gain" : n <= -0.005 ? "report-loss" : "";
const points = n => Math.abs(n) < 0.005 ? "0.00" : n.toFixed(2);

function Difference({ value }) {
  return <span className={tone(value)}>{value >= 0.005 && "+"}{points(value)}</span>;
}

function ScoreTrend({ rows }) {
  const values = rows.flatMap(r => [r.total, r.bp]);
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  const y = n => range ? 86 - 50 * (n - low) / range : 61;
  const last = rows.length - 1;
  const x = i => last ? 28 + 210 * i / last : 133;
  const flat = rows.every(r => r.bp === rows[0].bp);
  const target = y(rows[0].bp);
  const labelStep = Math.ceil(last / (rows.some(r => !r.locked) ? 3 : 4)) || 1;
  return (
    <svg viewBox="0 0 266 128" textAnchor="middle" fontSize="12" aria-hidden="true">
      <polyline points={flat ? `6,${target} 260,${target}` : rows.map((r, i) => `${x(i)},${y(r.bp)}`).join(" ")}
        fill="none" stroke="#e2efe6" strokeDasharray="4 4" opacity=".7" />
      <line x1="179" x2="198" y1="8" y2="8" stroke="#e2efe6" strokeDasharray="4 4" />
      <text x="203" y="12" textAnchor="start" fill="#e2efe6" fontSize="12">
        Base {flat && Number(rows[0].bp.toFixed(2))}
      </text>
      {rows.slice(1).map((r, i) => {
        const draft = !r.locked || !rows[i].locked;
        return <line key={r.id} x1={x(i)} x2={x(i + 1)} y1={y(rows[i].total)} y2={y(r.total)}
          stroke={draft ? "#ffd693" : "#adf5cf"} strokeWidth="3" strokeDasharray={draft ? "5 4" : undefined} />;
      })}
      {rows.map((r, i) => {
        const show = i === last || (i % labelStep === 0 && i <= last - labelStep);
        const cy = y(r.total);
        return <g key={r.id}>
          <circle cx={x(i)} cy={cy} r={last > 12 ? 2 : 4} fill={r.locked ? "#adf5cf" : "#ffd693"} stroke="#17432f" />
          {show && <>
            <text x={x(i)} y={cy + (cy > y(r.bp) ? 16 : -9)} fill="white" fontWeight="600"
              paintOrder="stroke" stroke="#17432f" strokeWidth="3">{r.total.toFixed(1)}</text>
            <text x={x(i)} y="122" fill={r.locked ? "#e2efe6" : "#ffd693"}>{r.id}{!r.locked && " open"}</text>
          </>}
        </g>;
      })}
    </svg>
  );
}

export function ReportSummary({ sprints, sprintResults, summary, insights }) {
  const rows = sprints.map(({ number, nickname, locked }, i) => ({
    id: sprintDigits(number), nickname, locked, total: sprintResults[i].total, bp: sprintResults[i].bp,
  }));
  if (!rows.length) return <div className="card analytics-empty">No sprints qualify for this report yet.</div>;

  const { tb: base, ta: earned } = summary;
  const delta = earned - base;
  const locked = rows.filter(r => r.locked).length;
  const open = rows.length - locked;
  const scale = Math.max(0.01, ...insights.drivers.map(d => Math.abs(d.delta)));
  const low = Math.min(0, ...rows.map(r => r.total));
  const span = Math.max(0.01, ...rows.flatMap(r => [r.bp, r.total])) - low;
  const position = n => `${(n - low) * 100 / span}%`;
  return (
    <section className="card report-summary" aria-label="Evaluation summary">
      <div className="report-result">
        <div>
          Points earned / included base
          <div className="report-result__points">{points(earned)} <span>/ {points(base)}</span></div>
          <strong className={tone(delta)}>{tone(delta)
            ? `${points(Math.abs(delta))} points ${delta > 0 ? "above" : "below"} base`
            : base > 0 ? "At base" : "No base allocated"}</strong>
          <small>{locked} locked{open > 0 && ` + ${open} open draft${open > 1 ? "s" : ""}`}
            {base > 0 && ` · ${(100 * earned / base).toFixed(1)}% of base`}</small>
        </div>
        <ScoreTrend rows={rows} />
      </div>

      <div>
        <h2>What shaped the score</h2>
        <p>{insights.explanation}</p>
        <div className="report-drivers">
          {insights.drivers.map(({ label, delta }) => (
            <div key={label}>
              {label}
              <strong className={tone(delta)}><Difference value={delta} /> pts</strong>
              <div className={`report-track ${tone(delta)}`} aria-hidden="true">
                <i style={{ [delta < 0 ? "right" : "left"]: "50%", width: `${Math.abs(delta) * 47 / scale}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="report-comparison">
        <h2>Sprint comparison</h2>
        <table aria-label="Sprint comparison">
          <thead><tr>
            <th>Sprint</th><th className="report-state">Status</th><th className="report-bar">Score vs base</th>
            <th>Base</th><th>Earned</th><th>Difference</th>
          </tr></thead>
          <tbody>
            {rows.map(({ id, nickname, locked, total, bp }) => (
              <tr key={id}>
                <th scope="row">{id} <small>{nickname}</small>
                  <small className="report-mobile-state">{locked ? "Locked" : "Open"}</small>
                </th>
                <td className={`report-state${locked ? "" : " report-open"}`}>{locked ? "Locked" : "Open"}</td>
                <td className="report-bar">
                  <div className="report-track" style={{ "--marker": position(bp) }} aria-hidden="true">
                    <i style={{ left: position(Math.min(0, total)), width: `${Math.abs(total) * 100 / span}%`,
                      background: total < 0 ? "var(--negative)" : "var(--accent)" }} />
                  </div>
                </td>
                <td>{points(bp)}</td><td><b>{points(total)}</b></td><td><Difference value={total - bp} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr>
            <th scope="row">Total</th><td className="report-state" /><td className="report-bar" />
            <td>{points(base)}</td><td>{points(earned)}</td><td><Difference value={delta} /></td>
          </tr></tfoot>
        </table>
        <p>{insights.comparison || insights.growth}</p>
      </div>

      <div className="report-review">
        <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="5" /><path d="M12 12 22 2" />
        </svg>
        <div><h3>What to review</h3><p>{insights.review}</p></div>
      </div>
      <div className="report-outlook">
        {insights.comparison && insights.comparison !== insights.growth &&
          <div><h3>Growth</h3><p>{insights.growth}</p></div>}
        <div><h3>Consistency</h3><p>{insights.consistency}</p></div>
        <div><h3>Quarter target</h3><p>{insights.recovery}</p></div>
        <div><h3>Estimated finish</h3><p>{insights.forecast}</p></div>
      </div>
    </section>
  );
}
