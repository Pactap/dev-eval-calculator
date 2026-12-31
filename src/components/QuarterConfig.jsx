import { useState } from "react";
import { formatDate, fyQuarterOptions } from "../utils.js";
import { isPositiveNumber } from "../scoring.js";

const QUARTER_OPTIONS = fyQuarterOptions(2026, 6); // FY2026-27 → FY2031-32

export function QuarterConfig({
  quarterStart, quarterEnd, quarterBase, dailyCapacity, quarterLabel, extended, scoringError,
  quarterLocked, rhBusy, totalWorkingDays, dailyRate, sprintCount,
  holidays = [], attempted,
  onChangeStart, onChangeEnd, onChangeBase, onChangeCapacity, onChangeQuarterLabel, onInvalidAttempt, onToggleLock,
}) {
  const canLock = quarterStart && quarterEnd && quarterLabel && !scoringError;

  // Required-field red is shown only after the field is touched or a lock/export was
  // attempted — never on an untouched field at load.
  const [touched, setTouched] = useState({});
  const touch = (k) => setTouched(t => ({ ...t, [k]: true }));
  const invCls = (k, empty) => (empty && (touched[k] || attempted) && !quarterLocked ? " input--invalid" : "");
  const lockedCls = quarterLocked ? " input--disabled" : "";

  // Company holidays that actually fall inside the evaluation period (informational).
  const holidaysInQuarter = quarterStart && quarterEnd
    ? holidays.filter(d => d >= quarterStart && d <= quarterEnd).length
    : 0;

  // Cross-field data conflicts (always worth showing once they occur). Missing required
  // fields are handled by the per-field red state, not this list.
  const issues = [];
  if (scoringError) issues.push(scoringError);
  if (quarterStart && quarterEnd && quarterStart > quarterEnd) {
    issues.push("Evaluation start date is after the end date.");
  }
  if (quarterStart && quarterEnd && quarterStart <= quarterEnd && !scoringError && totalWorkingDays === 0) {
    issues.push("No productive days in this range (all weekends/holidays).");
  }

  return (
    <div className={`card quarter-config${quarterLocked ? " quarter-config--locked" : ""}`}>
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Quarter · {quarterLocked ? "Locked" : "Open"}</div>
          <h2>Evaluation Period</h2>
        </div>
        <button
          className={`btn${quarterLocked ? " btn--primary" : ""}`}
          disabled={rhBusy}
          onClick={() => {
            if (quarterLocked) { onToggleLock(); return; }
            if (!canLock) { onInvalidAttempt?.(); return; } // reveal missing required fields
            onToggleLock();
          }}
        >
          {quarterLocked ? "Unlock" : "Lock"}
        </button>
      </div>

      <div className="quarter-config__inputs">
        <div className="quarter-config__field">
          <label className="label" htmlFor="quarterLabel">Financial quarter <span className="quarter-config__req">*</span></label>
          <select
            id="quarterLabel" required
            value={quarterLabel || ""}
            disabled={quarterLocked || extended}
            className={`input${lockedCls}${invCls("quarter", !quarterLabel)}`}
            onBlur={() => touch("quarter")}
            onChange={e => { touch("quarter"); onChangeQuarterLabel(e.target.value); }}
          >
            {extended && <option value="Multi-quarter">Multi-quarter</option>}
            <option value="">Select quarter…</option>
            {QUARTER_OPTIONS.map(q => <option key={q} value={q}>{q}</option>)}
          </select>
        </div>
        <div className="quarter-config__field">
          <label className="label" htmlFor="quarterStart">Evaluation Start Date <span className="quarter-config__req">*</span></label>
          <input
            type="date"
            id="quarterStart" required
            value={quarterStart}
            disabled={quarterLocked}
            className={`input${lockedCls}${invCls("start", !quarterStart)}`}
            onBlur={() => touch("start")}
            onChange={e => onChangeStart(e.target.value)}
          />
        </div>
        <div className="quarter-config__field">
          <label className="label" htmlFor="quarterEnd">Evaluation End Date <span className="quarter-config__req">*</span></label>
          <input
            type="date"
            id="quarterEnd" required
            value={quarterEnd}
            disabled={quarterLocked}
            className={`input${lockedCls}${invCls("end", !quarterEnd)}`}
            onBlur={() => touch("end")}
            onChange={e => onChangeEnd(e.target.value)}
          />
        </div>
        <div className="quarter-config__field--sm">
          <label className="label" htmlFor="quarterBase">Base score <span className="quarter-config__req">*</span></label>
          <input
            type="number"
            id="quarterBase" required
            value={quarterBase}
            disabled={quarterLocked}
            className={`input${lockedCls}${invCls("base", !isPositiveNumber(quarterBase))}`}
            onBlur={() => touch("base")}
            onChange={e => onChangeBase(parseFloat(e.target.value) || 0)}
          />
        </div>
        <div className="quarter-config__field--sm">
          <label className="label" htmlFor="dailyCapacity">Capacity Per Developer (Hrs/Day) <span className="quarter-config__req">*</span></label>
          <input
            type="number"
            id="dailyCapacity" required
            value={dailyCapacity}
            disabled={quarterLocked}
            className={`input${lockedCls}${invCls("capacity", !isPositiveNumber(dailyCapacity))}`}
            onBlur={() => touch("capacity")}
            onChange={e => onChangeCapacity(parseFloat(e.target.value) || 0)}
          />
        </div>
      </div>

      {issues.length > 0 && (
        <div className="config-notice config-notice--error" role="alert">
          {issues.map((msg, i) => <div key={i}>{msg}</div>)}
        </div>
      )}

      <div className="quarter-config__stats">
        <span>Work week <strong>Mon–Fri</strong></span>
        <span>Productive days <strong>{totalWorkingDays}</strong></span>
        <span>Holidays in period <strong>{holidaysInQuarter}</strong></span>
        <span>Daily rate <strong className="mono">{dailyRate.toFixed(4)}</strong></span>
        <span>Available hrs <strong>{(totalWorkingDays * dailyCapacity).toFixed(0)}</strong></span>
        <span>Sprints <strong>{sprintCount}</strong></span>
        {quarterLocked && <span>{formatDate(quarterStart)} to {formatDate(quarterEnd)}</span>}
      </div>
    </div>
  );
}
