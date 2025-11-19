import { addDays, isAfter, isBefore, parseISO } from 'date-fns';

const MADRID_OFFSET_WINTER = '+01:00';
const MADRID_OFFSET_SUMMER = '+02:00';

function currentMadridOffset(date: Date) {
  const month = date.getUTCMonth() + 1;
  return month >= 4 && month <= 10 ? MADRID_OFFSET_SUMMER : MADRID_OFFSET_WINTER;
}

export function getWindowBounds(reference = new Date()) {
  const start = reference;
  const end = addDays(reference, 7);
  return { start, end };
}

export function isWithinWindow(dateIso: string, start: Date, end: Date) {
  const date = parseISO(dateIso);
  return (isAfter(date, start) || date.getTime() === start.getTime()) && isBefore(date, end);
}

export function toIsoFromText(dateText: string, timeText: string) {
  const [day, month] = dateText.split('/').map((v) => parseInt(v, 10));
  const [hours, minutes] = timeText.split(':').map((v) => parseInt(v, 10));
  const now = new Date();
  const year = now.getUTCFullYear();
  const monthPadded = String(month).padStart(2, '0');
  const dayPadded = String(day).padStart(2, '0');
  const timePadded = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const offset = currentMadridOffset(now);
  return new Date(`${year}-${monthPadded}-${dayPadded}T${timePadded}:00${offset}`).toISOString();
}

export function toIsoFromDateTime(dateTimeText: string) {
  if (!dateTimeText) return undefined;
  const [datePart, timePart] = dateTimeText.split(' ');
  if (!datePart || !timePart) return undefined;
  return toIsoFromText(datePart, timePart);
}

