import { fingerprint } from "./reportSignatures.js";

export async function originalPdf(record) {
  const blob = new Blob([Uint8Array.from(atob(record.pdf), c => c.charCodeAt(0))], { type: "application/pdf" });
  if (!record.verified || !record.filename || await fingerprint(blob) !== record.sha256) {
    throw new Error("The archived PDF failed its integrity check.");
  }
  return { blob, filename: record.filename, duplicate: !!record.duplicate };
}

export async function fetchOriginalPdf(request, developer, report) {
  const saved = await request("/archive", { action: "download", developerId: developer.id,
    developerRevision: developer.revision, reportId: report.id });
  if (saved.id !== report.id || saved.sha256 !== report.sha256) throw new Error("The original does not match the selected report.");
  return originalPdf(saved);
}

export async function archivePdf(request, snapshot, blob, filename, review, reviewedRevision) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  const body = {
    action: "save", developerId: snapshot.developer.id, developerRevision: snapshot.developer.revision,
    snapshot, filename, pdf: btoa(binary), reviewedRevision,
  };
  let record = await request("/archive", body);
  if (record.conflict) {
    if (reviewedRevision !== undefined && reviewedRevision !== record.revision) {
      throw new Error("History changed. Review the latest version and retry.");
    }
    const reason = review(record.previous)?.trim();
    if (!reason) return null;
    record = await request("/archive", { ...body, expectedRevision: record.revision, reason });
    if (record.conflict) throw new Error("History changed. Review the latest version and retry.");
  }
  return originalPdf(record);
}
