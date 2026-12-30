import { canonicalEmpId, isValidEmpId, normalizeEmpId } from "../src/restrictedHolidays.js";
import { isISODate, istDate } from "../src/utils.js";
import { DOCUMENT_LIMIT } from "./storage.js";

const error = (message, status = 400) => Response.json({ message }, { status });
const conflict = message => error(message, 409);
const fullName = p => (p.firstName + " " + p.lastName).trim().toLowerCase().replace(/\s+/g, " ");
const shortText = value => typeof value === "string" && value.length <= 256 && !/[\u0000-\u001f\u007f]/.test(value);
const tooLarge = value => new TextEncoder().encode(JSON.stringify(value)).length > DOCUMENT_LIMIT;

function validatedProfile(input) {
  if (!input || !isValidEmpId(input.empId) || !isISODate(input.doj)) return null;
  const { firstName, lastName = "", email, designation, mononym = false } = input;
  if (![firstName, lastName, email, designation].every(shortText) || !firstName.trim() ||
      typeof mononym !== "boolean" || mononym !== !lastName.trim() || !designation.trim() ||
      !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim())) return null;
  return {
    firstName: firstName.trim(), lastName: lastName.trim(), mononym, empId: canonicalEmpId(input.empId),
    email: email.trim(), designation: designation.trim(), doj: input.doj,
  };
}

export async function readDevelopers(store) {
  const developers = await store.ctx.storage.get("developers") ?? [];
  const today = istDate(new Date());
  for (const developer of developers) developer.pending = developer.active && developer.intervals.at(-1).start > today;
  return developers;
}

