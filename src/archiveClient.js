import { fingerprint, validatePdf } from "./reportSignatures.js";

export async function originalPdf(record) {
  if (typeof record?.pdf !== "string" || record.pdf.length > Math.ceil(5 * 1024 * 1024 / 3) * 4 ||
      typeof record.filename !== "string" || !/^[^\\/:*?"<>|\u0000-\u001f]{1,214}\.pdf$/i.test(record.filename)) {
    throw new Error("Invalid download response. Refresh report history and retry.");
  }
  let binary;
  try { binary = atob(record.pdf); }
  catch { throw new Error("Could not read the archived PDF. Retry from report history."); }
  const blob = new Blob([Uint8Array.from(binary, c => c.charCodeAt(0))], { type: "application/pdf" });
  if (record.verified !== true || await fingerprint(blob) !== record.sha256) {
    throw new Error("The archived PDF failed its integrity check.");
  }
  await validatePdf(blob);
  return { blob, filename: record.filename, duplicate: record.duplicate === true };
}

export async function fetchOriginalPdf(request, developer, report) {
  const saved = await request("/archive", { action: "download", developerId: developer.id,
    developerRevision: developer.revision, reportId: report.id });
  if (saved.id !== report.id || saved.sha256 !== report.sha256) throw new Error("The original does not match the selected report.");
  return originalPdf(saved);
}

export async function archivePdf(request, snapshot, blob, filename, review, period, verificationId) {
  const reviewedRevision = period?.revision;
  if (verificationId && !Number.isSafeInteger(reviewedRevision)) throw new Error("Review the saved reports before issuing a PDF.");
  if (blob.size > 5 * 1024 * 1024) throw new Error("This PDF exceeds the 5 MiB archive limit. Reduce the report range.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  const body = {
    action: "save", developerId: snapshot.developer.id, developerRevision: snapshot.developer.revision,
    snapshot, filename, pdf: btoa(binary), reviewedRevision, verificationId,
  };
  let record = await request("/archive", body);
  if (record.conflict) {
    if (reviewedRevision !== undefined && reviewedRevision !== record.revision) {
      throw new Error("History changed. Review the latest version and retry.");
    }
    const previous = period?.reports.find(r => r.id === record.previous?.id);
    if (period && !previous) throw new Error("The prior report did not match the reviewed history. Refresh before retrying.");
    const reason = review(previous ?? record.previous)?.trim();
    if (!reason) return null;
    record = await request("/archive", { ...body, expectedRevision: record.revision, reason });
    if (record.conflict) throw new Error("History changed. Review the latest version and retry.");
  }
  if (record.duplicate === true && !period?.reports.some(r => !r.withdrawn && r.id === record.id && r.sha256 === record.sha256)) {
    throw new Error("The returned original did not match the reviewed history. Refresh before retrying.");
  }
  if (verificationId && record.duplicate !== true &&
      (record.verificationId !== verificationId || await fingerprint(blob) !== record.sha256)) {
    throw new Error("QR registration was not confirmed. Check report history before retrying.");
  }
  return originalPdf(record);
}
