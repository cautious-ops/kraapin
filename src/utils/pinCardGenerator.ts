export interface KraPinCardData {
  pin: string;
  taxpayerName?: string;
  idNumber?: string;
  taxpayerType?: string;
  status?: string;
  obligations?: string[];
  taxStation?: string;
  verifiedAt?: string;
}

export interface GeneratedPinCard {
  blob: Blob;
  file: File;
  objectUrl: string;
  fileName: string;
  width: number;
  height: number;
}

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 720;

const BRAND_LOGO_CANDIDATES = [
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg',
  '/mwash-logo.png',
  '/kra-icon-192-v2.png',
  '/kra-icon-512-v2.png',
];

function loadSingleImage(src: string, timeoutMs = 1500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          resolve(null);
        }
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = src;
  });
}

async function loadBrandLogo(): Promise<HTMLImageElement | null> {
  for (const candidate of BRAND_LOGO_CANDIDATES) {
    const loaded = await loadSingleImage(candidate);
    if (loaded) return loaded;
  }
  return null;
}

function formatTaxpayerCategory(rawType: string | undefined, pin: string): string {
  const normalized = (rawType || '').trim().toUpperCase();
  if (normalized === 'KE') return 'Kenyan Resident (Individual)';
  if (normalized === 'NKE') return 'Non-Kenyan Resident';
  if (normalized === 'NKENR') return 'Non-Resident Alien';
  if (normalized === 'COMP') return 'Company / Organization';
  if (rawType && rawType.trim()) return rawType.trim();
  return pin.toUpperCase().startsWith('P')
    ? 'Company / Non-Individual'
    : 'Individual Taxpayer';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawContainedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = boxW / boxH;
  let drawW = boxW;
  let drawH = boxH;
  if (imgRatio > boxRatio) {
    drawH = boxW / imgRatio;
  } else {
    drawW = boxH * imgRatio;
  }
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length === maxLines - 1) {
        const remaining = [current, ...words.slice(i + 1)].filter(Boolean).join(' ');
        let clipped = remaining;
        while (clipped.length > 3 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped === remaining ? clipped : `${clipped}...`);
        return lines;
      }
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

