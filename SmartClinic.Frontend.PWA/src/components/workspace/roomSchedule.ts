import type { Schedule } from '../../services/clinicService';

export const timestamp = (value: string) => Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : value + 'Z');
export const localTime = (value: string) => new Date(timestamp(value)).toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(0, 16).replace(' ', 'T');
export function mondayOf(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export const occupied = (s: Schedule) => s.isActive || s.booked > 0;
export const roomKey = (room: string) => room.trim().toUpperCase();
export const day = 86400000;
export const overlaps = (s: Schedule, start: number, end: number) =>
  timestamp(s.startTime) < end && timestamp(s.endTime) > start;

export function weeklyRanges(date: string, weeks: number, shifts: number[], now: number) {
  if (!date || !Number.isInteger(weeks) || weeks < 1 || weeks > 12) return [];
  const monday = Date.parse(mondayOf(date) + 'T00:00:00+07:00');
  const ranges: number[][] = [];
  for (let week = 0; week < weeks; week++) {
    for (const shift of shifts) {
      const morning = shift % 2 === 0;
      const start = monday + (week * 7 + Math.floor(shift / 2)) * day + (morning ? 8.5 : 13.5) * 3600000;
      const end = start + (morning ? 3 : 4) * 3600000;
      if (end > now) ranges.push([start, end]);
    }
  }
  return ranges;
}
