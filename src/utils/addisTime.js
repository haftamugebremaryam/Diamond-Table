/**
 * Timezone-safe helpers for Africa/Addis_Ababa (EAT, UTC+03:00).
 * Ethiopia uses UTC+3 year-round (no daylight saving time) and a 12-hour
 * Ethiopian Local Time (LT) clock offset by 6 hours from standard 24-hour time
 * (06:00 EAT = 12:00 LT, 09:00 EAT = 3:00 LT, 21:00 EAT = 3:00 LT).
 */

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

function getAddisNowParts(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const eatMs = d.getTime() + EAT_OFFSET_MS;
  const eat = new Date(eatMs);
  const year = eat.getUTCFullYear();
  const month = eat.getUTCMonth() + 1;
  const day = eat.getUTCDate();
  const hour = eat.getUTCHours();
  const minute = eat.getUTCMinutes();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    epochMs: d.getTime(),
    year,
    month,
    day,
    hour,
    minute,
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    timeStr: `${pad(hour)}:${pad(minute)}`,
    isoLocal: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`,
  };
}

/**
 * Parses a datetime-local string ('YYYY-MM-DDTHH:mm' or 'YYYY-MM-DD HH:mm:ss')
 * interpreted in Africa/Addis_Ababa (UTC+03:00) into UTC epoch milliseconds.
 */
function parseAddisDateTimeMs(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0'] = m;
  const utcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) - EAT_OFFSET_MS;
  return Number.isFinite(utcMs) ? utcMs : null;
}

/**
 * Formats 'HH:mm' (24-hour EAT) into Ethiopian Local Time (e.g. '09:00' -> '3:00 LT').
 */
function formatEthiopianTime(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const hour24 = Number(m[1]) % 24;
  const min = m[2];
  const ethHour = ((hour24 - 6 + 12) % 12) || 12;
  const period = hour24 >= 6 && hour24 < 18 ? 'Day' : 'Night';
  return `${ethHour}:${min} LT`;
}

function format12Hour(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return hhmm || '';
  const h24 = Number(m[1]) % 24;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${m[2]} ${suffix}`;
}

function formatAddisShort(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return value || '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[Number(m[2]) - 1] || m[2];
  return `${monthName} ${Number(m[3])}, ${m[4]}:${m[5]}`;
}

/**
 * Evaluates a menu item's discount against the current Africa/Addis_Ababa time.
 */
function evaluateDiscount(item, now = new Date()) {
  const basePrice = Number(item.price_etb || 0);
  const pct = Math.max(0, Math.min(90, Math.round(Number(item.discount_percent || 0))));
  const startStr = item.discount_start_at ? String(item.discount_start_at).trim() : '';
  const endStr = item.discount_end_at ? String(item.discount_end_at).trim() : '';

  if (pct <= 0) {
    return {
      discount_percent: 0,
      discount_start_at: startStr || null,
      discount_end_at: endStr || null,
      discount_status: 'NONE',
      discount_active: false,
      discount_label: '',
      effective_price_etb: basePrice,
    };
  }

  const nowMs = (now instanceof Date ? now : new Date(now)).getTime();
  const startMs = parseAddisDateTimeMs(startStr);
  const endMs = parseAddisDateTimeMs(endStr);

  if (startMs !== null && nowMs < startMs) {
    return {
      discount_percent: pct,
      discount_start_at: startStr,
      discount_end_at: endStr || null,
      discount_status: 'SCHEDULED',
      discount_active: false,
      discount_label: `Scheduled (starts ${formatAddisShort(startStr)})`,
      effective_price_etb: basePrice,
    };
  }

  if (endMs !== null && nowMs >= endMs) {
    return {
      discount_percent: pct,
      discount_start_at: startStr || null,
      discount_end_at: endStr,
      discount_status: 'EXPIRED',
      discount_active: false,
      discount_label: 'Expired',
      effective_price_etb: basePrice,
    };
  }

  const discountedPrice = Math.max(1, Math.round((basePrice * (100 - pct)) / 100));
  return {
    discount_percent: pct,
    discount_start_at: startStr || null,
    discount_end_at: endStr || null,
    discount_status: 'ACTIVE',
    discount_active: true,
    discount_label: endStr ? `Active (ends ${formatAddisShort(endStr)})` : 'Active',
    effective_price_etb: discountedPrice,
  };
}

function toMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

/**
 * Evaluates whether the restaurant is currently open in Africa/Addis_Ababa.
 */
function evaluateWorkingHours(settings, now = new Date()) {
  const hoursMode = settings?.hours_mode === 'CUSTOM' ? 'CUSTOM' : 'OPEN_24_7';
  const overrideMode = ['AUTO', 'FORCE_OPEN', 'FORCE_CLOSED'].includes(settings?.override_mode)
    ? settings.override_mode
    : 'AUTO';
  const openTime = settings?.open_time || '09:00';
  const closeTime = settings?.close_time || '21:00';

  const parts = getAddisNowParts(now);
  const currentMins = parts.hour * 60 + parts.minute;
  const openMins = toMinutes(openTime) ?? 9 * 60;
  const closeMins = toMinutes(closeTime) ?? 21 * 60;

  let withinCustomWindow = true;
  if (openMins < closeMins) {
    withinCustomWindow = currentMins >= openMins && currentMins < closeMins;
  } else if (openMins > closeMins) {
    // Overnight schedule (e.g. 18:00 to 02:00)
    withinCustomWindow = currentMins >= openMins || currentMins < closeMins;
  }

  let isOpen = true;
  let reason = 'OPEN_24_7';

  if (overrideMode === 'FORCE_CLOSED') {
    isOpen = false;
    reason = 'FORCE_CLOSED';
  } else if (overrideMode === 'FORCE_OPEN') {
    isOpen = true;
    reason = 'FORCE_OPEN';
  } else if (hoursMode === 'OPEN_24_7') {
    isOpen = true;
    reason = 'OPEN_24_7';
  } else {
    isOpen = withinCustomWindow;
    reason = withinCustomWindow ? 'WITHIN_CUSTOM_HOURS' : 'OUTSIDE_CUSTOM_HOURS';
  }

  const displayHours =
    hoursMode === 'OPEN_24_7'
      ? 'Open 24 Hours (24/7)'
      : `${openTime}–${closeTime} EAT (${formatEthiopianTime(openTime)}–${formatEthiopianTime(closeTime)})`;

  const displayHoursFull =
    hoursMode === 'OPEN_24_7'
      ? 'Open 24 Hours (24/7)'
      : `${format12Hour(openTime)} – ${format12Hour(closeTime)} (${openTime}–${closeTime} EAT / ${formatEthiopianTime(openTime)}–${formatEthiopianTime(closeTime)})`;

  const closedMessage =
    overrideMode === 'FORCE_CLOSED'
      ? `Diamond Table is currently closed for orders. Normal schedule: ${displayHoursFull}.`
      : `We are currently closed. Opening hours (Addis Ababa): ${displayHoursFull}.`;

  return {
    is_open: isOpen,
    reason,
    hours_mode: hoursMode,
    override_mode: overrideMode,
    open_time: openTime,
    close_time: closeTime,
    display_hours: displayHours,
    display_hours_full: displayHoursFull,
    current_eat_time: `${parts.timeStr} EAT (${formatEthiopianTime(parts.timeStr)})`,
    closed_message: closedMessage,
  };
}

module.exports = {
  getAddisNowParts,
  parseAddisDateTimeMs,
  formatEthiopianTime,
  format12Hour,
  formatAddisShort,
  evaluateDiscount,
  evaluateWorkingHours,
};
