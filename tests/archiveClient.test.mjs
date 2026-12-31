import test from "node:test";
import assert from "node:assert/strict";
import { archivePdf, fetchOriginalPdf, originalPdf } from "../src/archiveClient.js";
import { fingerprint } from "../src/reportSignatures.js";

test("retry only downloads the verified original, including after confirmation", async () => {
  const original = new Blob(["%PDF-1.4\noriginal"]);
  const pdf = btoa(await original.text());
  const sha256 = await fingerprint(original);
  const saved = { verified: true, pdf, sha256, id: "winner", filename: "original.pdf", duplicate: true };
  const snapshot = { developer: { id: "d", revision: 3 } };
  let calls = 0;
  const request = async (path, body) => {
    calls++;
    assert.equal(path, "/archive");
    assert.equal(body.developerId, "d");
    assert.equal(body.developerRevision, 3);
    assert.equal(body.reviewedRevision, 2);
    assert.equal(atob(body.pdf), "%PDF-1.4\nretry");
    if (calls === 1) {
      assert.equal(body.expectedRevision, undefined);
      return { conflict: true, revision: 2, previous: { version: 1 } };
    }
    assert.equal(body.reason, "Reviewed");
    assert.equal(body.expectedRevision, 2);
    return saved;
  };
  const file = await archivePdf(request, snapshot, new Blob(["%PDF-1.4\nretry"]), "retry.pdf",
    previous => previous.version === 1 && "Reviewed", 2);
  assert.equal(await file.blob.text(), await original.text());
  assert.equal(file.filename, "original.pdf");
  assert.equal(file.duplicate, true);
  await assert.rejects(originalPdf({ ...saved, pdf: btoa("changed") }), /integrity/);
  await assert.rejects(originalPdf({ ...saved, verified: false }), /integrity/);
});

test("download previous is bound to the selected report and developer revision", async () => {
  const developer = { id: "d", revision: 3 };
  const sha256 = await fingerprint(new Blob(["original"]));
  const report = { id: "previous", sha256 };
  const request = async (path, body) => {
    assert.equal(path, "/archive");
    assert.deepEqual(body, { action: "download", developerId: "d", developerRevision: 3, reportId: "previous" });
    return { ...report, verified: true, filename: "previous.pdf", pdf: btoa("original") };
  };
  const file = await fetchOriginalPdf(request, developer, report);
  assert.equal(await file.blob.text(), "original");
  await assert.rejects(fetchOriginalPdf(request, developer, { ...report, sha256: "changed" }), /does not match/);
});

test("a concurrent first report requires reviewing the new history before any retry", async () => {
  const request = async (_, body) => {
    assert.equal(body.reviewedRevision, 0);
    return { conflict: true, revision: 1, previous: {} };
  };
  await assert.rejects(archivePdf(request, { developer: { id: "d", revision: 3 } },
    new Blob(["retry"]), "new.pdf", () => assert.fail("stale comparison"), 0), /History changed/);
});

test("cancelled version does not reissue or fall through to unsigned download", async () => {
  const result = await archivePdf(async () => ({ conflict: true, revision: 2, previous: {} }),
    { developer: { id: "d", revision: 3 } }, new Blob(["retry"]), "new.pdf", () => null);
  assert.equal(result, null);
});