export async function generateKraPinCardJpg(data: KraPinCardData): Promise<GeneratedPinCard> {
  if (typeof document === 'undefined') {
    throw new Error('Card generation requires a browser environment.');
  }

  const [, logoImg] = await Promise.all([
    document.fonts?.ready
      ? Promise.race([
          document.fonts.ready.catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, 180)),
        ])
      : Promise.resolve(),
    loadBrandLogo(),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize graphics context for PIN card.');
  }

  const cleanPin = (data.pin || '').trim().toUpperCase();
  const displayName = (data.taxpayerName || 'Verified KRA Taxpayer').trim();
  const displayCategory = formatTaxpayerCategory(data.taxpayerType, cleanPin);
  const displayStatus = (data.status || 'Active').trim();
  const verifiedTimestamp = data.verifiedAt
    ? new Date(data.verifiedAt)
    : new Date();
  const formattedDate = Number.isNaN(verifiedTimestamp.getTime())
    ? new Date().toLocaleDateString('en-KE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : verifiedTimestamp.toLocaleString('en-KE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

  const sansFont = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const monoFont = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

  // 1. Crisp Card Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle diagonal security lattice
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.024)';
  ctx.lineWidth = 1;
  for (let x = -CARD_HEIGHT; x < CARD_WIDTH + CARD_HEIGHT; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + CARD_HEIGHT, CARD_HEIGHT);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle centered brand logo watermark behind the card body
  if (logoImg) {
    ctx.save();
    ctx.globalAlpha = 0.055;
    drawContainedImage(ctx, logoImg, CARD_WIDTH / 2 - 145, 260, 290, 290);
    ctx.restore();
  }

  // 2. Top Kenyan / Mwash Brand Accent Stripe
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, CARD_WIDTH * 0.34, 14);
  ctx.fillStyle = '#16A34A';
  ctx.fillRect(CARD_WIDTH * 0.34, 0, CARD_WIDTH * 0.24, 14);
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(CARD_WIDTH * 0.58, 0, CARD_WIDTH * 0.18, 14);
  ctx.fillStyle = '#F6821F';
  ctx.fillRect(CARD_WIDTH * 0.76, 0, CARD_WIDTH * 0.24, 14);

  // 3. Header Band
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 14, CARD_WIDTH, 130);
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 144, CARD_WIDTH, 2);

  // Header Brand Logo Badge (uses the actual app logo)
  const logoBoxX = 56;
  const logoBoxY = 36;
  const logoBoxSize = 82;

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();
    ctx.clip();
    drawContainedImage(
      ctx,
      logoImg,
      logoBoxX + 4,
      logoBoxY + 4,
      logoBoxSize - 8,
      logoBoxSize - 8
    );
    ctx.restore();
  } else {
    drawRoundedRect(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 18);
    ctx.fillStyle = '#F6821F';
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(97, 54);
    ctx.lineTo(119, 63);
    ctx.lineTo(119, 79);
    ctx.quadraticCurveTo(119, 95, 97, 103);
    ctx.quadraticCurveTo(75, 95, 75, 79);
    ctx.lineTo(75, 63);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(87, 78);
    ctx.lineTo(94, 85);
    ctx.lineTo(108, 70);
    ctx.stroke();
    ctx.restore();
  }

  // Header Titles
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 29px ${sansFont}`;
  ctx.fillText('KRA PIN VERIFICATION CARD', 156, 44);

  ctx.fillStyle = '#C2410C';
  ctx.font = `800 17px ${sansFont}`;
  ctx.fillText('MWASH CYBER PIN CHECKER · REPUBLIC OF KENYA', 156, 84);

  // Header Right Metadata
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 15px ${sansFont}`;
  ctx.fillText('OFFICIAL VERIFICATION', CARD_WIDTH - 56, 48);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 15px ${monoFont}`;
  ctx.fillText(formattedDate, CARD_WIDTH - 56, 78);
  ctx.textAlign = 'left';

  // 4. Hero KRA PIN Box
  const heroX = 56;
  const heroY = 166;
  const heroW = CARD_WIDTH - 112;
  const heroH = 136;

  drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 20);
  ctx.fillStyle = '#FFF7ED';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#F6821F';
  ctx.stroke();

  ctx.fillStyle = '#9A3412';
  ctx.font = `700 14px ${sansFont}`;
  ctx.fillText('PERSONAL IDENTIFICATION NUMBER (KRA PIN)', heroX + 30, heroY + 20);

  ctx.fillStyle = '#EA580C';
  ctx.font = `800 62px ${monoFont}`;
  ctx.fillText(cleanPin || '—', heroX + 30, heroY + 48);

  // Status Pill on Right of Hero Box
  const isInvalidStatus =
    displayStatus.toLowerCase().includes('invalid') ||
    displayStatus.toLowerCase().includes('inactive');
  const statusBg = isInvalidStatus ? '#FEE2E2' : '#DCFCE7';
  const statusFg = isInvalidStatus ? '#B91C1C' : '#15803D';
  const statusText = displayStatus.toUpperCase();

  ctx.font = `800 17px ${sansFont}`;
  const statusTextWidth = ctx.measureText(statusText).width;
  const pillW = Math.min(265, Math.max(126, statusTextWidth + 52));
  const pillH = 44;
  const pillX = heroX + heroW - pillW - 28;
  const pillY = heroY + (heroH - pillH) / 2;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 22);
  ctx.fillStyle = statusBg;
  ctx.fill();

  ctx.fillStyle = statusFg;
  ctx.beginPath();
  ctx.arc(pillX + 22, pillY + pillH / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.textBaseline = 'middle';
  ctx.fillText(statusText, pillX + 36, pillY + pillH / 2 + 1);
  ctx.textBaseline = 'top';

  // 5. Explicit Mwash Cyber PIN Checker Verification Statement Banner
  const badgeY = 316;
  const badgeH = 44;
  drawRoundedRect(ctx, heroX, badgeY, heroW, badgeH, 12);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#A7F3D0';
  ctx.stroke();

  // Checkmark circle icon
  ctx.fillStyle = '#059669';
  ctx.beginPath();
  ctx.arc(heroX + 24, badgeY + badgeH / 2, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(heroX + 19, badgeY + badgeH / 2 + 0.5);
  ctx.lineTo(heroX + 22.8, badgeY + badgeH / 2 + 4);
  ctx.lineTo(heroX + 29.5, badgeY + badgeH / 2 - 4);
  ctx.stroke();
  ctx.restore();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#065F46';
  ctx.font = `800 17px ${sansFont}`;
  ctx.fillText(
    'This PIN has been verified by Mwash Cyber PIN Checker',
    heroX + 46,
    badgeY + badgeH / 2 + 1
  );
  ctx.textBaseline = 'top';

  // 6. Taxpayer Metadata Grid
  const col1X = 56;
  const col2X = 640;
  const row1Y = 380;
  const row2Y = 478;

  // Taxpayer Name (Col 1, Row 1)
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${sansFont}`;
  ctx.fillText('TAXPAYER REGISTERED NAME', col1X, row1Y);

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 24px ${sansFont}`;
  const nameLines = wrapTextLines(ctx, displayName, 540, 2);
  nameLines.forEach((line, idx) => {
    ctx.fillText(line, col1X, row1Y + 24 + idx * 30);
  });

  // Taxpayer Category (Col 2, Row 1)
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${sansFont}`;
  ctx.fillText('TAXPAYER CATEGORY', col2X, row1Y);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 21px ${sansFont}`;
  const catLines = wrapTextLines(ctx, displayCategory, 500, 2);
  catLines.forEach((line, idx) => {
    ctx.fillText(line, col2X, row1Y + 24 + idx * 28);
  });

  // Row 2 Left: ID / Registration No., Tax Station, or PIN Classification
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${sansFont}`;
  if (data.idNumber && data.idNumber.trim()) {
    ctx.fillText('ID / REGISTRATION NUMBER', col1X, row2Y);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 21px ${monoFont}`;
    ctx.fillText(data.idNumber.trim(), col1X, row2Y + 24);
  } else if (data.taxStation && data.taxStation.trim()) {
    ctx.fillText('KRA TAX SERVICE OFFICE', col1X, row2Y);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 21px ${sansFont}`;
    ctx.fillText(data.taxStation.trim(), col1X, row2Y + 24);
  } else {
    ctx.fillText('PIN CLASSIFICATION', col1X, row2Y);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 20px ${sansFont}`;
    ctx.fillText(
      cleanPin.startsWith('P') ? 'Company / Organization (P-Series)' : 'Individual (A-Series)',
      col1X,
      row2Y + 24
    );
  }

  // Row 2 Right: Tax Station (if ID already shown) or Verification Timestamp
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${sansFont}`;
  if (data.idNumber && data.taxStation) {
    ctx.fillText('KRA TAX SERVICE OFFICE', col2X, row2Y);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 21px ${sansFont}`;
    ctx.fillText(data.taxStation.trim(), col2X, row2Y + 24);
  } else {
    ctx.fillText('VERIFICATION TIMESTAMP', col2X, row2Y);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 19px ${monoFont}`;
    ctx.fillText(formattedDate, col2X, row2Y + 24);
  }

  // 7. Obligations Strip
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(56, 546, CARD_WIDTH - 112, 1.5);

  const obligations = (data.obligations || []).filter((o) => Boolean(o && o.trim()));
  ctx.fillStyle = '#64748B';
  ctx.font = `700 13px ${sansFont}`;
  ctx.fillText('REGISTERED TAX OBLIGATIONS', 56, 560);

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 17px ${sansFont}`;
  const obligationsText =
    obligations.length > 0
      ? obligations.join('  •  ')
      : 'Verified active taxpayer record on KRA iTax';
  const oblLines = wrapTextLines(ctx, obligationsText, CARD_WIDTH - 112, 2);
  oblLines.forEach((line, idx) => {
    ctx.fillText(line, 56, 584 + idx * 24);
  });

  // 8. Footer Strip
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, CARD_HEIGHT - 64, CARD_WIDTH, 64);

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, 56, CARD_HEIGHT - 49, 34, 34, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
    drawContainedImage(ctx, logoImg, 58, CARD_HEIGHT - 47, 30, 30);
    ctx.restore();
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 16px ${sansFont}`;
  ctx.fillText(
    'Verified by Mwash Cyber PIN Checker',
    logoImg ? 102 : 56,
    CARD_HEIGHT - 32
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FDBA74';
  ctx.font = `700 15px ${monoFont}`;
  const hostLabel =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'krachecker.mwashcyber.co.ke';
  ctx.fillText(hostLabel.toUpperCase(), CARD_WIDTH - 56, CARD_HEIGHT - 32);
  ctx.textAlign = 'left';

  // Crisp Outer Border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode KRA PIN card as JPG.'));
      },
      'image/jpeg',
      0.94
    );
  });

  const safePin = cleanPin.replace(/[^A-Z0-9_-]/g, '') || 'TAXPAYER';
  const fileName = `KRA_PIN_${safePin}.jpg`;
  const file = new File([blob], fileName, { type: 'image/jpeg' });
  const objectUrl = URL.createObjectURL(blob);

  return {
    blob,
    file,
    objectUrl,
    fileName,
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
  };
}
