import { useEffect, useId, useRef, useState } from "react";
import { useConfig } from "../configStore.jsx";
import { useNotify } from "../notify.jsx";
import { canonicalEmpId, isValidEmpId, normalizeEmpId } from "../restrictedHolidays.js";
import { formatDate, istDate } from "../utils.js";
import "./DeveloperDirectory.css";

const fullName = d => [d.firstName, d.lastName].join(" ").trim();
const normalize = text => text.trim().toLowerCase().replace(/\s+/g, " ");
const label = d => [fullName(d), d.empId, d.designation].join(" · ");
const statusOf = d => !d.active ? "Inactive" : d.pending ? "Pending" : "Active";
const maskedEmail = d => d.email.replace(/^(.).*@/, "$1•••@");

function search(developers, query) {
  const name = normalize(query);
  const id = isValidEmpId(query) && canonicalEmpId(query);
  return developers.filter(d => normalize(fullName(d)).includes(name) || (id && d.empId.includes(id)));
}

export function DeveloperPicker({ developers = [], selected, onSelect, onHistory, onManage, loading, error, onRefresh, disabled }) {
  const list = useId();
  const [query, setQuery] = useState(null);
  const [index, setIndex] = useState(-1);
  const current = useRef(null);
  const open = query !== null && !disabled && !error && !loading;
  const matches = open ? search(developers, query) : [];
  const options = matches.filter(d => statusOf(d) === "Active");
  const hidden = matches.length - options.length;

  useEffect(() => { current.current?.scrollIntoView({ block: "nearest" }); }, [index]);

  function reset(value) {
    setIndex(-1);
    setQuery(value);
  }

  function choose(developer) {
    reset(null);
    onSelect(developer);
  }

  function navigate(e) {
    if (e.nativeEvent.isComposing) return;
    if (!open && e.key.length === 1 && !e.ctrlKey && !e.metaKey) e.currentTarget.select();
    if (e.key === "Escape") reset(null);
    else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (options[index]) choose(options[index]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) reset("");
      else if (options.length) setIndex(e.key === "ArrowDown" ? Math.min(index + 1, options.length - 1)
        : index < 0 ? options.length - 1 : Math.max(index - 1, 0));
    }
  }

  return (
    <div className="dev-picker">
      <div className="dev-picker__field">
        <input className="input" autoComplete="off" role="combobox" aria-label="Select developer"
          aria-expanded={open} aria-autocomplete="list" aria-controls={open ? list : undefined}
          aria-activedescendant={options[index] ? list + index : undefined}
          placeholder="Search by name or employee ID" disabled={disabled || loading || !!error}
          title={selected ? label(selected) : undefined}
          value={open ? query : selected ? label(selected) : ""}
          onFocus={() => reset("")} onClick={() => { if (!open) reset(""); }}
          onChange={e => reset(e.target.value)} onBlur={() => reset(null)} onKeyDown={navigate} />
        {open && <div className="dev-picker__menu" onMouseDown={e => e.preventDefault()}>
          <div role="listbox" id={list} aria-label="Active developers">
            {options.map((d, i) => (
              <div role="option" key={d.id} id={list + i} aria-selected={d.id === selected?.id}
                ref={i === index ? current : null} className={i === index ? "is-focused" : ""}
                onClick={() => choose(d)}>
                <strong>{label(d)}</strong> <span>{maskedEmail(d)}</span>
              </div>
            ))}
          </div>
          {(!options.length || hidden > 0) && <div role="status">
            {!options.length && "No active matches. "}
            {hidden > 0 && `${hidden} inactive or pending. See Admin → Developers.`}
          </div>}
        </div>}
      </div>
      {selected && onHistory && <button type="button" className="btn" disabled={disabled} onClick={() => onHistory(selected)}>Report history</button>}
      {onManage && <button type="button" className="btn" disabled={disabled} onClick={onManage}>Manage developers</button>}
      {error && <button type="button" className="btn" disabled={loading} onClick={onRefresh}>Retry</button>}
      {(loading || error || !developers.length) && <div role="status">
        {loading ? "Loading developers…" : error ? "Directory unavailable. " + error : "No developers yet. Add one in Admin → Developers."}
      </div>}
    </div>
  );
}

const fields = {
  firstName: "First name", lastName: "Last name", empId: "Employee ID",
  email: "Email ID", designation: "Designation", doj: "Date of joining",
};

