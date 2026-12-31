import pactap from "../pactap.svg";
import mark from "../pactap-mark.svg";
import { lazy, Suspense } from "react";
import { useConfig } from "../configStore.jsx";
import { Boundary } from "../ErrorBoundary.jsx";
import { AdminUnlock } from "./AdminUnlock.jsx";
import { DeveloperDirectory } from "./DeveloperDirectory.jsx";
import { SettingsPanel } from "./SettingsPanel.jsx";
import { HolidayManager } from "./HolidayManager.jsx";
import { DevUsagePanel } from "./DevUsagePanel.jsx";
import { BulkIOPanel } from "./BulkIOPanel.jsx";
import "./AdminConsole.css";

const ReportHistory = lazy(() => import("./ReportHistory.jsx").then(m => ({ default: m.ReportHistory })));

const sections = [
  ["developers", "Developers", "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a4 4 0 0 1 0 7.6M22 21v-2a4 4 0 0 0-3-3.87"],
  ["reports", "Report archive", "M3 4h18v4H3zM5 8v12h14V8M10 12h4"],
  ["scoring", "Scoring rules", "M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M14 4v4M9 10v4M16 16v4"],
  ["calendar", "Holiday calendar", "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"],
  ["usage", "Holiday usage", "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6"],
  ["data", "Import & export", "M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4"],
];

export function AdminConsole({ page, directory, developer, onResume, onDownload, onCloseHistory, onSignOut, year, theme }) {
  const { unlocked, configApiEnabled, configSync } = useConfig();
  if (!unlocked) return <AdminUnlock />;

  const pages = configApiEnabled ? sections : sections.slice(2);
  const [current, title] = pages.find(([key]) => key === page) || pages[0];
  const people = directory.developers;
  const count = people.filter(d => d.active && !d.pending).length;
  const pending = people.filter(d => d.pending).length;

  return <div className="admin-shell">
    <aside className="admin-rail">
      <div className="admin-wordmark"><picture className="pactap-logo"><source media="(max-width: 1279px)" srcSet={mark} /><img src={pactap} alt="Pactap" /></picture><span>Admin console</span></div>
      <nav className="admin-nav" aria-label="Administration">
        {pages.map(([key, name, path]) => (
          <a key={key} title={name} aria-label={name} href={"#admin/" + key} aria-current={key === current ? "page" : undefined}
            onClick={key === "reports" ? onCloseHistory : undefined}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
            <span>{name}</span>
          </a>
        ))}
      </nav>
      <a className="admin-return" aria-label="Back to calculator" title="Back to calculator" href="#workspace"><span aria-hidden="true">←</span><span>Back to calculator</span></a>
    </aside>
    <main className="admin-main">
      <header className="admin-heading">
        <div><div className="eyebrow">{configApiEnabled ? "Shared administration" : "Local administration"}</div>
          <h1>{title}</h1></div>
        <div>{theme}<button className="btn" onClick={onSignOut}>Sign out</button></div>
      </header>
      {!configApiEnabled && <p className="admin-notice">This browser uses local settings. Connect a shared Worker to manage developer profiles and save reports.</p>}
      {configApiEnabled && current !== "scoring" && ["conflict", "error", "saving"].includes(configSync) &&
        <p role="status" className="admin-notice">{configSync === "saving" ? "Saving settings…" :
          <>Settings have not synced. <a href="#admin/scoring">Review changes</a></>}</p>}
      {current === "developers" && !directory.loading && !directory.error &&
        <div className="admin-totals" aria-label="Developer counts">
          {[[count, "Active"], [pending, "Pending"], [people.length - count - pending, "Inactive"]].map(([value, label]) =>
            <div key={label}><strong>{value}</strong> {label}</div>)}
        </div>}
      <Boundary label={title} key={current}>
        {current === "developers" && <DeveloperDirectory {...directory} />}
        {current === "reports" && (developer ?
          <Suspense fallback={<p role="status">Loading history…</p>}>
            <ReportHistory key={developer.id + ":" + developer.revision} developer={developer}
              onResume={onResume} onDownload={onDownload} onClose={onCloseHistory} />
          </Suspense> : <DeveloperDirectory {...directory} archiveOnly />)}
        {current === "scoring" && <SettingsPanel />}
        {current === "calendar" && <HolidayManager defaultYear={year} />}
        {current === "usage" && <DevUsagePanel directory={configApiEnabled ? directory : null} />}
        {current === "data" && <BulkIOPanel />}
      </Boundary>
    </main>
  </div>;
}
