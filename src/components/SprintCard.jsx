import { useState } from "react";
import { formatDate, addDaysISO, isWeekend, countWeekends, sprintDigits } from "../utils.js";
import { useConfig } from "../configStore.jsx";
import { Pill } from "./Pill.jsx";
import { MetricSection } from "./MetricSection.jsx";
import { ScoreTable } from "./ScoreTable.jsx";

export function SprintCard({
  index, sprint, sprintWithWD, result, isLocked, exceedsQuarter,
  quarterLocked, quarterStart, quarterEnd, dailyRate, restrictedHolidayPool = [], rhWritable = false, rhBusy = false, reversed,
  onUpdate, onSetRestrictedHoliday, onToggleLock, onRemove, canRemove, overlap, scoringError,
}) {
  const { config, unlocked } = useConfig();
  const { weights, codeQualityOptions } = config;
  const holidays = isLocked ? sprintWithWD.sprintHolidays : config.holidays || [];
  const holidayNames = config.holidayNames || {};

  const METRIC_CONFIGS = [
    { key: "ph", icon: "PH", title: "Planned Hours", weightLabel: `${(weights.ph * 100).toFixed(0)}%`, tipText: "(Completed hours + Collaboration hours) / Allotted hours, in this Sprint. Rework excluded; capped at 100%." },
    { key: "cq", icon: "CQ", title: "Code Quality", weightLabel: `${(weights.cq * 100).toFixed(0)}%`, tipText: "Team-lead grade for this Sprint, cross-checked against the CQI." },
    { key: "eff", icon: "EF", title: "Efficiency", weightLabel: `${(weights.eff * 100).toFixed(0)}%`, tipText: "Tickets Marked Closed (by Developer) / Tickets Assigned, in this Sprint. Zero Assigned = no credit." },
    { key: "ip", icon: "IP", title: "Issue Persists", weightLabel: `${(weights.ip * 100).toFixed(0)}%`, tipText: "Tickets Reopened / Tickets Marked Closed (the same Marked-Closed value as Efficiency), in this Sprint. Tickets are Reopened by Quality Assurance on grounds such as failed acceptance criteria, regression bugs, unmet technical standards or environment errors (not limited to) — on QA's own evaluation or on the recommendation of Product Management, the Engineering Team Lead, or the Engineering Manager on similar grounds. Reopens counted here may be tickets Marked Closed in this or an earlier Sprint that QA has since tested and reopened. Each reopen counted separately. Zero Marked Closed = worst band." },
  ];

  const s = sprint;
  const [digits, setDigits] = useState(null);
  const number = sprintDigits(s.number);
  const finishNumber = (value) => {
    setDigits(null);
    if (value && Number(value) !== s.number) onUpdate("number", Number(value));
  };
  const sw = sprintWithWD;
  const r = result;
  const hasInput = r.wdTotal > 0;

  // Restricted-holiday options: admin-declared pool entries that fall on a working
  // day this sprint actually owns (shared-boundary start day excluded, and never a
  // company holiday — that day is already off, so it can't also be availed).
  const rhEffMin = sw.sharesStartBoundary ? addDaysISO(s.startDate, 1) : s.startDate;
  const rhOptions = (restrictedHolidayPool || [])
    .filter(e => e && !isWeekend(e.date) && !holidays.includes(e.date) && s.startDate && s.endDate && e.date >= rhEffMin && e.date <= s.endDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  const availedRh = (restrictedHolidayPool || []).find(e => e && e.date === s.restrictedHoliday) || null;

  // Non-working days inside this sprint's counted window — explains why productive
  // days are fewer than the calendar span (weekends + company holidays + any RH).
  const hasDates = Boolean(s.startDate && s.endDate);
  const sprintCompanyHolidays = hasDates
    ? holidays.filter(d => d >= rhEffMin && d <= s.endDate && d !== s.restrictedHoliday).sort()
    : [];
  const weekendDays = hasDates ? countWeekends(rhEffMin, s.endDate) : 0;

  let cardClass = "card sprint-card";
  if (exceedsQuarter) cardClass += " sprint-card--exceeds";
  else if (isLocked) cardClass += " sprint-card--locked";

  const numberField = (label, field) => (
    <label className="metric__input-field">
      <span className="label">{label}</span>
      <input type="number" min="0" step={field.endsWith("Hours") ? "any" : 1} placeholder="0"
        value={s[field]} disabled={isLocked} className={`input${isLocked ? " input--disabled" : ""}`}
        onChange={e => onUpdate(field, e.target.value)} />
    </label>
  );

  const renderMetricContent = (key) => {
    switch (key) {
      case "ph":
        return {
          children: (
            <div className="metric__inputs">
              {numberField("Completed", "completedHours")}
              {numberField("Collab", "collaborationHours")}
            </div>
          ),
          resultDisplay: hasInput ? (
            <div className="metric__result">
              <span>{r.phPct.toFixed(1)}%</span>
              <span className="metric__arrow">{"->"}</span>
              <span>{r.phB.label}</span>
              <Pill value={r.phB.multiplier} />
            </div>
          ) : null,
        };
      case "cq":
        return {
          children: (
            <div className="metric__inputs metric__inputs--quality">
              {codeQualityOptions.map(opt => (
                <button key={opt.label} disabled={isLocked} aria-pressed={s.codeQuality === opt.label}
                  className={`cq-btn${s.codeQuality === opt.label ? " cq-btn--active" : ""}${isLocked ? " cq-btn--disabled" : ""}`}
                  onClick={() => onUpdate("codeQuality", opt.label)}>
                  {opt.label}
                </button>
              ))}
            </div>
          ),
          resultDisplay: hasInput ? (
            <div className="metric__result">
              <span>{r.cqO.label}</span>
              <Pill value={r.cqO.multiplier} />
            </div>
          ) : null,
        };
      case "eff":
        return {
          children: (
            <div className="metric__inputs">
              {numberField("Tickets Assigned", "assignedTickets")}
              {numberField("Tickets Marked Closed", "closedTickets")}
            </div>
          ),
          resultDisplay: hasInput ? (
            <div className={`metric__result${r.noAssigned ? " metric__result--error" : ""}`}>
              {r.noAssigned
                ? <><span className="metric__emphasis">No tickets assigned</span><Pill value={r.effB.multiplier} /></>
                : <><span>{r.closed}/{r.assigned} = {r.effPct.toFixed(1)}%</span><span className="metric__arrow">{"->"}</span><span>{r.effB.label}</span><Pill value={r.effB.multiplier} /></>}
            </div>
          ) : null,
        };
      case "ip":
        return {
          children: (
            <div className="metric__inputs">
              {numberField("Tickets Reopened", "reopenedTickets")}
              {numberField("Tickets Marked Closed", "closedTickets")}
            </div>
          ),
          resultDisplay: hasInput ? (
            <div className={`metric__result${r.zeroClosed ? " metric__result--error" : ""}`}>
              {r.zeroClosed
                ? <><span className="metric__emphasis">Zero Marked Closed - worst band</span><Pill value={r.ipB.multiplier} /></>
                : <><span>{r.reop}/{r.closed} = {r.ipPct.toFixed(1)}%</span><span className="metric__arrow">{"->"}</span><span>{r.ipB.label}</span><Pill value={r.ipB.multiplier} /></>}
            </div>
          ) : null,
        };
      default:
        return { children: null, resultDisplay: null };
    }
  };

  return (
    <article className={cardClass}>
      <div className="sprint-card__header">
        <div className="sprint-card__identity">
          <div className="sprint-card__title-block">
            <div className="sprint-card__name-row">
              <label className="sprint-card__name">
                Sprint
                <input className="sprint-card__number" aria-label={`Sprint number, row ${index + 1}`}
                  type="text" inputMode="numeric" pattern="[0-9]{1,3}" value={digits ?? number}
                  title={index === 0 ? "Renumbers the following unlocked sprints" : "Enter 1 to 3 digits"}
                  disabled={isLocked} onFocus={e => e.target.select()}
                  onChange={e => {
                    const value = e.target.value;
                    if (!/^\d{0,3}$/.test(value)) return;
                    if (value.length === 3) finishNumber(value);
                    else setDigits(value);
                  }}
                  onBlur={() => finishNumber(digits)}
                  onKeyDown={e => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setDigits(null);
                  }} />
              </label>
              {s.draft && !isLocked && <span className="sprint-card__draft-badge">Draft</span>}
            </div>
            {(!isLocked || s.nickname) && (
              <input type="text" className="sprint-card__nickname" aria-label={`Sprint ${number} nickname`}
                placeholder="Add nickname (optional)" value={s.nickname} disabled={isLocked}
                onChange={e => onUpdate("nickname", e.target.value)} />
            )}
            {isLocked && <span className="sprint-card__meta">Locked sprint</span>}
          </div>
        </div>
        <div className="sprint-card__actions">
          <button className="btn btn--sm" disabled={rhBusy || (!isLocked && (reversed || r.missingGrade || !!overlap || !!scoringError))} onClick={onToggleLock}>{isLocked ? "Unlock" : "Lock"}</button>
          {canRemove && <button className="btn btn--sm btn--danger" disabled={rhBusy} onClick={onRemove}>Remove</button>}
        </div>
      </div>

      {overlap && <div className="sprint-card__warning" role="alert">{overlap}</div>}
      {reversed && (
        <div className="sprint-card__warning" role="alert">Sprint start date is after the end date.</div>
      )}
      {r.missingGrade && (
        <div className="sprint-card__warning" role="alert">
          Select a Code Quality grade before locking or exporting. Until then, Code Quality earns zero points.
        </div>
      )}
      {exceedsQuarter && (
        <div className="sprint-card__warning">
          Sprint end date ({formatDate(s.endDate)}) exceeds quarter end ({formatDate(quarterEnd)}). Adjust the end date.
        </div>
      )}

      <div className="sprint-card__dates">
        <div className="sprint-card__date-field">
          <label className="label" htmlFor={`sprint-${s.id}-startDate`}>Start date</label>
          <input id={`sprint-${s.id}-startDate`} type="date" value={s.startDate} disabled={isLocked || rhBusy}
            min={quarterLocked ? quarterStart : undefined} max={quarterLocked ? quarterEnd : undefined}
            className={`input${isLocked ? " input--disabled" : ""}`}
            onChange={e => onUpdate("startDate", e.target.value)} />
        </div>
        <div className="sprint-card__date-field">
          <label className="label" htmlFor={`sprint-${s.id}-endDate`}>End date</label>
          <input id={`sprint-${s.id}-endDate`} type="date" value={s.endDate} disabled={isLocked || rhBusy}
            min={s.startDate || (quarterLocked ? quarterStart : undefined)} max={quarterLocked ? quarterEnd : undefined}
            className={`input${isLocked ? " input--disabled" : ""}`}
            onChange={e => onUpdate("endDate", e.target.value)} />
        </div>
        <div className="sprint-card__stat-field">
          <span className="label">{r.leaks ? "Total days" : "Work days"}</span>
          <div className="input input--green">{sw.workingDays || "-"}</div>
        </div>
        {r.leaks && (
          <div className="sprint-card__stat-field">
            <span className="label">In-quarter</span>
            <div className="input input--green">{r.wdInQuarter}</div>
          </div>
        )}
        <div className="sprint-card__stat-field">
          <span className="label">Base pts</span>
          <div className="input input--display">{r.bp.toFixed(2)}</div>
        </div>
        <div className="sprint-card__stat-field">
          <span className="label">Allotted hrs</span>
          <div className="input input--display">{r.ah.toFixed(0)}</div>
        </div>
      </div>

      {r.leaks && (
        <div className="sprint-card__leak-note">
          Sprint spans quarter boundary — {r.wdInQuarter} of {r.wdTotal} productive days counted toward this quarter's base points. Metrics use the full sprint.
        </div>
      )}

      {sw.sharesStartBoundary && !isLocked && (
        <div className="sprint-card__leak-note">
          Shares its start date ({formatDate(s.startDate)}) with the previous sprint — that day is counted in the previous sprint, so it's excluded from this sprint's productive days.
        </div>
      )}

      {hasDates && (weekendDays > 0 || sprintCompanyHolidays.length > 0 || s.restrictedHoliday) && (
        <div className="sprint-card__nonworking">
          <div className="sprint-card__nonworking-head">
            <span className="sprint-card__nonworking-title">Non-working days in this sprint</span>
            <span className="sprint-card__nonworking-counts">
              <span>Weekends <strong>{weekendDays}</strong></span>
              <span>Company <strong>{sprintCompanyHolidays.filter(d => !isWeekend(d)).length}</strong></span>
              <span>Restricted <strong>{s.restrictedHoliday ? 1 : 0}</strong></span>
            </span>
          </div>
          {(sprintCompanyHolidays.length > 0 || s.restrictedHoliday) && (
            <div className="sprint-card__nonworking-chips">
              {sprintCompanyHolidays.map(d => (
                <span key={d} className={`nw-chip${isWeekend(d) ? " nw-chip--muted" : ""}`}>
                  {holidayNames[d] || "Holiday"} · {formatDate(d)}{isWeekend(d) ? " · weekend" : ""}
                </span>
              ))}
              {s.restrictedHoliday && (
                <span className="nw-chip nw-chip--accent">
                  {(availedRh && availedRh.label) || "Restricted holiday"} · {formatDate(s.restrictedHoliday)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {unlocked && !isLocked && s.startDate && s.endDate && (
        <div className="sprint-card__rh">
          <div className="sprint-card__rh-field">
            <label className="label" htmlFor={`sprint-${s.id}-rh`}>Restricted holiday <span className="sprint-card__rh-opt">optional · 1 / year</span></label>
            <select id={`sprint-${s.id}-rh`} className="input" value={s.restrictedHoliday || ""}
              disabled={rhBusy || !rhWritable || (rhOptions.length === 0 && !s.restrictedHoliday)}
              onChange={e => onSetRestrictedHoliday(e.target.value)}>
              <option value="">None</option>
              {rhOptions.map(e => (
                <option key={e.date} value={e.date}>{e.label} · {formatDate(e.date)}</option>
              ))}
              {s.restrictedHoliday && !rhOptions.some(o => o.date === s.restrictedHoliday) && (
                <option value={s.restrictedHoliday}>{(availedRh && availedRh.label) || "Availed"} · {formatDate(s.restrictedHoliday)}</option>
              )}
            </select>
          </div>
          <p className="sprint-card__rh-note">
            {!rhWritable && !s.restrictedHoliday
              ? "Select an active developer to record a restricted holiday."
              : s.restrictedHoliday
                ? `${availedRh ? availedRh.label + " — " : ""}excluded from this sprint's productive hours. Pro-rata, so it lowers the target proportionally, not the developer's score.`
                : rhOptions.length
                  ? "If the developer availed an optional (restricted) holiday this sprint, pick it from the declared list. One per calendar year, independent of other developers."
                  : "No declared restricted holidays fall in this sprint. Admins declare them in the Holiday calendar."}
          </p>
        </div>
      )}

      {isLocked && s.restrictedHoliday && (
        <div className="sprint-card__leak-note">
          Restricted holiday{availedRh ? ` (${availedRh.label})` : ""} on {formatDate(s.restrictedHoliday)} — excluded from this sprint's productive days (non-punitive).
        </div>
      )}

      <div className="metric-grid">
        {METRIC_CONFIGS.map(cfg => {
          const { children, resultDisplay } = renderMetricContent(cfg.key);
          return (
            <MetricSection key={cfg.key} icon={cfg.icon} title={cfg.title}
              weightLabel={cfg.weightLabel} tipText={cfg.tipText}
              hasInputs={true}>
              {children}
              {resultDisplay}
            </MetricSection>
          );
        })}
      </div>

      {hasInput && <ScoreTable result={r} dailyRate={dailyRate} />}
    </article>
  );
}
