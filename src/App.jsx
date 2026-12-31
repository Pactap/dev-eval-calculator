import { useState, useMemo, useEffect, useRef, useLayoutEffect, lazy, Suspense } from "react";
import { createSprint } from "./constants.js";
import { validPeriod, countWorkingDays, countWorkingDaysInWindow, parseLocalDate, generateSprintPeriods, evaluationEndFrom, effectiveCountStart, isWeekend, formatDate, renumberSprints, sprintLabel, downloadBlob, istDate } from "./utils.js";
import { computeSprintResult, computeQuarterlySummary, completedSprints, isPositiveNumber, sprintOverlaps } from "./scoring.js";
import { devKeyOf, yearOf, canonicalEmpId } from "./restrictedHolidays.js";
import { useConfig } from "./configStore.jsx";
import { useNotify } from "./notify.jsx";
import { Boundary } from "./ErrorBoundary.jsx";
const AnalyticsView = lazy(() => import("./components/AnalyticsView.jsx").then(m => ({ default: m.AnalyticsView })));
import { QuarterConfig } from "./components/QuarterConfig.jsx";
import { SprintCard } from "./components/SprintCard.jsx";
import { ExportDialog } from "./components/ExportDialog.jsx";
import { ManagerFeedback, ReportTools, ReportScope } from "./components/ReportTools.jsx";
import { ReportSummary } from "./components/ReportSummary.jsx";
import { reportInsights } from "./reportInsights.js";
import { QuarterlySummary } from "./components/QuarterlySummary.jsx";
import { AvailabilityPanel } from "./components/AvailabilityPanel.jsx";
import { ConfigGlance } from "./components/ConfigGlance.jsx";
import { Framework } from "./components/Framework.jsx";
import { sprintCompanyHolidays } from "./availability.js";
import { APP_VERSION } from "./version.js";
import { DeveloperPicker } from "./components/DeveloperDirectory.jsx";
import { eligibleDays, reportDays, samePlan, scoringBasis, isEmployed, makeSnapshot, normalizeFeedback, observations, resumeSprints } from "./lifecycle.js";
import { newReportId } from "./reportSignatures.js";
import { archivePdf, fetchOriginalPdf } from "./archiveClient.js";
import pactap from "./pactap.svg";
import mark from "./pactap-mark.svg";
import "./App.css";

const AdminConsole = lazy(() => import("./components/AdminConsole.jsx").then(m => ({ default: m.AdminConsole })));
function feedbackId(personId, start, end, scope, rows) {
  return JSON.stringify([personId, start, end, scope, rows.map(s => [s.id, s.startDate, s.endDate])]);
}

const adminRoute = () => /^#admin(?:\/|$)/.test(window.location.hash) ? window.location.hash.slice(1).split("/")[1] || "home" : "";

const THEME_OPTIONS = [
  { id: "light", label: "Light", icon: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z" },
  { id: "system", label: "System", icon: "M3 4h18v13H3zM12 17v4m-5 0h10" },
  { id: "dark", label: "Dark", icon: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z" },
];

function validDirectory(rows) {
  return Array.isArray(rows) && rows.every(d => d?.id && d.empId && Number.isInteger(d.revision) &&
    [d.empId, d.firstName, d.lastName, d.email, d.designation].every(v => typeof v === "string") &&
    Array.isArray(d.intervals) && d.intervals.every(i => i?.start));
}

function useTheme() {
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem("theme") || "light"; } catch { return "light"; }
  });
  const [resolved, setResolved] = useState(() => {
    const m = mode;
    return m === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : m;
  });

  useEffect(() => {
    try { localStorage.setItem("theme", mode); } catch { /* Keep the theme in memory. */ }
    if (mode === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const apply = () => {
        const t = mq.matches ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", t);
        setResolved(t);
      };
      apply();
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }

    document.documentElement.setAttribute("data-theme", mode);
    setResolved(mode);
  }, [mode]);

  return { mode, resolved, setMode };
}

function ThemeToggle({ theme }) {
  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      {THEME_OPTIONS.map(option => (
        <button
          key={option.id}
          className={`theme-toggle__btn${theme.mode === option.id ? " theme-toggle__btn--active" : ""}`}
          aria-label={`${option.label} theme`}
          aria-pressed={theme.mode === option.id}
          title={`${option.label} theme`}
          onClick={() => theme.setMode(option.id)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={option.icon} /></svg>
        </button>
      ))}
    </div>
  );
}

