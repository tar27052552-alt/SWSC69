/**
 * Helper utilities for Duty Scheduling & Swap Resolution
 * SWSC69 Student Council Portal
 */

export const DUTY_LABELS = {
  greeting_gate1: 'ยืนไหว้ - ประตูไหมไทย',
  greeting_gate2: 'ยืนไหว้ - ประตูอำเภอ',
  greeting_gate3: 'ยืนไหว้ - ประตูหน้า รร.',
  clean_room: 'เวรทำความสะอาดห้องสภา',
  national_flag: 'เชิญธงชาติ',
  color_flag: 'เชิญธงสี',
  pr_news: 'เวรส่งข่าว PR'
};

export const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];

/**
 * Returns YYYY-MM-DD in Thailand Timezone (UTC+7)
 * Fixes the early morning UTC midnight bug where 00:00-06:59 resulted in yesterday's date
 */
export function getThaiTodayStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  // Add 7 hours offset to UTC time
  const tzOffset = 7 * 60 * 60 * 1000;
  const thTime = new Date(d.getTime() + tzOffset);
  return thTime.toISOString().split('T')[0];
}

/**
 * Returns the Monday-Sunday date range for the current week in Thailand.
 */
export function getThaiWeekRange(dateInput = new Date()) {
  const todayStr = getThaiTodayStr(dateInput);
  const [year, month, day] = todayStr.split('-').map(Number);
  const todayUtc = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (todayUtc.getUTCDay() + 6) % 7;
  const mondayUtc = new Date(todayUtc);
  mondayUtc.setUTCDate(todayUtc.getUTCDate() - daysSinceMonday);
  const sundayUtc = new Date(mondayUtc);
  sundayUtc.setUTCDate(mondayUtc.getUTCDate() + 6);

  return {
    start: mondayUtc.toISOString().slice(0, 10),
    end: sundayUtc.toISOString().slice(0, 10),
  };
}

/**
 * Converts a YYYY-MM-DD string to Thai Day name ('จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์')
 */
export function getThaiDayFromDateStr(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  return THAI_DAYS[dateObj.getDay()] || '';
}

/**
 * Resolves effective substitute for a duty member, supporting chained swaps (A -> B -> C)
 * and avoiding infinite loops if A -> B and B -> A.
 *
 * @param {string} originalNickname - Nickname scheduled originally in the template
 * @param {Array<Object>} swapsForDay - Swaps that match the given date and duty type
 * @returns {string} The final substitute nickname (or original if no swap)
 */
export function resolveEffectiveSubstitute(originalNickname, swapsForDay = []) {
  if (!originalNickname || originalNickname === '–' || originalNickname === '') {
    return originalNickname;
  }

  // Sort newest first so if an admin creates a replacement swap for the same person, the latest wins
  const ordered = [...(swapsForDay || [])].sort((a, b) =>
    String(b?.created_at || '').localeCompare(String(a?.created_at || '')),
  );

  let current = originalNickname.trim();
  const visited = new Set([current]);

  while (current) {
    const match = ordered.find((s) => s.original_nickname?.trim() === current);
    const next = match?.substitute_nickname?.trim();
    if (!next || visited.has(next)) {
      break;
    }
    visited.add(next);
    current = next;
  }

  return current;
}

/**
 * Resolves an entire list of scheduled members with duty swaps applied
 */
export function resolveEffectiveMemberList(members = [], swapsForDayAndType = []) {
  return (members || []).map(m => resolveEffectiveSubstitute(m, swapsForDayAndType));
}

function parseSettingArray(val, fallback = []) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * Determines whether a given YYYY-MM-DD date is an open school day or a holiday/off-day
 * based on `attendance_settings` (substitute_dates, disabled_dates, enabled_days).
 */
export function getSchoolDayStatus(dateStr, settingsMap = {}) {
  const thaiDay = getThaiDayFromDateStr(dateStr);
  const substituteDates = parseSettingArray(settingsMap?.substitute_dates, []);
  const subEntry = substituteDates.find((item) => (typeof item === 'string' ? item : item?.date) === dateStr);
  if (subEntry) {
    const replaceDay = typeof subEntry === 'object' && subEntry?.replaceDay ? subEntry.replaceDay : thaiDay;
    return {
      isOpen: true,
      isHoliday: false,
      isSubstitute: true,
      effectiveDayName: replaceDay || thaiDay,
      reason: 'วันเรียนชดเชย',
    };
  }

  const disabledDates = parseSettingArray(settingsMap?.disabled_dates, []);
  const disabledEntry = disabledDates.find((item) => (typeof item === 'string' ? item : item?.date) === dateStr);
  if (disabledEntry) {
    return {
      isOpen: false,
      isHoliday: true,
      isSubstitute: false,
      effectiveDayName: thaiDay,
      reason: (typeof disabledEntry === 'object' && disabledEntry?.reason) || 'วันหยุดพิเศษ (งดเช็คชื่อและเวรประจำวัน)',
    };
  }

  const enabledDays = parseSettingArray(settingsMap?.enabled_days, ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์']);
  if (!enabledDays.includes(thaiDay)) {
    return {
      isOpen: false,
      isHoliday: true,
      isSubstitute: false,
      effectiveDayName: thaiDay,
      reason: 'วันหยุดประจำสัปดาห์ (งดเช็คชื่อและเวรประจำวัน)',
    };
  }

  return {
    isOpen: true,
    isHoliday: false,
    isSubstitute: false,
    effectiveDayName: thaiDay,
    reason: '',
  };
}