export async function updateDirectory(store, data, ledger, ledgerTag) {
  const { action, effectiveDate, reviewed, endEmployment = false } = data ?? {};
  if (!["create", "edit", "deactivate", "reactivate"].includes(action)) return error("Choose a directory action.");
  const developers = await readDevelopers(store);
  const creating = action === "create";
  const previous = creating ? null : developers.find(d => d.id === data.id);
  if (!creating && (!previous || previous.revision !== data.revision)) {
    return conflict("Developer record changed. Refresh and review the latest profile.");
  }
  if ((action === "deactivate" && !previous.active) || (action === "reactivate" && previous.active)) {
    return conflict("Developer is already in that state.");
  }
  const profile = validatedProfile(creating || action === "edit" ? data.profile : previous);
  if (!profile) return error("Check the name, employee ID, work email, designation and joining date.");
  if (!creating && (!isISODate(effectiveDate) || effectiveDate > istDate(new Date()))) {
    return error("Choose an effective date no later than today in India.");
  }
  if (typeof endEmployment !== "boolean" || (endEmployment && action !== "deactivate")) {
    return error("Only deactivation can end employment.");
  }
  const { empId, email, doj } = profile;
  const renumber = !creating && previous.empId !== empId;
  const correction = renumber || (!creating && previous.doj !== doj);
  const reason = data.reason ?? "";
  if (!shortText(reason) || ((correction || action === "deactivate" || action === "reactivate") && !reason.trim())) {
    return error("Provide a reason of up to 256 characters.");
  }
  if (correction && reviewed !== true) return error("Review the employee ID or joining date correction first.");
  const active = action === "edit" ? previous.active : action !== "deactivate";
  for (const other of developers) {
    if (other === previous) continue;
    if (other.empId === empId || other.aliases.includes(empId)) return conflict("That employee ID is already reserved.");
    if (active && other.active && other.email.toLowerCase() === email.toLowerCase()) {
      return conflict("That work email is already used by an active developer.");
    }
    if (creating && reviewed !== true && fullName(profile) === fullName(other)) {
      return conflict("Review the existing developer with this name before creating another.");
    }
  }

  const intervals = previous?.intervals ?? [{ start: doj, end: null }];
  if (intervals[0].end && doj > intervals[0].end) return error("Joining date follows the end of employment.");
  intervals[0].start = doj;
  const current = intervals.at(-1);
  if (endEmployment) {
    if (effectiveDate < current.start) return error("Employment cannot end before it starts.");
    current.end = effectiveDate;
  }
  if (action === "reactivate" && current.end) {
    if (effectiveDate <= current.end) return error("Return date must follow the prior employment interval.");
    intervals.push({ start: effectiveDate, end: null });
  }

  const key = normalizeEmpId(empId);
  const oldKey = renumber ? normalizeEmpId(previous.empId) : key;
  const usage = Object.hasOwn(ledger, oldKey) && ledger[oldKey];
  if (creating || renumber) {
    for (const [id, years] of Object.entries(ledger)) {
      if (id !== key && (normalizeEmpId(id) === key || Object.values(years).some(row => normalizeEmpId(row.empId) === key))) {
        return conflict("Resolve the conflicting legacy holiday record before assigning this employee ID.");
      }
    }
    if (renumber && Object.hasOwn(ledger, key)) return conflict("The new employee ID has separate holiday usage. Review it first.");
    if (usage && Object.values(usage).some(row => row.empId && (!isValidEmpId(row.empId) || normalizeEmpId(row.empId) !== oldKey))) {
      return conflict("Resolve the conflicting holiday employee IDs before continuing.");
    }
    if (creating && usage && (reviewed !== true || !reason.trim() || JSON.stringify(data.reviewedUsage) !== JSON.stringify(usage))) {
      return conflict("Review the current legacy holiday usage and provide a reason before linking it.");
    }
  }

  const revision = (previous?.revision ?? 0) + 1;
  const event = {
    revision, action, profile, effectiveDate: creating ? doj : effectiveDate, reason: reason.trim(),
    endEmployment, reviewed: reviewed === true, at: new Date().toISOString(),
  };
  const developer = {
    ...profile, id: previous?.id ?? crypto.randomUUID(), revision, intervals, active,
    pending: active && intervals.at(-1).start > istDate(new Date()),
    aliases: renumber ? [...previous.aliases.filter(id => id !== empId), previous.empId] : previous?.aliases ?? [],
    history: [...(previous?.history ?? []), event],
  };
  if (creating) developers.push(developer);
  else developers[developers.indexOf(previous)] = developer;
  if (tooLarge(developers)) return error("Directory storage limit reached.", 413);
  if ((creating || renumber) && usage) {
    delete ledger[oldKey];
    for (const row of Object.values(usage)) row.empId = empId;
    ledger[key] = usage;
    if (tooLarge(ledger)) return error("Holiday ledger storage limit reached.", 413);
    // A single multi-key put leaves both the person and their quota intact on failure.
    ledgerTag = await store.write("rhLedger", ledger, { developers });
  } else {
    await store.ctx.storage.put("developers", developers);
  }
  return Response.json({ developers, developer, ledger, ledgerTag });
}

function eligible(developer, key, entry) {
  return developer?.active && !developer.pending && normalizeEmpId(developer.empId) === key &&
    entry.empId === developer.empId && developer.intervals.some(({ start, end }) =>
      start <= entry.date && (!end || entry.date <= end));
}

export async function validateClaim(store, data) {
  const developer = (await readDevelopers(store)).find(d => d.id === data.developerId);
  if (!eligible(developer, data.devKey, data.entry) || developer.revision !== data.developerRevision ||
      (data.previous && data.previous.devKey !== data.devKey)) {
    return conflict("Select the current active developer and a date within their employment.");
  }
}

export async function validateUsageImport(store, before, after) {
  const byKey = new Map((await readDevelopers(store)).map(d => [normalizeEmpId(d.empId), d]));
  for (const [key, years] of Object.entries(after)) {
    for (const [year, entry] of Object.entries(years)) {
      if (Object.hasOwn(before, key) && JSON.stringify(before[key][year]) === JSON.stringify(entry)) continue;
      if (!eligible(byKey.get(key), key, entry)) return conflict("Review unmatched employee IDs and employment dates before importing usage.");
    }
  }
}