// Live India-Standard-Time clock. Uses the Asia/Kolkata zone regardless of the
// viewer's locale; tabular-nums keeps the width fixed as seconds tick (no reflow).
function Clock({ onDate }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const today = istDate(now);
  useEffect(() => { onDate(today); }, [today, onDate]);
  const zone = { timeZone: "Asia/Kolkata" };
  const time = now.toLocaleTimeString("en-GB", { ...zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const date = now.toLocaleDateString("en-GB", { ...zone, weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return (
    <div className="clock" role="timer" aria-label={`Current time ${time} India Standard Time`}>
      <span className="clock__time">{time}</span>
      <span className="clock__div" aria-hidden="true" />
      <span className="clock__date">{date}</span>
      <span className="clock__zone">IST</span>
    </div>
  );
}

function KpiCard({ label, value, detail, tone = "default" }) {
  return (
    <div className={`kpi-card kpi-card--${tone}`}>
      <div className="kpi-card__label">{label}</div>
      <div className="kpi-card__value">{value}</div>
      <div className="kpi-card__detail">{detail}</div>
    </div>
  );
}

const REPORT_FIELDS = [
  { key: "devName", label: "Developer full name", type: "text", placeholder: "e.g. Ram Sharma", required: false },
  { key: "empId", label: "Employee ID", type: "text", placeholder: "e.g. ABS100", required: true },
  { key: "doj", label: "Date of joining", type: "date", placeholder: "", required: false },
];

function ReportDetails({ meta, onChange, attempted }) {
  // Show the required-invalid state only after a field is touched or the user has
  // attempted to lock/export — never red on an untouched field at load.
  const [touched, setTouched] = useState({});
  return (
    <section className="card report-details" aria-label="Report details">
      <div className="report-details__head">
        <div>
          <div className="eyebrow">Report Details</div>
          <h2>Developer Details</h2>
        </div>
        <span className="report-details__hint">Included in the PDF report header</span>
      </div>
      <div className="report-details__grid">
        {REPORT_FIELDS.map(f => {
          const empty = f.required && !String(meta[f.key] || "").trim();
          const invalid = empty && (touched[f.key] || attempted);
          return (
            <div key={f.key} className="report-details__field">
              <label className="label" htmlFor={`rd-${f.key}`}>
                {f.label}{" "}
                {f.required
                  ? <span className="field-req">*</span>
                  : <span className="field-opt">(optional)</span>}
              </label>
              <input
                id={`rd-${f.key}`}
                type={f.type}
                value={meta[f.key]}
                placeholder={f.placeholder}
                className={`input${invalid ? " input--invalid" : ""}`}
                aria-invalid={invalid || undefined}
                onBlur={() => setTouched(t => ({ ...t, [f.key]: true }))}
                onChange={e => onChange({ ...meta, [f.key]: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

const SPRINT_LENGTH_DAYS = 14; // fortnightly cadence: each sprint starts 14 days after the previous

// The first draft inherits the starting number and nickname.
function isPristineSprint(s) {
  return !s.locked
    && s.codeQuality === "Satisfactory"
    && !s.startDate && !s.endDate
    && !s.completedHours && !s.collaborationHours
    && !s.assignedTickets && !s.closedTickets
    && !s.reopenedTickets;
}

export default function DevEvaluationCalculator() {
  const theme = useTheme();
  const { config, configIssue, lock, rhUsage, claimRh, releaseRh, rhWritable, unlocked, configApiEnabled, signLocalReport, adminRequest, sessionActive } = useConfig();
  const holidays = config.holidays || [];
  const holidayNames = config.holidayNames || {};
  const restrictedHolidayPool = config.restrictedHolidayPool || [];
  const [quarterStart, setQuarterStart] = useState("");
  const [quarterEnd, setQuarterEnd] = useState("");
  const [endEdited, setEndEdited] = useState(false); // true once the user manually sets the end date
  const [rhBusy, setRhBusy] = useState(false);
  const [quarterLocked, setQuarterLocked] = useState(false);
  const [quarterBase, setQuarterBase] = useState(90);
  const [dailyCapacity, setDailyCapacity] = useState(6);
  const [sprints, setSprints] = useState(() => [createSprint()]);
  const [manualMeta, setReportMeta] = useState({ devName: "", empId: "", quarterLabel: "", doj: "" });
  const [view, setView] = useState("workspace");
  const [adminPage, setAdminPage] = useState(adminRoute);
  const signOut = () => {
    lock();
    setView("workspace");
    window.location.hash = "workspace";
  };
  const [attempted, setAttempted] = useState(false); // a lock/export was tried -> reveal all missing required fields
  const notify = useNotify();

  const shared = configApiEnabled && unlocked;
  const [developers, setDevelopers] = useState([]);
  const [person, setPerson] = useState(null);
  const [pending, setPending] = useState(null);
  const [loading, setLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [historyId, setHistoryId] = useState("");
  const historyDeveloper = shared && developers.find(d => d.id === historyId);
  const publicDraft = useRef(null);
  const selected = shared && person && developers.find(d => d.id === person.id && d.revision === person.revision && d.active && !d.pending);
  const extended = validPeriod(quarterStart, quarterEnd) && !validPeriod(quarterStart, quarterEnd, 92);
  const periodLabel = extended ? "Multi-quarter" : manualMeta.quarterLabel;
  const reportMeta = shared ? {
    devName: selected ? [selected.firstName, selected.lastName].filter(Boolean).join(" ") : "",
    empId: selected?.empId || "", doj: selected?.doj || "", quarterLabel: periodLabel,
  } : { ...manualMeta, quarterLabel: periodLabel };

  useLayoutEffect(() => {
    if (!unlocked) {
      setHistoryId("");
      setDevelopers([]);
      setPerson(null);
      setPending(null);
      setDirectoryError("");
      if (publicDraft.current) {
        setExportChoice(null);
        const d = publicDraft.current;
        setSprints(d.sprints);
        setQuarterStart(d.quarterStart);
        setQuarterEnd(d.quarterEnd);
        setEndEdited(d.endEdited);
        setQuarterLocked(d.quarterLocked);
        setQuarterBase(d.quarterBase);
        setDailyCapacity(d.dailyCapacity);
        setReportMeta(d.manualMeta);
        setFeedback({});
        setProvisional(d.provisional);
        setSingle("");
        publicDraft.current = null;
      }
      return;
    }
    if (!publicDraft.current) publicDraft.current = { sprints, quarterStart, quarterEnd, endEdited,
      quarterLocked, quarterBase, dailyCapacity, manualMeta, provisional };
    if (!shared) return;
    let cancelled = false;
    setLoading(true);
    setDirectoryError("");
    adminRequest("/developers").then(data => {
      if (!validDirectory(data.developers)) throw new Error("Invalid developer directory. Refresh and try again.");
      if (!cancelled) setDevelopers(data.developers);
    }).catch(error => {
      if (!cancelled) {
        setDirectoryError(error.message);
        notify.error("Could not load developers. " + error.message);
      }
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [unlocked, shared, refresh, adminRequest, notify]);

  const choose = (developer, mode = "fresh") => {
    notify.clear();
    if (mode !== "current") {
      setSprints([createSprint()]);
      setQuarterLocked(false);
      setReportMeta({ devName: "", empId: "", doj: "", quarterLabel: mode === "period" ? manualMeta.quarterLabel : "" });
      setProvisional(false);
      if (mode === "fresh") {
        setQuarterStart("");
        setQuarterEnd("");
        setEndEdited(false);
        setQuarterBase(90);
        setDailyCapacity(6);
      }
    }
    setFeedback({});
    setAttempted(false);
    setSingle("");
    setHistoryId("");
    setPerson(developer);
    setPending(null);
    setView("workspace");
  };

  const totalWorkingDays = useMemo(() => countWorkingDays(quarterStart, quarterEnd, holidays), [quarterStart, quarterEnd, holidays]);
  const dailyRate = totalWorkingDays > 0 ? quarterBase / totalWorkingDays : 0;
  const scoringError = configIssue || (quarterStart && quarterEnd && quarterStart <= quarterEnd && !validPeriod(quarterStart, quarterEnd)
    ? "Choose valid evaluation dates spanning at most 1,096 days."
    : isPositiveNumber(quarterBase) && isPositiveNumber(dailyCapacity)
      ? "" : "Base score and daily capacity must both be greater than zero.");

  // Entering the evaluation start auto-suggests the end (84 days = 6 fortnightly
  // sprints) until the user edits the end themselves; always editable before lock.
  const handleQuarterStartChange = (v) => {
    setQuarterStart(v);
    if (!endEdited && v) setQuarterEnd(evaluationEndFrom(v));
  };
  const handleQuarterEndChange = (v) => {
    setQuarterEnd(v);
    setEndEdited(Boolean(v)); // clearing the end re-enables auto-fill from start
  };

  // Editing a neighbour can move the shared boundary onto a claimed date.
  const keepsHolidays = (next) => {
    const stranded = next.find((s, i) => s.restrictedHoliday && (
      !s.startDate || !s.endDate || s.restrictedHoliday > s.endDate ||
      s.restrictedHoliday < effectiveCountStart(s.startDate, next[i - 1]?.endDate)
    ));
    if (stranded) notify.error(`Clear the restricted holiday on ${sprintLabel(stranded)} before changing this date range.`);
    return !stranded;
  };

  const updateSprint = (i, field, value) => {
    if (field === "number") {
      try { setSprints(renumberSprints(sprints, i, value)); }
      catch (err) { notify.warning(err.message); }
      return;
    }
    const next = sprints.map((s, j) => j === i ? { ...s, [field]: value } : s);
    if ((field === "startDate" || field === "endDate") && !keepsHolidays(next)) return;
    setSprints(next);
  };

  const addSprint = () => {
    if (quarterLocked || rhBusy) return;
    const last = sprints.at(-1);
    const used = new Set(sprints.map(s => s.number));
    let number = last.number + 1;
    while (used.has(number)) number++;
    if (number > 999) {
      notify.warning("Sprint 999 is the limit. Renumber the sprints before adding another.");
      return;
    }
    const sprint = createSprint({ number, startDate: last.endDate });
    setSprints([...sprints, sprint]);
    notify.info(`${sprintLabel(sprint)} added.`);
  };

  const clearHoliday = async (sprint, remove = false) => {
    const { id, restrictedHoliday: date, restrictedHolidayKey: key } = sprint;
    if (remove && (quarterLocked || rhBusy || sprint.locked || sprints.length <= 1 || !keepsHolidays(sprints.filter(s => s.id !== id)))) return;
    setRhBusy(true);
    try {
      if (date && key) await releaseRh(key, yearOf(date), date);
      if (remove) {
        setSprints(list => list.filter(s => s.id !== id));
        notify.info(`${sprintLabel(sprint)} removed.`);
      } else {
        setSprints(list => list.map(s => s.id === id ? { ...s, restrictedHoliday: "", restrictedHolidayKey: "" } : s));
      }
    } catch (err) {
      notify.error(err.message);
    } finally {
      setRhBusy(false);
    }
  };

  const setSprintRestrictedHoliday = async (i, date) => {
    const sprint = sprints[i];
    const devKey = devKeyOf(reportMeta);
    const prev = sprint.restrictedHoliday;
    if (shared && (!selected || (date && !isEmployed(selected, date)))) {
      notify.error("Select a developer employed on this date.");
      return;
    }
    if (!rhWritable) {
      notify.error("Sign in as Admin to record restricted holidays.");
      return;
    }
    if (!date) return clearHoliday(sprint);
    if (date === prev) return;

    // The date must be one the admin declared in the restricted-holiday pool.
    if (!restrictedHolidayPool.some(e => e.date === date)) {
      notify.error("Pick a restricted holiday the admin has declared in the pool for this sprint.");
      return;
    }

    // A shared start-boundary day already counts in the previous sprint, so an RH
    // there would spend the yearly quota while excluding no day. Validate against
    // the effective counted window, not the raw start date.
    const prevEnd = i > 0 ? sprints[i - 1].endDate : "";
    const countStart = effectiveCountStart(sprint.startDate, prevEnd);
    if ((countStart && date < countStart) || (sprint.endDate && date > sprint.endDate)) {
      notify.error(date === sprint.startDate && countStart !== sprint.startDate
        ? "That day is shared with the previous sprint and already counts there — pick a later day for the restricted holiday."
        : "Restricted holiday must fall within the sprint's dates.");
      return;
    }
    if (isWeekend(date)) {
      notify.error("That date is a weekend — already non-working, so no restricted holiday is needed.");
      return;
    }
    if (holidays.includes(date)) {
      notify.error("That date is already a company holiday — the day is off for everyone.");
      return;
    }

    const year = yearOf(date);
    // Cross-quarter quota: the per-developer ledger (server-authoritative when configured).
    const ledgerHit = devKey ? rhUsage(devKey, year) : null;
    if (ledgerHit && ledgerHit.date !== prev && ledgerHit.date !== date) {
      notify.error(`${reportMeta.devName || reportMeta.empId || "This developer"} has already used their ${year} restricted holiday on ${formatDate(ledgerHit.date)}${ledgerHit.quarterLabel ? ` (${ledgerHit.quarterLabel})` : ""}.`);
      return;
    }
    // In-evaluation quota: no other sprint in the same calendar year may hold one.
    const clash = sprints.find((s, j) => j !== i && s.restrictedHoliday && yearOf(s.restrictedHoliday) === year);
    if (clash) {
      notify.error(`A ${year} restricted holiday is already recorded on "${sprintLabel(clash)}" (${formatDate(clash.restrictedHoliday)}). Only one is allowed per calendar year.`);
      return;
    }

    const previous = prev && sprint.restrictedHolidayKey
      ? { devKey: sprint.restrictedHolidayKey, year: yearOf(prev), date: prev }
      : undefined;
    setRhBusy(true);
    try {
      if (devKey) {
        await claimRh(devKey, year, {
          date,
          sprintName: sprintLabel({ number: sprint.number }),
          quarterLabel: reportMeta.quarterLabel || "",
          empId: canonicalEmpId(reportMeta.empId),
        }, previous, selected);
      } else if (previous) {
        await releaseRh(previous.devKey, previous.year, prev);
      }
    } catch (err) {
      notify.error(err.message);
      return;
    } finally {
      setRhBusy(false);
    }
    setSprints(p => p.map(s => (s.id === sprint.id ? { ...s, restrictedHoliday: date, restrictedHolidayKey: devKey } : s)));
    notify.success(`Restricted holiday recorded for ${formatDate(date)}${devKey ? "" : " (add an Employee ID to track it across quarters)"}.`);
  };

  const sprintsWithWD = useMemo(() => {
    return sprints.map((s, i) => {
      if (s.locked) return s;
      // Unlocked sprints derive day counts purely from their dates + holidays —
      // never fall back to stale frozen values left over from a prior lock.
      // Shared boundary: when a sprint starts on the previous sprint's end date,
      // that shared day is counted in the EARLIER sprint only, so per-sprint
      // counts tile the quarter exactly (summed base stays within the quarter base).
      const prevEnd = i > 0 ? sprints[i - 1].endDate : "";
      const sharesStartBoundary = Boolean(s.startDate && prevEnd && s.startDate === prevEnd);
      const countStart = effectiveCountStart(s.startDate, prevEnd);

      // A restricted holiday is a legitimate day off for THIS developer in THIS
      // sprint: exclude it like a holiday so the sprint's productive days (and thus
      // its allotted hours and pro-rata base points) shrink with availability —
      // non-punitive, since the target scales down with the time away.
      const sprintHolidays = s.restrictedHoliday ? [...holidays, s.restrictedHoliday] : holidays;
      const wdTotal = selected && countStart && s.endDate
        ? eligibleDays(countStart, s.endDate, sprintHolidays, selected).length
        : countWorkingDays(countStart, s.endDate, sprintHolidays);
      const wdInQuarter = selected && countStart && s.endDate && quarterStart && quarterEnd
        ? eligibleDays(countStart > quarterStart ? countStart : quarterStart, s.endDate < quarterEnd ? s.endDate : quarterEnd, sprintHolidays, selected).length
        : countWorkingDaysInWindow(countStart, s.endDate, quarterStart, quarterEnd, sprintHolidays);
      return {
        ...s,
        sharesStartBoundary,
        sprintHolidays,
        workingDays: wdTotal > 0 ? wdTotal.toString() : "",
        workingDaysTotal: wdTotal > 0 ? wdTotal.toString() : "",
        workingDaysInQuarter: wdInQuarter.toString(),
      };
    });
  }, [sprints, quarterStart, quarterEnd, holidays, selected]);

  const sprintErrors = useMemo(() => {
    const errors = sprintOverlaps(sprintsWithWD);
    return sprintsWithWD.map((s, i) => {
      if (s.startDate && s.endDate && s.startDate <= s.endDate && !validPeriod(s.startDate, s.endDate, 367)) {
        return sprintLabel(s) + " must span at most one year.";
      }
      try { observations(s); }
      catch (error) { return sprintLabel(s) + " · " + error.message; }
      return errors[i];
    });
  }, [sprintsWithWD]);
  const summaryError = scoringError || sprintErrors.find(Boolean);
  const lockBasis = selected ? scoringBasis({ quarterStart, quarterEnd, quarterBase, dailyCapacity, config, developer: selected }) : undefined;
  const toggleLock = (i) => {
    const sprintForResult = sprintsWithWD[i];
    if (!sprintForResult.locked && shared && !selected) {
      notify.warning("Select a developer before locking a sprint.");
      return;
    }
    if (!sprintForResult.locked && (scoringError || sprintErrors[i])) {
      notify.error(scoringError || sprintErrors[i]);
      return;
    }
    const zeroConfirmed = Boolean(selected && !sprintForResult.locked && sprintResults[i].noActivity);
    if (zeroConfirmed && !window.confirm("Confirm zero activity for this sprint? It will earn zero points against its allocation.")) return;
    setSprints(p => p.map((s, j) => {
      if (j !== i) return s;
      if (s.locked) return { ...s, locked: false, lockedResult: null, sprintHolidays: null, workingDays: "", workingDaysTotal: "", workingDaysInQuarter: "" };

      const lockedResult = computeSprintResult(sprintForResult, dailyRate, dailyCapacity, config);
      return {
        ...s,
        workingDays: sprintForResult.workingDays,
        workingDaysTotal: sprintForResult.workingDaysTotal,
        workingDaysInQuarter: sprintForResult.workingDaysInQuarter,
        sharesStartBoundary: sprintForResult.sharesStartBoundary,
        sprintHolidays: [...sprintForResult.sprintHolidays],
        locked: true,
        draft: false,
        lockedResult, zeroConfirmed,
        lockBasis,
      };
    }));
  };

  const handleQuarterLock = () => {
    if (rhBusy) return;
    if (quarterLocked) {          // unlock — leave sprints untouched
      setQuarterLocked(false);
      notify.info("Evaluation period unlocked — edit the dates and re-lock when ready.");
      return;
    }
    if (!quarterStart || !quarterEnd) return;
    if (!reportMeta.quarterLabel) {
      notify.error("Select the financial quarter before locking the evaluation period.");
      return;
    }
    if (parseLocalDate(quarterStart) > parseLocalDate(quarterEnd)) {
      notify.error("Evaluation start date is after the end date.");
      return;
    }
    if (!totalWorkingDays) {
      notify.error("Choose an evaluation period with productive days.");
      return;
    }
    // On first lock, scaffold the period into 14-day draft sprints — but only when
    // the sprint list is untouched, so we never clobber work the user already entered.
    let generated = 0;
    if (sprints.length === 1 && isPristineSprint(sprints[0])) {
      // +1: generateSprintPeriods lengths are inclusive of the shared boundary day,
      // so a 14-day fortnightly cadence spans 15 calendar dates (start..start+14).
      const periods = generateSprintPeriods(quarterStart, quarterEnd, SPRINT_LENGTH_DAYS + 1);
      if (periods.length > 0) {
        try {
          const numbered = renumberSprints(periods, 0, sprints[0].number);
          setSprints(numbered.map((p, i) => createSprint({ ...p, draft: true, nickname: i ? "" : sprints[0].nickname })));
        } catch (err) {
          notify.warning(err.message);
          return;
        }
        generated = periods.length;
      }
    }
    setQuarterLocked(true);
    notify.success(generated > 0
      ? `Evaluation period locked. Generated ${generated} draft sprint${generated > 1 ? "s" : ""} (${SPRINT_LENGTH_DAYS}-day).`
      : "Evaluation period locked.");
  };

  const lastSprintExceedsQuarter = useMemo(() => {
    if (!quarterLocked || !quarterEnd || sprints.length === 0) return false;
    const lastEnd = sprints[sprints.length - 1].endDate;
    if (!lastEnd) return false;
    return new Date(lastEnd) > new Date(quarterEnd);
  }, [sprints, quarterEnd, quarterLocked]);

  const sprintResults = useMemo(() => {
    return sprintsWithWD.map((s, index) => (
      sprints[index]?.locked && sprints[index].lockedResult
        ? sprints[index].lockedResult
        : computeSprintResult(s, dailyRate, dailyCapacity, config)
    ));
  }, [sprints, sprintsWithWD, dailyRate, dailyCapacity, config]);

  const eligibleTotal = useMemo(() => selected && totalWorkingDays
    ? reportDays(quarterStart, quarterEnd, holidays, selected, sprints).length
    : totalWorkingDays, [selected, totalWorkingDays, quarterStart, quarterEnd, holidays, sprints]);
  const qSummary = useMemo(() => {
    return computeQuarterlySummary(sprintResults, eligibleTotal, dailyRate);
  }, [sprintResults, eligibleTotal, dailyRate]);

  const lockedCount = useMemo(() => sprints.filter(s => s.locked).length, [sprints]);

  const reversedDates = sprints.map(s => Boolean(s.endDate && s.startDate > s.endDate));
  const invalidSprint = sprintResults.some((r, i) => r.missingGrade || reversedDates[i]);

  const [exportChoice, setExportChoice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [verifyHash, setVerifyHash] = useState("");
  const [showReports, setShowReports] = useState(false);
  const [provisional, setProvisional] = useState(false);
  const [feedback, setFeedback] = useState({});
  const employee = canonicalEmpId(reportMeta.empId) || reportMeta.empId.trim();
  const [single, setSingle] = useState("");
  const [today, setToday] = useState(() => istDate(new Date()));

  useEffect(() => {
    const openVerifier = () => {
      const page = adminRoute();
      setAdminPage(page);
      if (page !== "reports") setHistoryId("");
      if (page || window.location.hash === "#workspace") {
        setExportChoice(null);
        setPending(null);
        if (!page) setView("workspace");
        window.scrollTo(0, 0);
      }
      const hash = window.location.hash;
      setVerifyHash(hash.startsWith("#verify") ? hash : "");
      if (!hash.startsWith("#verify")) return;
      setExportChoice(null);
      setPending(null);
      setView("workspace");
      setShowReports(true);
      requestAnimationFrame(() => {
        const panel = document.getElementById("verify");
        panel?.focus({ preventScroll: true });
        panel?.scrollIntoView({ block: "center" });
      });
    };
    openVerifier();
    window.addEventListener("hashchange", openVerifier);
    return () => window.removeEventListener("hashchange", openVerifier);
  }, []);

  const report = useMemo(() => {
    const completed = completedSprints(sprintsWithWD, quarterStart, quarterEnd, today);
    const included = provisional ? completed.filter(s => !single || String(s.id) === single) : sprintsWithWD;
    const results = provisional ? included.map(s => s.lockedResult) : sprintResults;
    const error = provisional ? scoringError || sprintOverlaps(included).find(Boolean) : summaryError;
    const days = selected && provisional
      ? reportDays(quarterStart, quarterEnd, holidays, selected, included).length : eligibleTotal;
    const insights = error ? null : reportInsights({ sprints: included, sprintResults: results, completed: single ? included : completed,
      quarterBase: selected ? days * dailyRate : quarterBase, totalWorkingDays: days });
    return {
      sprints: included, sprintResults: results, insights, eligible: completed.length, eligibleTotal: days, completed, error,
      summary: provisional ? computeQuarterlySummary(results, days, dailyRate) : qSummary,
    };
  }, [sprintsWithWD, quarterStart, quarterEnd, today, provisional, single, selected, holidays, eligibleTotal, sprintResults, quarterBase, totalWorkingDays, dailyRate, qSummary, scoringError, summaryError]);

  const scope = !provisional ? "full" : single ? "sprint" : "progress";
  const feedbackKey = feedbackId(selected?.id || employee, quarterStart, quarterEnd, scope, report.sprints);
  const notes = feedback[feedbackKey] || {};
  const feedbackFields = unlocked && employee && <ManagerFeedback key={feedbackKey} rows={exportChoice ? 2 : 3}
    feedback={notes} disabled={exporting || !report.sprints.length}
    onChange={value => setFeedback(f => ({ ...f, [feedbackKey]: value }))} />;
  const scopeProps = { provisional, onChange: value => { setProvisional(value); setSingle(""); },
    completed: shared ? report.completed : null, single, onSingle: setSingle };
  const directory = {
    developers, selected: selected || null, loading, error: directoryError,
    disabled: rhBusy || exporting, onRefresh: () => setRefresh(n => n + 1),
    onManage: () => { window.location.hash = "admin/developers"; },
    onHistory: d => { setHistoryId(d.id); window.location.hash = "admin/reports"; window.scrollTo(0, 0); },
    onSelect: developer => {
      if (!developer || selected?.id === developer.id) return;
      if (person || quarterStart || sprints.length > 1 || !isPristineSprint(sprints[0])) setPending(developer);
      else choose(developer);
    },
    onSave: async body => {
      const result = await adminRequest("/developers", body);
      if (!validDirectory(result.developers) || !result.developers.some(d => d.id === result.developer.id)) throw new Error("Refresh the directory to check this save.");
      setDevelopers(result.developers);
      return result;
    },
  };
  const resume = snapshot => {
    const d = historyDeveloper;
    if (!d.active || d.pending || d.id !== snapshot.developer.id) {
      notify.error("Activate the developer before resuming.");
      return;
    }
    const { plan } = snapshot;
    const changed = JSON.stringify(plan.config) !== JSON.stringify(config) ||
      JSON.stringify(plan.intervals) !== JSON.stringify(d.intervals);
    const alert = (snapshot.scope !== "full"
      ? " Only the included sprints have saved values. Other planned sprints will reopen as blank drafts." : "") +
      (changed ? " Rules or employment dates changed. Review and re-lock the rows using current settings." : "");
    if (!window.confirm("Replace the workspace with this evaluation for " + d.empId + "? Unsaved changes will be lost." + alert)) return;
    let changedLeave = false;
    const rows = resumeSprints(snapshot).map(s => {
      const claim = s.restrictedHoliday && rhUsage(devKeyOf(d), yearOf(s.restrictedHoliday));
      const stale = s.restrictedHoliday && claim?.date !== s.restrictedHoliday;
      if (stale) changedLeave = true;
      return {
        ...s,
        ...(changed || stale ? { locked: false, lockedResult: null, lockBasis: null, sprintHolidays: null } : {}),
        restrictedHoliday: stale ? "" : s.restrictedHoliday,
        restrictedHolidayKey: claim && !stale ? devKeyOf(d) : "",
      };
    });
    const savedSlots = new Set(snapshot.sprints.map(s => s.slotKey));
    const restored = rows.filter(s => savedSlots.has(s.slotKey));
    if (!restored.length || restored.length !== snapshot.sprints.length) {
      notify.error("Saved sprints do not match the plan. Your workspace is unchanged.");
      return;
    }
    const sprintId = snapshot.scope === "sprint" ? String(restored[0].id) : "";
    const key = feedbackId(d.id, plan.quarterStart, plan.quarterEnd, snapshot.scope, restored);
    choose(d, "current");
    if (changedLeave) notify.warning("A holiday claim changed. Review open sprints before locking.");
    window.location.hash = "workspace";
    setQuarterStart(plan.quarterStart);
    setQuarterEnd(plan.quarterEnd);
    setQuarterBase(plan.quarterBase);
    setDailyCapacity(plan.dailyCapacity);
    setEndEdited(true);
    setQuarterLocked(true);
    setSprints(rows);
    setReportMeta(m => ({ ...m, quarterLabel: plan.quarterLabel === "Multi-quarter" ? "" : plan.quarterLabel }));
    setShowReports(true);
    notify.success("Evaluation restored. Review open sprints before saving another version.");
    setProvisional(snapshot.scope !== "full");
    setSingle(sprintId);
    setFeedback({ [key]: snapshot.feedback });
  };
  const downloadOriginal = async report => {
    const file = await fetchOriginalPdf(adminRequest, historyDeveloper, report);
    if (sessionActive()) downloadBlob(file.blob, file.filename);
  };
  const incomplete = report.sprints.find(s => !s.startDate || !s.endDate);
  const reportError = report.error || (!provisional && incomplete && report.sprints.length > 1
    ? "Enter both dates for " + sprintLabel(incomplete) + " or remove it before exporting." : "");
  const exportBlocked = rhBusy || (shared && !selected) || Boolean(reportError) || (!provisional && invalidSprint);
  const reportWarnings = [];
  if (reportError) reportWarnings.push(reportError);
  const staleLock = selected && report.sprints.find(s => s.locked && s.lockBasis && s.lockBasis !== lockBasis);
  if (staleLock) reportWarnings.push(`The period or scoring rules changed. Review and re-lock ${sprintLabel(staleLock)} before saving as Admin.`);
  if (!provisional && sprintResults.some(r => r.missingGrade)) reportWarnings.push("Choose a current Code Quality grade for each sprint.");
  if (shared && !selected) reportWarnings.push("Select a developer to archive an Admin report.");
  else if (!reportMeta.empId.trim()) reportWarnings.push("Enter an Employee ID before exporting.");
  if (!totalWorkingDays) reportWarnings.push("Choose an evaluation period with productive days.");
  else if (provisional && !report.sprints.length) reportWarnings.push("Lock a completed sprint with productive days inside the evaluation period.");
  else {
    if (!provisional && reversedDates.some(Boolean)) reportWarnings.push("Correct the reversed sprint dates.");
    if (report.insights) reportWarnings.push(...report.insights.warnings);
  }

  const exportEmployee = exportChoice?.manualId || canonicalEmpId(manualMeta.empId) || manualMeta.empId.trim();
  const handleExportPdf = async (signed, reviewedPeriod) => {
    if (signed !== undefined) setExportChoice(null);
    const generatedAt = new Date();
    const included = report.sprints;
    if (today !== istDate(generatedAt)) {
      setToday(istDate(generatedAt));
      notify.info("The date changed in India. Review the updated sprint list and export again.");
      return;
    }
    if (!included.length) {
      notify.warning("Lock a sprint with productive days fully inside the evaluation period that ended before today (IST). Re-lock partial scores after changing the period.");
      return;
    }
    if (exportBlocked || (!reportMeta.empId.trim() && signed !== undefined) || !totalWorkingDays || !report.sprintResults.some(r => r.wdTotal > 0)) {
      setAttempted(true); // reveal every missing required field at once
      const why = !quarterStart || !quarterEnd ? "Choose the evaluation start and end dates before exporting."
        : !String(reportMeta.empId || "").trim()
        ? "Employee ID is required before exporting."
        : "Add the evaluation period and at least one sprint with productive days before exporting.";
      notify.error(reportError || why);
      return;
    }
    if (signed === undefined) {
      setExportChoice({ manualId: employee });
      return;
    }
    if (signed && !unlocked) {
      notify.error("Sign in with the Admin passkey to save a report.");
      return;
    }
    setExporting(true);
    let archived = false;
    try {
      if (signed && !reportMeta.quarterLabel && shared) throw new Error("Choose the financial quarter in Evaluation Period before saving.");
      if ([report.summary, ...report.sprintResults].some(row => Object.values(row).some(v => typeof v === "number" && !Number.isFinite(v)))) {
        throw new Error("Check hours, ticket counts and scores. One or more values are outside the supported range.");
      }
      const reportFeedback = signed ? normalizeFeedback(notes) : {};
      const snapshot = signed && shared && makeSnapshot({
        developer: selected, quarterStart, quarterEnd, quarterLabel: reportMeta.quarterLabel, quarterBase,
        dailyCapacity, config, sprints: sprintsWithWD, included, scope, feedback: reportFeedback,
      });
      const reportId = await newReportId();
      const link = signed && configApiEnabled
        ? (await import("./verificationLink.js")).verificationLink(window.location, reportId) : {};
      // Lazy-loaded so the ~500 KB PDF stack stays out of the initial bundle.
      const { generateQuarterlyReportPDF } = await import("./pdfReport.js");
      if (unlocked && !sessionActive()) return;
      const issued = snapshot ? {
        sprints: snapshot.sprints, sprintResults: snapshot.sprintResults, summary: snapshot.summary,
        eligibleTotal: snapshot.eligibleDates.length,
        insights: reportInsights({ sprints: snapshot.sprints, sprintResults: snapshot.sprintResults,
          completed: completedSprints(snapshot.sprints, quarterStart, quarterEnd, today),
          quarterBase: dailyRate * snapshot.eligibleDates.length, totalWorkingDays: snapshot.eligibleDates.length }),
      } : {};
      const { blob, filename } = await generateQuarterlyReportPDF({
        quarterStart, quarterEnd, quarterBase, dailyCapacity, holidayNames, restrictedHolidayPool,
        holidays: provisional ? included.flatMap(s => sprintCompanyHolidays(s)) : holidays,
        totalWorkingDays, dailyRate, config, ...report, ...issued, ...link, reportId, individual: scope === "sprint",
        reportMeta: { ...reportMeta, ...reportFeedback }, generatedAt, provisional, signed, shared: configApiEnabled,
      });
      if (unlocked && !sessionActive()) return;
      if (snapshot) {
        const saved = await archivePdf(adminRequest, snapshot, blob, filename, prior => {
          const prev = prior.snapshot;
          const score = s => s.summary.ta.toFixed(2) + " / " + s.summary.tb.toFixed(2);
          const changed = snapshot.sprints.filter(s => {
            const old = prev.sprints.find(r => r.slotKey === s.slotKey);
            return !old || JSON.stringify(s) !== JSON.stringify(old);
          }).map(sprintLabel);
          const removed = prev.sprints.filter(old => !snapshot.sprints.some(s => s.slotKey === old.slotKey)).map(sprintLabel);
          const priorCount = completedSprints(prev.sprints, quarterStart, quarterEnd, istDate(new Date(prior.createdAt))).length;
          const details = [
            "A report already exists for " + selected.empId + " · " + quarterStart + " to " + quarterEnd + ".",
            "Version " + prior.version + " scored " + score(prev) + ". New report scores " + score(snapshot) + ".",
            scope === "full" && prev.scope === "full" && priorCount !== report.completed.length
              ? "Completed sprints in the outlook changed from " + priorCount + " to " + report.completed.length + "." : "",
            removed.length ? "Removed rows — " + removed.join(", ") : "",
            changed.length ? "Updated rows — " + changed.join(", ") : "",
            JSON.stringify(normalizeFeedback(prev.feedback)) !== JSON.stringify(snapshot.feedback) ? "Manager feedback changed." : "",
            !samePlan(prev.plan, snapshot.plan) ? "Plan change clears current sprint approvals for this period. Review the previous official result separately." : "",
            prior.withdrawn
              ? "The previous version was withdrawn. Enter a reason to save a separate version. The original remains withdrawn."
              : "Enter a reason to save a separate version. The original stays available.",
          ];
          return window.prompt(details.filter(Boolean).join("\n"));
        }, reviewedPeriod, reportId);
        if (!sessionActive()) return;
        if (!saved) {
          notify.info("Save cancelled. The original report is unchanged.");
          return;
        }
        archived = true;
        downloadBlob(saved.blob, saved.filename);
        notify.success(saved.duplicate ? "Already archived. Download started for the signed original." : "Signed PDF saved to report history. Download started.");
        return;
      }
      if (signed && !await signLocalReport(blob)) throw new Error("Admin signature verification failed.");
      if (unlocked && !sessionActive()) return;
      downloadBlob(blob, filename);
      notify.success(signed ? "Admin signature verified. Download started." : "Unsigned PDF download started. No copy was archived.");
    } catch (err) {
      if (unlocked && !sessionActive()) return;
      const message = err instanceof TypeError ? "Could not load the report tools. Check your connection and retry." : err.message;
      notify.error(archived ? "Report saved. Retry the download from report history." : "Could not generate PDF: " + message);
    } finally {
      setExporting(false);
    }
  };
  const preview = !reportError && report.sprintResults.some(r => r.wdTotal > 0) ? (
    <Boundary label="Report preview">
      <ReportSummary {...report} />
      <Suspense fallback={<p role="status">Loading charts…</p>}><AnalyticsView {...report} theme={theme.resolved} /></Suspense>
    </Boundary>
  ) : null;
  const baseUsedPct = quarterBase > 0 ? Math.min(100, (qSummary.tb / quarterBase) * 100) : 0;
  const daysUsedPct = eligibleTotal > 0 ? Math.min(100, (qSummary.tw / eligibleTotal) * 100) : 0;
  const achievedDelta = qSummary.ta - qSummary.tb;
  const achievedTone = achievedDelta >= 0 ? "positive" : "negative";

  return (
    <div className="app">
      <div className="app__container">
        {adminPage ? (
          <Boundary label="Administration">
            <Suspense fallback={<p role="status">Loading administration…</p>}>
              <AdminConsole page={adminPage} theme={<ThemeToggle theme={theme} />} directory={directory}
                developer={historyDeveloper} onResume={resume} onDownload={downloadOriginal}
                onCloseHistory={() => setHistoryId("")} onSignOut={signOut} year={quarterStart?.slice(0, 4) || undefined} />
            </Suspense>
          </Boundary>
        ) : <>
        <header className="topbar">
          <div className="brand">
            <picture className="pactap-logo">
              <source media="(max-width: 780px)" srcSet={mark} />
              <img src={pactap} alt="Pactap" />
            </picture>
            <div className="view-tabs" role="tablist" aria-label="View">
              <button
                role="tab" aria-selected={view === "workspace"}
                className={`view-tabs__btn${view === "workspace" ? " view-tabs__btn--active" : ""}`}
                onClick={() => setView("workspace")}
              >
                Workspace
              </button>
              <button
                role="tab" aria-selected={view === "analytics"}
                className={`view-tabs__btn${view === "analytics" ? " view-tabs__btn--active" : ""}`}
                onClick={() => setView("analytics")}
              >
                Analytics
              </button>
              <button
                role="tab" aria-selected={view === "framework"}
                className={`view-tabs__btn${view === "framework" ? " view-tabs__btn--active" : ""}`}
                onClick={() => setView("framework")}
              >
                Framework
              </button>
            </div>
          </div>
          <Clock onDate={setToday} />
          <ThemeToggle theme={theme} />
          <div className="page-heading">
            <div>
              <div className="eyebrow">Developer Sprint Evaluation</div>
              <h1 className="topbar__title">Performance Evaluation Centre</h1>
              <p className="topbar__subtitle">Pro-rata scoring, sprint accountability, and quarterly rollup in one workspace.</p>
            </div>
            <div className="topbar__actions">
              <a className="btn admin-entry" href="#admin">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6z" />
                  {unlocked && <path d="m8 11 3 3 5-5" />}
                </svg>
                {unlocked ? "Admin console" : "Admin sign in"}
              </a>
              {unlocked && <button className="btn" onClick={signOut}>Sign out</button>}
              {view === "workspace" && (
                <button className="btn btn--primary reports-toggle" aria-controls="reports" aria-expanded={showReports}
                  onClick={() => setShowReports(open => !open)}>
                  Reports <span aria-hidden="true">{showReports ? "▴" : "▾"}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {view === "workspace" && (
        <>
        {showReports && (
          <section id="reports" className="reports" aria-label="PDF reports">
            <ReportTools key={selected?.id ?? "guest"} verifyHash={verifyHash} {...scopeProps} total={sprints.length}
              locked={lockedCount} eligible={report.eligible} exporting={exporting}
              blocked={exportBlocked} onExport={() => handleExportPdf()}
              employee={employee} hasFeedback={Boolean(notes.observations?.trim() || notes.goals?.trim())}
              feedbackFields={!exportChoice && feedbackFields}
              warnings={reportWarnings} />
            {preview && (
              <div className="report-view-heading">
                <h2>{provisional ? "Provisional" : "Full"} report preview</h2>
                <a href="#report-charts">View all 7 charts</a>
              </div>
            )}
            {preview}
          </section>
        )}
        <section className="overview-grid" aria-label="Quarter overview">
          <QuarterConfig
            quarterStart={quarterStart} quarterEnd={quarterEnd}
            quarterBase={quarterBase} dailyCapacity={dailyCapacity} scoringError={scoringError}
            quarterLabel={reportMeta.quarterLabel} extended={extended}
            quarterLocked={quarterLocked}
            rhBusy={rhBusy}
            totalWorkingDays={totalWorkingDays} dailyRate={dailyRate}
            sprintCount={sprints.length}
            holidays={holidays}
            attempted={attempted}
            onChangeStart={handleQuarterStartChange} onChangeEnd={handleQuarterEndChange}
            onChangeBase={setQuarterBase} onChangeCapacity={setDailyCapacity}
            onChangeQuarterLabel={(v) => setReportMeta(m => ({ ...m, quarterLabel: v }))}
            onInvalidAttempt={() => { setAttempted(true); notify.warning("Fill the required fields marked * before locking the evaluation period."); }}
            onToggleLock={handleQuarterLock}
          />

          <div className="card portfolio-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">Portfolio Snapshot</div>
                <h2>Quarter Position</h2>
              </div>
              <span className="panel-heading__meta">{lockedCount} locked</span>
            </div>
            {summaryError ? (
              <div className="config-notice config-notice--error">Quarter totals unavailable. {summaryError}</div>
            ) : <>
            <div className="kpi-grid">
              <KpiCard
                label="Achieved"
                value={qSummary.ta.toFixed(2)}
                detail={`${achievedDelta >= 0 ? "+" : ""}${achievedDelta.toFixed(2)} vs base`}
                tone={achievedTone}
              />
              <KpiCard
                label="Base used"
                value={qSummary.tb.toFixed(1)}
                detail={`${baseUsedPct.toFixed(0)}% of quarter`}
              />
              <KpiCard
                label="Days used"
                value={`${qSummary.tw}`}
                detail={`${qSummary.rw} remaining`}
              />
              <KpiCard
                label="Daily rate"
                value={dailyRate.toFixed(3)}
                detail={`${dailyCapacity} hrs capacity`}
              />
            </div>
            <div className="portfolio-panel__meter" aria-hidden="true">
              <span style={{ width: `${daysUsedPct}%` }} />
            </div>
            </>}
          </div>
        </section>

        {shared ? <section className="card report-details" aria-label="Report details">
          <DeveloperPicker {...directory} />
          {selected && quarterStart && <button className="btn btn--sm" disabled={rhBusy || exporting} onClick={() => setPending(selected)}>New evaluation</button>}
          {person && !selected && !loading && <p role="alert">This profile changed. Select the updated record to review your evaluation.</p>}
          {selected && <small>Joined {formatDate(selected.doj)} · {eligibleTotal} eligible days · {(eligibleTotal * dailyRate).toFixed(2)} available points</small>}
        </section> : <ReportDetails meta={manualMeta} onChange={setReportMeta} attempted={attempted} />}

        <ConfigGlance quarterStart={quarterStart} quarterEnd={quarterEnd} />

        <Boundary label="Sprint ledger">
        <section className="workspace" aria-label="Sprint ledger">
          <div className="section-heading">
            <div>
              <div className="eyebrow">Sprint Ledger</div>
              <h2>Evaluation Workspace</h2>
            </div>
            <div className="sprint-actions">
              {quarterLocked && <span id="sprint-lock-hint">Unlock the evaluation period to add or remove sprints.</span>}
              <button className="btn btn--primary" disabled={quarterLocked || rhBusy}
                aria-describedby={quarterLocked ? "sprint-lock-hint" : undefined} onClick={addSprint}>Add sprint</button>
            </div>
          </div>

          <div className="sprint-grid">
            {sprints.map((s, idx) => (
              <SprintCard
                key={s.id}
                index={idx}
                sprint={s}
                sprintWithWD={sprintsWithWD[idx]}
                result={sprintResults[idx]}
                isLocked={s.locked}
                isLast={idx === sprints.length - 1}
                exceedsQuarter={idx === sprints.length - 1 && lastSprintExceedsQuarter}
                quarterLocked={quarterLocked}
                quarterStart={quarterStart}
                quarterEnd={quarterEnd}
                dailyRate={dailyRate}
                restrictedHolidayPool={restrictedHolidayPool}
                rhWritable={rhWritable && (!shared || !!selected)}
                rhBusy={rhBusy}
                reversed={reversedDates[idx]}
                overlap={sprintErrors[idx]}
                scoringError={scoringError}
                onUpdate={(f, v) => updateSprint(idx, f, v)}
                onSetRestrictedHoliday={(date) => setSprintRestrictedHoliday(idx, date)}
                onToggleLock={() => toggleLock(idx)}
                onRemove={() => clearHoliday(s, true)}
                canRemove={!quarterLocked && sprints.length > 1 && !s.locked}
              />
            ))}
          </div>
        </section>
        </Boundary>

        <Boundary label="Availability summary">
        <AvailabilityPanel
          quarterStart={quarterStart} quarterEnd={quarterEnd}
          holidays={holidays} holidayNames={holidayNames}
          restrictedHolidayPool={restrictedHolidayPool} sprints={sprints}
          totalWorkingDays={totalWorkingDays} dailyCapacity={dailyCapacity}
          hasDevId={Boolean(devKeyOf(reportMeta))}
        />
        </Boundary>

        {!summaryError && <Boundary label="Quarterly summary">
        <section className="insight-grid insight-grid--single" aria-label="Quarter insights">
          <QuarterlySummary
            sprints={sprints}
            sprintResults={sprintResults}
            summary={qSummary}
            totalWorkingDays={eligibleTotal}
            quarterBase={selected ? (eligibleTotal * dailyRate).toFixed(2) : quarterBase}
          />
        </section>
        </Boundary>}
        </>
        )}

        {view === "analytics" && (
          <section className="analytics-reports" aria-label="Performance analytics">
            <div className="report-view-heading">
              <h2>Performance analytics</h2>
              <ReportScope {...scopeProps} disabled={exporting} />
            </div>
            {preview || <div className="card analytics-empty">{reportError || (provisional
              ? "Lock a sprint with productive days inside the evaluation period that ended before today in India."
              : "Add sprint dates and record hours or tickets in Workspace to see your results.")}</div>}
          </section>
        )}

        {view === "framework" && <Boundary label="Framework"><Framework /></Boundary>}

        {exportChoice && <ExportDialog quarterStart={quarterStart} quarterEnd={quarterEnd}
          scopeLabel={scope === "full" ? "Full evaluation" : scope === "sprint" ? "Individual sprint" : "Provisional progress"}
          onClose={() => setExportChoice(null)} onIssue={handleExportPdf} exporting={exporting}
          feedbackFields={feedbackFields}
          developer={selected || null} manualId={exportEmployee} missingEmployee={!exportChoice.manualId} manualEmployee={manualMeta.empId} sprints={report.sprints}
          onEmployeeId={empId => setReportMeta(meta => ({ ...meta, empId }))}
          directory={{
            ...directory,
            developers: developers.filter(d => !exportEmployee || d.empId === exportEmployee),
            onManage: () => { setExportChoice(null); directory.onManage(); },
            onSelect: d => {
              if (exportEmployee && d.empId !== exportEmployee) return;
              notify.clear();
              setPerson(d);
            },
          }} />}
        </>}
        {shared && pending && <dialog className="card switch-developer" aria-labelledby="switch-title" aria-describedby="switch-note"
          ref={el => { if (el && !el.open) { el.showModal(); el.querySelector(".switch-cancel").focus({ preventScroll: true }); } }} onCancel={() => setPending(null)}>
          <h2 id="switch-title">Evaluate {pending.firstName} {pending.lastName} <span>· {pending.empId}</span></h2>
          <p id="switch-note">Saved reports and leave won’t change.</p>
          {selected?.id !== pending.id && (!person ? !manualMeta.empId || canonicalEmpId(manualMeta.empId) === pending.empId : person.id === pending.id) &&
            <button className="btn switch-choice" onClick={() => choose(pending, "current")}
              aria-label="Use current evaluation" aria-describedby="switch-current">
              Use current evaluation
              <span id="switch-current">Keep the period and sprint entries.</span>
            </button>}
          {selected?.id !== pending.id && quarterStart &&
            <button className="btn switch-choice" onClick={() => choose(pending, "period")}
              aria-label="Keep period setup" aria-describedby="switch-period">
              Keep period setup
              <span id="switch-period">Dates, quarter, base and capacity only.</span>
            </button>}
          <button className="btn switch-choice" onClick={() => choose(pending)}
            aria-label="Start fresh" aria-describedby="switch-fresh">
            Start fresh
            <span id="switch-fresh">Reset the period and clear all entries.</span>
          </button>
          <button className="btn switch-cancel" onClick={() => setPending(null)}>Cancel</button>
        </dialog>}
        <footer className="app__footer">
          Performance Evaluation Centre · v{APP_VERSION}
        </footer>
      </div>
    </div>
  );
}
