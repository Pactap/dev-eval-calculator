import { APP_VERSION, CHANGELOG } from "../version.js";
import { useConfig } from "../configStore.jsx";
import { getBand } from "../utils.js";

/* Small presentational helpers ------------------------------------------- */
function DocSection({ eyebrow, title, children }) {
  return (
    <section className="card doc-section">
      <div className="doc-section__head">
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function DefRow({ term, children }) {
  return (
    <div className="doc-def">
      <div className="doc-def__term">{term}</div>
      <div className="doc-def__desc">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
export function Framework() {
  // Documentation reflects the live scoring config, so weights/grades/bands
  // stay accurate when they are changed in the Settings panel.
  const { config, configApiEnabled } = useConfig();
  const w = config.weights;
  const wpct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
  const weightSum = Math.round(["ph", "cq", "eff", "ip"].reduce((s, k) => s + (Number(w[k]) || 0), 0) * 100);
  const grades = (config.codeQualityOptions || []).map(o => o.label);
  const gradeRange = grades.length > 1 ? `${grades[0]} → ${grades[grades.length - 1]}` : (grades[0] || "the configured grades");
  const WORKFLOW = [
    ["Set the evaluation period", "Choose a financial quarter and enter the start date. The suggested end is 84 days later. Edit either date before locking. The dates determine scoring, and the quarter label identifies the report."],
    ["Check capacity and time off", "The defaults are 90 points and 6 hours per productive day. Review the calendar totals under Active rules."],
    ["Lock the period", "Locking creates drafts every 14 days if there is just one open sprint with the default grade and no dates or work. You can set its number and nickname first. Unlock the period to add or remove sprints. Unlocking keeps existing entries."],
    ["Number the sprints", "Start at Sprint 001 or enter one to three digits in the first card. Entering 7 gives Sprint 007, Sprint 008 and so on. Locked numbers stay fixed. Edit later numbers individually. Optional nicknames appear in the summary and PDF. Chart labels use sprint numbers."],
    ["Record the developer and work", "Enter Employee ID before recording time off. Enter hours, a grade and ticket counts for each sprint. Fill in Tickets Assigned before Tickets Marked Closed. Efficiency and Issue Persistence share the closed count."],
    ["Lock each reviewed sprint", "Locking freezes the days and score at the current settings. Unlocking recalculates them under the active rules."],
    ["Choose a report", "Enter Employee ID, then open Reports. Choose Full evaluation for all sprints, including open ones. Provisional includes only locked sprints with productive days that fall entirely within the evaluation period and ended before today in India. After changing the period, unlock and re-lock any sprint with a partial or zero base. Filenames include the sprint range and generation date in IST."],
    ["Review the results", "Check the included base and score, then the seven charts. Growth compares the two most recent completed sprints as percentages of their bases. Consistency shows the range. The estimate applies the completed score-to-base ratio to the quarter base. Only completed sprints count towards the points still needed."],
    ["Add feedback", "Under Reports, review warnings and add optional observations and goals for the selected employee and report type. Notes clear on reload."],
    ["Sign and verify", configApiEnabled
      ? "At export, choose General user for an unsigned copy or Admin to review and sign. Enter your passkey only if signed out. Shared Admin exports save the signed file, scores and feedback to the selected developer’s private history. Scan the QR to confirm issuance. Choose the PDF to verify its contents. Verification sends only the scanned ID and the file fingerprint when provided."
      : "At export, choose General user for an unsigned copy or Admin to review and sign. Enter your local passphrase only if signed out. Verify PDF checks the signature only in this browser profile on this site. Clearing site data removes local signatures."],
  ];

  // Worked examples are computed against the *live* config so the multipliers and
  // achieved points shown here stay correct when bands/grades/weights are retuned.
  const B = 15; // illustrative sprint base points (e.g. 1.5 daily rate × 10 productive days)
  const bandMult = (pct, bands) => Number((getBand(pct, bands) || {}).multiplier) || 0;
  const midGrade = (config.codeQualityOptions || [])[1] || (config.codeQualityOptions || [])[0] || { label: "Satisfactory", multiplier: 1 };
  const round2 = (n) => (Math.round(n * 100) / 100);
  const ach = (weight, mult) => round2(B * (Number(weight) || 0) * mult);
  const mx = (n) => `${Number(n).toFixed(2)}×`;
  const phMult = bandMult(80, config.plannedHoursBands || []);
  const effMult = bandMult(80, config.efficiencyBands || []);
  const ipMult = bandMult(5, config.issuePersistBands || []);
  const cqMult = Number(midGrade.multiplier) || 0;
  const zeroIp = (Number(w.ip) || 0) === 0;

  const PARAMS = [
    {
      n: "Planned Hours", w: wpct(w.ph),
      formula: "(Completed hours + Collaboration hours) ÷ Allotted hours × 100, in this Sprint. Capped at 100%; rework excluded.",
      d: "Planned utilization of the developer's available time in the Sprint.",
      ex: `48 hrs logged of 60 allotted → 80%. The band covering 80% gives ${mx(phMult)}; for a ${B}-point sprint base, achieved = ${B} × ${wpct(w.ph)} × ${mx(phMult)} = ${ach(w.ph, phMult)} pts.`,
    },
    {
      n: "Code Quality", w: wpct(w.cq),
      formula: "Team-lead grade for this Sprint → multiplier, cross-checked against the CQI.",
      d: `Grades ${gradeRange}, each mapped to a multiplier.`,
      ex: `A "${midGrade.label}" grade → ${mx(cqMult)}; achieved = ${B} × ${wpct(w.cq)} × ${mx(cqMult)} = ${ach(w.cq, cqMult)} pts.`,
    },
    {
      n: "Efficiency", w: wpct(w.eff),
      formula: "Tickets Marked Closed (by Developer) ÷ Tickets Assigned, in this Sprint × 100. Zero assigned earns no credit.",
      d: "Delivery of assigned work in the Sprint.",
      ex: `40 Marked Closed of 50 Assigned → 80%. The band covering 80% gives ${mx(effMult)}; achieved = ${B} × ${wpct(w.eff)} × ${mx(effMult)} = ${ach(w.eff, effMult)} pts.`,
    },
    {
      n: "Issue Persistence", w: wpct(w.ip),
      formula: "Tickets Reopened ÷ Tickets Marked Closed (the same Marked-Closed value as Efficiency), in this Sprint × 100. Zero Marked Closed → worst band.",
      d: `Defect recurrence. Tickets are Reopened by Quality Assurance — on grounds such as failed acceptance criteria, regression bugs, unmet technical standards, or environment errors (not limited to these) — on QA's own evaluation or on the recommendation of Product Management, the Engineering Team Lead, or the Engineering Manager on similar grounds. Tickets Reopened counted in this Sprint may be tickets Marked Closed in this or an earlier Sprint that QA has since tested and reopened. Measured against the developer's Tickets Marked Closed in the Sprint${zeroIp ? "; retained but currently zero-weighted" : ""}.`,
      ex: `2 Reopened of 40 Marked Closed → 5%. The band covering 5% gives ${mx(ipMult)}; achieved = ${B} × ${wpct(w.ip)} × ${mx(ipMult)} = ${ach(w.ip, ipMult)} pts${zeroIp ? " (zero at the current 0% weight — give it weight and it contributes)" : ""}.`,
    },
  ];

  return (
    <div className="framework">
      <DocSection eyebrow="Framework" title="What This Is">
        <p className="doc-p">
          Scoring runs in your browser. <strong>Reloading clears the evaluation, including locked sprints.</strong>{" "}
          {configApiEnabled
            ? "Rules and calendar entries are public. Keep employee details out of these fields. The Worker checks your Admin passkey before showing developer usage or saving changes."
            : "Rules, calendars and restricted holiday usage stay in this browser. Set a local passphrase the first time you unlock Admin. Anyone with access to this browser profile can read its stored data."}
        </p>
      </DocSection>

      <DocSection eyebrow="How it works" title="Workflow">
        <ol className="doc-steps">
          {WORKFLOW.map(([t, d], i) => (
            <li key={i} className="doc-step">
              <span className="doc-step__num">{i + 1}</span>
              <div>
                <div className="doc-step__title">{t}</div>
                <div className="doc-step__desc">{d}</div>
              </div>
            </li>
          ))}
        </ol>
      </DocSection>

      <DocSection eyebrow="The model" title="Definitions">
        <DefRow term="Pro-rata base">
          A quarter is worth a base score (default 90 points). The daily rate = base ÷ productive
          days in the quarter. Each sprint earns base points = daily rate × its in-quarter productive days,
          so weight follows the days actually worked.
        </DefRow>
        <DefRow term="Productive days">
          Weekdays (Mon–Fri) in a range, excluding any marked holidays. Drives both allotted hours
          (capacity × days) and the pro-rata base.
        </DefRow>
        <DefRow term="Restricted holidays &amp; availability">
          Select one declared working day per developer per calendar year. A period spanning two
          years can show both dates in Availability. The day reduces sprint hours and base points
          while the quarter rate stays the same. Weekends and company holidays cannot be claimed.
          Clear the holiday first if a date edit would exclude it. Removing the sprint releases
          its claim. If saving fails, check Holiday usage in the Admin console before retrying.
        </DefRow>
        <DefRow term="Four parameters">
          <div className="doc-params">
            {PARAMS.map((p) => (
              <div key={p.n} className="doc-param">
                <div className="doc-param__head"><span>{p.n}</span><span className="doc-param__w">{p.w}</span></div>
                <div className="doc-param__desc">{p.d}</div>
                <div className="doc-param__formula mono">{p.formula}</div>
                <div className="doc-param__example"><strong>Example</strong> {p.ex}</div>
              </div>
            ))}
          </div>
          Each parameter's achieved points = base points × parameter weight × the reward-band
          multiplier for the recorded performance. The examples above are computed against the current
          configuration, so they track any change to the weights, bands, or grades.
        </DefRow>
        <DefRow term="Reward bands">
          Percentages are rounded to six decimal places for matching. An exact shared edge
          belongs to the lower band. The lowest band includes its minimum. A checked
          <strong> Below max </strong> gives its upper edge to the next band instead.
          With default settings, 30% of hours and 70% efficiency start the next band.
          Efficiency of 90.5% and 100% both earn 1.10×. Only values above 100% earn 1.30×.
          Issue Persistence of exactly 40% earns 0.30× before weighting.
        </DefRow>
        <DefRow term="Current multipliers">
          {[
            ["Planned Hours", config.plannedHoursBands],
            ["Code Quality", config.codeQualityOptions],
            ["Efficiency", config.efficiencyBands],
            ["Issue Persistence", config.issuePersistBands],
          ].map(([title, rows]) => (
            <p key={title}>
              <strong>{title}</strong><br />
              {rows.map(row => `${row.label} (${mx(row.multiplier)})`).join(" · ")}
            </p>
          ))}
        </DefRow>
        <DefRow term="Cross-quarter sprints">
          A sprint that spans the quarter boundary uses its full length for hours and percentages,
          but only its in-quarter productive days claim base points for this quarter.
        </DefRow>
        <DefRow term="Shared-boundary sprints (count-once)">
          Auto-generated sprints begin on the day the previous one ends. That shared day is counted
          only in the earlier sprint, so per-sprint days tile the quarter exactly and the base never
          over-allocates.
        </DefRow>
      </DocSection>

      <DocSection eyebrow="Guardrails" title="Constraints">
        <ul className="doc-list">
          <li>Parameter weights should sum to 100% (currently {weightSum}%). Admin flags any deviation.</li>
          <li>A sprint with no hours and no tickets scores zero — the default grade never awards free points.</li>
          <li>Zero assigned tickets earns no efficiency credit (0×), distinct from closing 0 of N assigned.</li>
          <li>If the selected grade is renamed or removed, an open sprint earns zero Code Quality points. Select a grade to enable sprint locking and full PDF export.</li>
          <li>Correct reversed dates before locking a sprint or exporting the full report. Unfinished drafts do not block a provisional report.</li>
          <li>Signatures are stored separately from the PDF. Open Reports and use Verify PDF to check the file. A failed match can mean the file is unsigned, changed or from another calculator.</li>
          <li>Restricted holidays come only from the admin-declared pool; at most one per developer per calendar year — enforced within the evaluation and remembered across quarters by Employee ID.</li>
          <li>Remaining quarter allocation is clamped at zero — it never reads negative.</li>
          <li>A band or grade group can never be fully emptied; the last entry cannot be removed.</li>
          <li>Dates are parsed in local time to avoid timezone day-shifts; report text is sanitised for the PDF font.</li>
        </ul>
      </DocSection>

      <DocSection eyebrow="Admin" title="Rules and calendar data">
        <ul className="doc-list">
          <li>Sign in and open Scoring rules to edit weights, band bounds, labels, multipliers and grades. A blank upper bound leaves a band open-ended.</li>
          <li>Import JSON under Evaluation Parameters reads a scoring configuration. Company holidays in this file must be YYYY-MM-DD strings. Use Import &amp; export for named holidays, the restricted pool and developer usage.</li>
          <li>Older configurations upgrade matching default labels and ranges once. Custom multipliers and renamed or re-ranged rows are preserved. Efficiency rows stay together if migrating only some would split a shared edge. Check the thresholds after importing custom rules.</li>
          <li>Developer usage contains identifying information. Keep exports private and sign out when finished.</li>
        </ul>
      </DocSection>

      <DocSection eyebrow="Transparency" title="Version History">
        <div className="doc-versions">
          {CHANGELOG.map((v) => (
            <div key={v.version} className="doc-version">
              <div className="doc-version__head">
                <span className={`doc-version__tag doc-version__tag--${v.type}`}>v{v.version}</span>
                <span className="doc-version__title">{v.title}</span>
                <span className="doc-version__date">{v.date}</span>
                {v.version === APP_VERSION && <span className="doc-version__current">current</span>}
              </div>
              <ul className="doc-list doc-list--tight">
                {v.changes.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </DocSection>
    </div>
  );
}
