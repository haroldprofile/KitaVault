/**
 * Generates a deterministic 8-character alphanumeric Verification ID (KV-XXXXXXXX)
 * from receipt fields so exported images & emails carry a tamper-evident fingerprint.
 */
export function generateReceiptVerificationCode(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  const part2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  return `KV-${part1}${part2}`;
}

/**
 * Burns a repeating diagonal anti-tamper watermark grid and a bottom security strip
 * directly into the exported receipt PNG so the image cannot be trivially altered.
 */
export function applyAntiTamperWatermark(
  sourceCanvas: HTMLCanvasElement,
  watermarkText: string,
  securityCode: string
): string {
  const stripHeight = 44;
  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height + stripHeight;

  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas.toDataURL('image/png');

  // Draw original captured receipt
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(sourceCanvas, 0, 0);

  // Diagonal repeating watermark grid across the entire receipt surface
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, sourceCanvas.width, sourceCanvas.height);
  ctx.clip();

  const angle = (-28 * Math.PI) / 180;
  ctx.translate(sourceCanvas.width / 2, sourceCanvas.height / 2);
  ctx.rotate(angle);

  const diag = Math.hypot(sourceCanvas.width, sourceCanvas.height);
  const stepX = 320;
  const stepY = 170;

  ctx.font = '800 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let rowIdx = 0;
  for (let y = -diag; y <= diag; y += stepY) {
    const offset = rowIdx % 2 === 0 ? 0 : stepX / 2;
    for (let x = -diag; x <= diag; x += stepX) {
      ctx.fillStyle =
        rowIdx % 2 === 0
          ? 'rgba(11, 31, 68, 0.08)'
          : 'rgba(5, 150, 105, 0.08)';
      ctx.fillText(watermarkText, x + offset, y);

      ctx.font = '700 13px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillStyle = 'rgba(217, 155, 30, 0.14)';
      ctx.fillText(securityCode, x + offset, y + 22);
      ctx.font = '800 22px "Plus Jakarta Sans", Arial, sans-serif';
    }
    rowIdx += 1;
  }
  ctx.restore();

  // Bottom tamper-evident security footer bar
  ctx.fillStyle = '#0B1F44';
  ctx.fillRect(0, sourceCanvas.height, out.width, stripHeight);

  ctx.fillStyle = '#F4B942';
  ctx.font = '800 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `OFFICIAL KITAVAULT RECEIPT  ·  VERIFICATION ID: ${securityCode}  ·  DO NOT ALTER`,
    out.width / 2,
    sourceCanvas.height + stripHeight / 2
  );

  return out.toDataURL('image/png');
}
