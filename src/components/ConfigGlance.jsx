import { useConfig } from "../configStore.jsx";
import { formatDate, isWeekend, istDate } from "../utils.js";

export function ConfigGlance({ quarterStart, quarterEnd }) {
  const { config } = useConfig();
  const year = istDate(new Date()).slice(0, 4);
  const annual = !quarterStart && !quarterEnd;
  const valid = annual || (quarterStart && quarterEnd && quarterStart <= quarterEnd);
  const inScope = date => annual ? date.startsWith(year + "-") : date >= quarterStart && date <= quarterEnd;
  const company = new Set(config.holidays.filter(inScope));
  const restricted = new Set(config.restrictedHolidayPool.map(h => h.date).filter(inScope));
  const weekdays = [...company].filter(d => !isWeekend(d)).length;
  const options = [...restricted].filter(d => !isWeekend(d) && !company.has(d)).length;
  const dateLabel = d => `${formatDate(d)} ${d.slice(0, 4)}`;
  const w = config.weights || {};
  const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
  const items = [
    ["Planned Hours", pct(w.ph)],
    ["Code Quality", pct(w.cq)],
    ["Efficiency", pct(w.eff)],
    ["Issue Persist", pct(w.ip)],
  ];
  return (
    <section className="card config-glance" aria-label="Active configuration">
      <div className="config-glance__label">Active rules</div>
      <div className="config-glance__items">
        {items.map(([k, v]) => (
          <div key={k} className="config-glance__item">
            <span className="config-glance__k">{k}</span>
            <strong className="config-glance__v">{v}</strong>
          </div>
        ))}
      </div>
      <div className="config-glance__calendar">
        <div className="config-glance__item">
          <span className="config-glance__k">Holiday calendar</span>
          <strong>{!valid ? "Check evaluation dates" : annual ? year : `${dateLabel(quarterStart)} – ${dateLabel(quarterEnd)}`}</strong>
        </div>
        {valid && <>
          <div className="config-glance__item">
            <span className="config-glance__k">Company holidays</span>
            <span><strong className="config-glance__v">{company.size}</strong> · {weekdays} on weekdays</span>
          </div>
          <div className="config-glance__item">
            <span className="config-glance__k">Restricted dates</span>
            <span><strong className="config-glance__v">{restricted.size}</strong> · {options} eligible · 1 per year</span>
          </div>
        </>}
      </div>
    </section>
  );
}
