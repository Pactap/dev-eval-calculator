import qrcode from "qrcode-generator";

export function verificationLink({ origin, pathname }, reportId) {
  const verificationUrl = origin + pathname + "#verify/" + reportId;
  const code = qrcode(0, "M");
  code.addData(verificationUrl);
  code.make();
  const canvas = document.createElement("canvas");
  const scale = 5;
  canvas.width = canvas.height = (code.getModuleCount() + 8) * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not draw the verification code. Retry in a supported browser.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(4 * scale, 4 * scale);
  code.renderTo2dContext(ctx, scale);
  return { verificationUrl, verificationQr: canvas.toDataURL("image/png") };
}
