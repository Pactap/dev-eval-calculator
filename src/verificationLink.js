import qrcode from "qrcode-generator";

// The QR only opens the file picker. Verification still requires the exact PDF.
export function verificationLink({ origin, pathname }) {
  const verificationUrl = origin + pathname + "#verify";
  const code = qrcode(0, "M");
  code.addData(verificationUrl);
  code.make();
  const canvas = document.createElement("canvas");
  const scale = 5;
  canvas.width = canvas.height = (code.getModuleCount() + 8) * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(4 * scale, 4 * scale);
  code.renderTo2dContext(ctx, scale);
  return { verificationUrl, verificationQr: canvas.toDataURL("image/png") };
}
