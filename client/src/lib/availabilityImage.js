// The "Court availability" picture the admin sends to someone asking for a free slot: drawn straight onto a canvas
// (not a screenshot of the page), so it looks the same on every device and the text stays sharp.
// Dark and quiet: navy ground, ivory text, brass for labels and prices, a sage dot on every open slot.
// It never shows who booked: a taken hour just says "Booked" (an hour under maintenance says "Closed").

const C = {
  bg: '#0b1530',
  ivory: '#f3efe7',
  muted: '#9ba6bf',
  dim: '#6f7b98',
  brass: '#c9a96e',
  sage: '#9cc5a1',
  line: 'rgba(255,255,255,0.10)',
  openFill: 'rgba(156,197,161,0.08)',
  openEdge: 'rgba(156,197,161,0.45)',
  takenFill: 'rgba(255,255,255,0.035)',
};
const FONT = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
const WIDTHS = [1080, 1080, 1340, 1600, 1860, 2120]; // by number of courts (1 to 6)
export const MAX_COURTS = 6;

// Spacing, in pixels of the finished image.
const PAD = { top: 76, side: 80, bottom: 64 };
const TIME_COL = 170;
const GAP = 14;
const ROW = 90;
const CELL = 60;

const hourText = (h) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'AM' : 'PM'}`;
const peso = (n) => `₱${Number(n).toLocaleString('en-PH')}`;
const longDate = (d) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

const font = (weight, size) => `${weight} ${size}px ${FONT}`;

// Make sure the app's font (every weight used here) and the logo are ready before drawing, or the canvas would
// quietly fall back to another font.
let fontsReady;
function loadFonts() {
  if (!fontsReady) {
    fontsReady = Promise.all(
      [500, 600, 700].map((w) => document.fonts?.load(`${w} 24px "Plus Jakarta Sans Variable"`).catch(() => null)),
    ).then(() => document.fonts?.ready);
  }
  return fontsReady;
}
const logoCache = new Map();
function loadImage(src) {
  if (!logoCache.has(src)) {
    logoCache.set(
      src,
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null); // no logo: the venue name still shows
        img.src = src;
      }),
    );
  }
  return logoCache.get(src);
}

// Text that must fit a width: shrink a little, then cut with an ellipsis.
function fitText(ctx, text, maxWidth, weight, size, minSize = Math.round(size * 0.8)) {
  let s = size;
  ctx.font = font(weight, s);
  while (s > minSize && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = font(weight, s);
  }
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function spaced(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function hairline(ctx, x1, x2, y) {
  ctx.fillStyle = C.line;
  ctx.fillRect(x1, Math.round(y), x2 - x1, 1);
}

// What each row and cell says, worked out before drawing.
//   day: the /schedule payload; courtIds: the courts to include (in grid order); fromHour: first hour shown.
export function availabilityRows(day, courtIds, fromHour) {
  const courts = day.courts.filter((c) => courtIds.includes(c._id));
  const { peakStartHour, peakEndHour, closeHour } = day.settings;
  const hours = (courts[0]?.hours ?? []).map((c) => c.hour).filter((h) => h >= fromHour && h < closeHour);
  return hours.map((h) => {
    const cells = courts.map((court) => {
      const cell = court.hours.find((x) => x.hour === h);
      if (!cell) return { kind: 'taken', label: 'Booked' };
      if (cell.state === 'available' || cell.state === 'free') return { kind: 'open', rate: cell.rate };
      if (cell.state === 'maintenance') return { kind: 'taken', label: 'Closed' };
      return { kind: 'taken', label: 'Booked' }; // booked or already past
    });
    const rates = courts.map((court) => court.hours.find((x) => x.hour === h)?.rate).filter((r) => r != null);
    const sameRate = rates.length > 0 && rates.every((r) => r === rates[0]) ? rates[0] : null;
    return { hour: h, cells, sameRate, peak: h >= peakStartHour && h < peakEndHour };
  });
}

// Draws the picture and returns the canvas.
//   options: { day, courtIds, fromHour, headline, today, business: { venueName, contactNumber, facebookPage, bookingLink }, logoSrc }
export async function drawAvailability({ day, courtIds, fromHour, headline, today, business, logoSrc = '/logo.png' }) {
  await loadFonts();
  const logo = await loadImage(logoSrc);
  const courts = day.courts.filter((c) => courtIds.includes(c._id)).slice(0, MAX_COURTS);
  const ids = courts.map((c) => c._id);
  const rows = availabilityRows(day, ids, fromHour);
  const n = Math.max(courts.length, 1);

  const W = WIDTHS[n - 1];
  const inner = W - PAD.side * 2;
  const colW = (inner - TIME_COL - GAP * n) / n;
  const colX = (i) => PAD.side + TIME_COL + GAP * (i + 1) + colW * i;

  // Heights of each band, top to bottom.
  const headerH = 56 + 28; // logo row, then the space above the hairline
  const titleH = 44 + 71 + 14 + 30 + 36;
  const tableHeadH = 68;
  const rowsH = Math.max(rows.length, 1) * ROW;
  const footerH = 40 + 28 + 60; // space above, padding, the pill
  const H = PAD.top + headerH + titleH + tableHeadH + rowsH + footerH + PAD.bottom;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Header: logo and venue name on the left; TODAY / TOMORROW and the date on the right.
  let y = PAD.top;
  const right = W - PAD.side;
  if (logo) ctx.drawImage(logo, PAD.side, y, 56, 56);
  const nameX = PAD.side + (logo ? 70 : 0);
  ctx.fillStyle = C.ivory;
  spaced(ctx, 0.24);
  const dateText = longDate(day.date);
  ctx.font = font(600, 22);
  const dateW = ctx.measureText(dateText).width;
  const name = fitText(ctx, business.venueName || 'Our venue', right - nameX - dateW - 40, 700, 24);
  ctx.fillText(name, nameX, y + 37);
  const when = day.date === today ? 'TODAY' : day.date === nextDay(today) ? 'TOMORROW' : '';
  ctx.textAlign = 'right';
  if (when) {
    ctx.font = font(600, 16);
    spaced(ctx, 2.24);
    ctx.fillStyle = C.brass;
    ctx.fillText(when, right - 2.24, y + 20);
  }
  spaced(ctx, 0);
  ctx.font = font(600, 22);
  ctx.fillStyle = C.ivory;
  ctx.fillText(dateText, right, when ? y + 47 : y + 36);
  ctx.textAlign = 'left';
  y += headerH;
  hairline(ctx, PAD.side, right, y);

  // Headline and the line under it.
  y += 44;
  ctx.fillStyle = C.ivory;
  spaced(ctx, -1.7);
  const title = fitText(ctx, headline || 'Court Availability', inner, 700, 68, 48);
  ctx.fillText(title, PAD.side, y + 56);
  spaced(ctx, 0);
  y += 71 + 14;
  ctx.font = font(400, 23);
  ctx.fillStyle = C.muted;
  ctx.fillText(`From ${hourText(fromHour)} onwards · Message us to reserve`, PAD.side, y + 23);
  y += 30 + 36;

  // Column heads: "Time", then each court's name and type.
  ctx.font = font(400, 15);
  ctx.fillStyle = C.muted;
  ctx.fillText('Time', PAD.side, y + 48);
  ctx.textAlign = 'center';
  courts.forEach((court, i) => {
    const cx = colX(i) + colW / 2;
    ctx.fillStyle = C.ivory;
    ctx.fillText(fitText(ctx, court.name, colW - 8, 700, 24, 18), cx, y + 26);
    ctx.font = font(400, 15);
    ctx.fillStyle = C.muted;
    ctx.fillText(court.type === 'indoor' ? 'Indoor' : 'Outdoor', cx, y + 48);
  });
  ctx.textAlign = 'left';
  y += tableHeadH;

  // One row per hour.
  if (rows.length === 0) {
    hairline(ctx, PAD.side, right, y);
    ctx.font = font(500, 22);
    ctx.fillStyle = C.muted;
    ctx.fillText('No more hours to book on this day.', PAD.side, y + 54);
  }
  rows.forEach((row) => {
    hairline(ctx, PAD.side, right, y);
    const mid = y + ROW / 2;
    const sub = row.sameRate != null ? peso(row.sameRate) : row.peak ? 'Peak' : '';
    ctx.fillStyle = C.ivory;
    ctx.font = font(700, 26);
    ctx.fillText(hourText(row.hour), PAD.side, sub ? mid + 2 : mid + 9);
    if (sub) {
      ctx.font = font(600, row.sameRate != null ? 16 : 15);
      ctx.fillStyle = C.brass;
      ctx.fillText(sub, PAD.side, mid + 24);
    }
    row.cells.forEach((cell, i) => {
      const x = colX(i);
      const top = mid - CELL / 2;
      roundRect(ctx, x, top, colW, CELL, 14);
      if (cell.kind === 'open') {
        ctx.fillStyle = C.openFill;
        ctx.fill();
        ctx.strokeStyle = C.openEdge;
        ctx.lineWidth = 1;
        roundRect(ctx, x + 0.5, top + 0.5, colW - 1, CELL - 1, 14);
        ctx.stroke();
        const text = row.sameRate != null ? 'Available' : peso(cell.rate);
        ctx.font = font(600, 21);
        const tw = ctx.measureText(text).width;
        const start = x + colW / 2 - (tw + 18) / 2;
        ctx.fillStyle = C.sage;
        ctx.beginPath();
        ctx.arc(start + 4, mid, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = C.ivory;
        ctx.fillText(text, start + 18, mid + 7);
      } else {
        ctx.fillStyle = C.takenFill;
        ctx.fill();
        ctx.font = font(500, 19);
        spaced(ctx, 0.38);
        ctx.fillStyle = C.dim;
        ctx.textAlign = 'center';
        ctx.fillText(cell.label, x + colW / 2, mid + 7);
        ctx.textAlign = 'left';
        spaced(ctx, 0);
      }
    });
    y += ROW;
  });

  // Footer: the "Reserve at …" pill on the left, contact number and Facebook page on the right.
  y += 40;
  hairline(ctx, PAD.side, right, y);
  y += 28;
  ctx.font = font(400, 18);
  const contact = [business.contactNumber, business.facebookPage].filter(Boolean);
  const contactW = Math.max(0, ...contact.map((t) => ctx.measureText(t).width));
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'right';
  contact.forEach((t, i) => ctx.fillText(t, right, y + (contact.length === 1 ? 37 : 26 + i * 27)));
  ctx.textAlign = 'left';
  if (business.bookingLink) {
    const pillText = fitText(ctx, `Reserve at ${business.bookingLink}`, inner - contactW - 60 - 60, 600, 22, 16);
    const pw = ctx.measureText(pillText).width + 60;
    roundRect(ctx, PAD.side + 0.75, y + 0.75, pw - 1.5, 58.5, 30);
    ctx.strokeStyle = C.brass;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = C.ivory;
    ctx.fillText(pillText, PAD.side + 30, y + 38);
  }
  return canvas;
}

function nextDay(d) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export const canvasBlob = (canvas, type = 'image/jpeg', quality = 0.92) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image.'))), type, quality));