function DeveloperForm({ action, developer, developers, onSave, onClose, disabled }) {
  const { rhLedger, sessionActive } = useConfig();
  const notify = useNotify();
  const [profile, setProfile] = useState(() => ({
    ...Object.fromEntries(Object.keys(fields).map(key => [key, developer?.[key] || ""])),
    mononym: !!developer?.mononym,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const creating = action === "create";
  const editing = creating || action === "edit";
  const id = isValidEmpId(profile.empId) ? canonicalEmpId(profile.empId) : "";
  const today = istDate(new Date());
  const correction = action === "edit" && (developer.empId !== id || developer.doj !== profile.doj);
  const duplicates = creating && fullName(profile) ? developers.filter(d => normalize(fullName(d)) === normalize(fullName(profile))) : [];
  const ledgerKey = normalizeEmpId(id);
  const usage = creating && Object.hasOwn(rhLedger || {}, ledgerKey) ? Object.values(rhLedger[ledgerKey]) : [];

  async function save(event) {
    event.preventDefault();
    if (saving || disabled) return;
    const data = new FormData(event.currentTarget);
    try {
      if (!id) throw new Error("Use letters A–Z and digits for the employee ID, with optional spaces or hyphens.");
      if (editing && Object.keys(fields).some(key => !(key === "lastName" && profile.mononym) && !profile[key].trim())) {
        throw new Error("Complete the profile. Required fields cannot contain only spaces.");
      }
      if (data.has("reason") && !data.get("reason").trim()) throw new Error("Explain the change before saving.");
      setSaving(true);
      setError("");
      const result = await onSave({
        action, id: developer?.id, revision: developer?.revision, profile: editing ? profile : undefined,
        effectiveDate: data.get("effectiveDate") || profile.doj, reason: data.get("reason") || "",
        reviewed: data.has("reviewed"), reviewedUsage: usage.length ? rhLedger[ledgerKey] : undefined,
        endEmployment: data.has("endEmployment"),
      });
      if (!sessionActive()) return;
      notify.success({ create: "Developer added.", edit: "Profile updated.", deactivate: "Developer deactivated.", reactivate: "Developer reactivated." }[action]);
      onClose(result.developer);
    } catch (e) {
      if (!sessionActive()) return;
      notify.error("Profile not confirmed. Review the details in Developers.");
      setError(e.message);
    } finally { setSaving(false); }
  }

  return (
    <form autoComplete="off" onSubmit={save} onChange={() => setError("")} aria-busy={saving}>
      <fieldset disabled={saving || disabled}>
        <legend>{creating ? "Add developer" : `${action[0].toUpperCase() + action.slice(1)} · ${label(developer)}`}</legend>
        <div className="directory__fields">
          {editing && Object.entries(fields).map(([key, name]) => (
            <div key={key}>
              <label>
                <span className="label">{name}</span>
                <input required className="input" value={profile[key]} maxLength={256}
                  type={key === "doj" ? "date" : key === "email" ? "email" : "text"}
                  disabled={key === "lastName" && profile.mononym}
                  aria-invalid={key === "empId" && !!profile.empId && !id}
                  list={key === "designation" ? "directory-roles" : undefined}
                  onChange={e => setProfile({ ...profile, [key]: e.target.value })} />
              </label>
              {key === "lastName" && <label><input type="checkbox" checked={profile.mononym}
                onChange={e => setProfile({ ...profile, mononym: e.target.checked, lastName: "" })} /> Single name</label>}
              {key === "empId" && id && <span>Saved as <strong>{id}</strong></span>}
              {key === "doj" && profile.doj > today && <span>Pending until the joining date in India.</span>}
            </div>
          ))}
          <datalist id="directory-roles">
            {[...new Set(developers.map(d => d.designation))].map(role => <option key={role} value={role} />)}
          </datalist>
          {!creating && <label><span className="label">Effective date</span>
            <input required className="input" type="date" name="effectiveDate" defaultValue={today} max={today} />
          </label>}
          {(!editing || correction || usage.length > 0) && <label><span className="label">Reason</span>
            <input required className="input" name="reason" maxLength={256} />
          </label>}
        </div>
        {action === "deactivate" && <label><input type="checkbox" name="endEmployment" /> End employment on this date. Otherwise only hide the listing.</label>}
        {(correction || duplicates.length > 0 || usage.length > 0) && <div className="directory__review" key={JSON.stringify([profile, usage])}>
          {correction && <div>Previously {developer.empId}, joined {formatDate(developer.doj)}. The original ID stays reserved. Review the report history and holiday claims before saving.</div>}
          {duplicates.map(d => <div key={d.id}>Same name · {label(d)} · {maskedEmail(d)} · {statusOf(d)}</div>)}
          {usage.map(row => <div key={row.date}>Existing holiday claim for {id} · {row.name} · {formatDate(row.date)}. Saving links this claim to the new profile.</div>)}
          <label><input required type="checkbox" name="reviewed" /> I reviewed these records</label>
        </div>}
        {error && <div role="alert" className="settings-panel__error">{error}</div>}
        <div className="directory__actions">
          <button className="btn" type="button" onClick={() => onClose()}>Cancel</button>
          <button className="btn btn--primary">{saving ? "Saving…" : editing ? "Save developer" : "Confirm " + action}</button>
        </div>
      </fieldset>
    </form>
  );
}

export function DeveloperDirectory({ developers = [], loading, error, disabled, onSave, onRefresh, onHistory, archiveOnly = false }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(archiveOnly ? "All" : "Active");
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState("");
  const matches = search(developers, query);
  const rows = matches.filter(d => filter === "All" || statusOf(d) === filter);
  const busy = loading || disabled || !!error;

  function close(saved) {
    setForm(null);
    if (saved) {
      setQuery("");
      setFilter(statusOf(saved));
      setMessage("Saved " + label(saved));
    }
  }

  return (
    <section className="card directory" id="developers" aria-label={archiveOnly ? "Find reports" : "Developers"}>
      <div className="panel-heading">
        <div><h2>{archiveOnly ? "Find reports by developer" : "Developer profiles"}</h2></div>
        {!form && <div className="directory__actions">
          <button className="btn" disabled={loading || disabled} onClick={onRefresh}>Refresh</button>
          {!archiveOnly && <button className="btn btn--primary" disabled={busy} onClick={() => setForm({ action: "create" })}>Add developer</button>}
        </div>}
      </div>
      {error && <div role="alert" className="settings-panel__error">Directory unavailable. {error}</div>}
      {form ? <DeveloperForm {...form} developers={developers} onSave={onSave} onClose={close} disabled={busy} />
        : loading ? <div role="status">Loading developers…</div> : !error && <>
          <div className="directory__actions">
            <input className="input" type="search" aria-label="Search developers" placeholder="Search by name or employee ID"
              value={query} onChange={e => setQuery(e.target.value)} />
            <select className="input" aria-label="Developer status" value={filter} onChange={e => setFilter(e.target.value)}>
              {["Active", "Pending", "Inactive", "All"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div role="status">
            {message && <div className="positive">{message}</div>}
            {!developers.length ? archiveOnly ? <>Create a <a href="#admin/developers">developer profile</a> before saving reports.</> : "No developers yet. Add the first developer to get started." :
              `${rows.length} of ${matches.length} matching developers shown`}
          </div>
          <div className="directory__list">
            {rows.map(d => <article key={d.id} aria-label={label(d)}>
              <div className="directory__actions">
                <div><strong>{label(d)}</strong><div>{statusOf(d)} · {maskedEmail(d)} · Joined {formatDate(d.doj)}</div></div>
                {onHistory && <button className="btn btn--sm" disabled={busy} onClick={() => onHistory(d)}>Report history</button>}
                {!archiveOnly && <><button className="btn btn--sm" disabled={busy} onClick={() => setForm({ action: "edit", developer: d })}>Edit</button>
                <button className={"btn btn--sm" + (d.active ? " btn--danger" : "")} disabled={busy}
                  onClick={() => setForm({ action: d.active ? "deactivate" : "reactivate", developer: d })}>
                  {d.active ? "Deactivate" : "Reactivate"}
                </button></>}
              </div>
              {!archiveOnly && <details>
                <summary>Profile history</summary>
                {d.intervals?.map(i => <div key={i.start}>Employment · {formatDate(i.start)} – {i.end ? formatDate(i.end) : "Present"}</div>)}
                {d.history?.map(h => <div key={h.revision}>{formatDate(h.effectiveDate)} · {h.action} · {label(h.profile)} · {maskedEmail(h.profile)} · Joined {formatDate(h.profile.doj)}
                  {h.reason && " · " + h.reason}</div>)}
              </details>}
            </article>)}
          </div>
        </>}
    </section>
  );
}
