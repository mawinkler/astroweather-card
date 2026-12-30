// Calculations for the night timeline of the modern layout.
//
// The weather entity only has the *next* sun and moon events. While a night
// is running, the next sunset is already tomorrow's. Events that lie after the
// end of the night are therefore moved back by whole days, which is accurate
// to a few minutes and good enough for a graphic.

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// Mean time between two moonrises
const MOON_DAY = 24 * HOUR + 50 * 60 * 1000;

export interface NightEvents {
  start: Date; // full hour before sunset
  end: Date; // full hour after sunrise
  sunset?: Date;
  civilDusk?: Date;
  nauticalDusk?: Date;
  astroDusk?: Date;
  astroDawn?: Date;
  nauticalDawn?: Date;
  civilDawn?: Date;
  sunrise?: Date;
}

export function toDate(value: unknown): Date | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const date = new Date(value as string);
  return isNaN(date.getTime()) ? undefined : date;
}

// The current night, or the next one during the day
export function nightEvents(
  attrs: Record<string, any>,
  now: Date = new Date()
): NightEvents | null {
  const end =
    toDate(attrs.sun_next_sunrise) ??
    toDate(attrs.sun_next_rising) ??
    toDate(attrs.sun_next_rising_nautical) ??
    toDate(attrs.sun_next_rising_astro);
  // No sunrise within the next day: polar night, nothing to show
  if (!end || end.getTime() - now.getTime() > 2 * DAY) return null;

  // Moves an event that lies after the end of the night back into it. Events
  // more than two days away (polar day or night) do not belong to this night.
  const inNight = (value: unknown): Date | undefined => {
    const date = toDate(value);
    if (!date || date.getTime() - end.getTime() > 2 * DAY) return undefined;
    let time = date.getTime();
    while (time > end.getTime()) time -= DAY;
    return end.getTime() - time < DAY ? new Date(time) : undefined;
  };

  const events = {
    sunset: inNight(attrs.sun_next_sunset),
    civilDusk: inNight(attrs.sun_next_setting),
    nauticalDusk: inNight(attrs.sun_next_setting_nautical),
    astroDusk: inNight(attrs.sun_next_setting_astro),
    astroDawn: inNight(attrs.sun_next_rising_astro),
    nauticalDawn: inNight(attrs.sun_next_rising_nautical),
    civilDawn: inNight(attrs.sun_next_rising),
    sunrise: inNight(attrs.sun_next_sunrise),
  };
  const first =
    events.sunset ?? events.civilDusk ?? events.nauticalDusk ?? events.astroDusk;
  if (!first || first.getTime() >= end.getTime()) return null;

  const start = new Date(Math.floor(first.getTime() / HOUR) * HOUR);
  const last = events.sunrise ?? end;
  const stop = new Date(Math.ceil(last.getTime() / HOUR) * HOUR);
  return { start, end: stop, ...events };
}

export interface Span {
  start: Date;
  end: Date;
}

// The timeline: from now on for the given number of hours
export function timelineSpan(hours: number, now: Date = new Date()): Span {
  const start = new Date(Math.floor(now.getTime() / 60000) * 60000);
  return { start, end: new Date(start.getTime() + hours * HOUR) };
}

// Position of a time on the timeline in percent, not clamped, for gradient
// stops outside the timeline
export function offset(span: Span, date: Date): number {
  const length = span.end.getTime() - span.start.getTime();
  return ((date.getTime() - span.start.getTime()) / length) * 100;
}

// Position of a time on the timeline in percent, clamped to 0..100
export function position(night: Span, date: Date): number {
  const span = night.end.getTime() - night.start.getTime();
  const pos = ((date.getTime() - night.start.getTime()) / span) * 100;
  return Math.min(100, Math.max(0, pos));
}

// Full hours to label, every `every` hours
export function hourTicks(night: Span, every = 2): Date[] {
  const ticks: Date[] = [];
  for (
    let time = night.start.getTime() + HOUR;
    time < night.end.getTime();
    time += HOUR
  ) {
    const date = new Date(time);
    if (date.getHours() % every === 0) ticks.push(date);
  }
  return ticks;
}

// Periods in which the Moon is up between start and end, from its next rise
// and set. Earlier and later ones are estimated with the mean moon day.
export function moonUpIntervals(
  rise: Date | undefined,
  set: Date | undefined,
  start: Date,
  end: Date
): Array<[Date, Date]> {
  if (!rise || !set) return [];
  const events: Array<{ time: number; up: boolean }> = [];
  for (let k = -2; k <= 2; k++) {
    events.push({ time: rise.getTime() + k * MOON_DAY, up: true });
    events.push({ time: set.getTime() + k * MOON_DAY, up: false });
  }
  events.sort((a, b) => a.time - b.time);

  const intervals: Array<[Date, Date]> = [];
  let up = false;
  let since = start.getTime();
  for (const event of events) {
    if (event.time <= start.getTime()) {
      up = event.up;
      continue;
    }
    if (event.time >= end.getTime()) break;
    if (up && !event.up) intervals.push([new Date(since), new Date(event.time)]);
    if (!up && event.up) since = event.time;
    up = event.up;
  }
  if (up) intervals.push([new Date(since), end]);
  return intervals;
}

// SVG path of the lit part of the Moon, for a circle at (c, c) with radius r.
// illumination in percent; the lit side is on the right while the Moon is
// waxing, seen from the northern hemisphere.
export function moonPhasePath(
  illumination: number,
  waxing: boolean,
  southern: boolean,
  c: number,
  r: number
): string {
  const f = Math.min(1, Math.max(0, illumination / 100));
  const rx = Math.abs(1 - 2 * f) * r;
  const litRight = waxing !== southern;
  const gibbous = f > 0.5;
  const outer = litRight ? 1 : 0;
  const inner = gibbous === litRight ? 1 : 0;
  return (
    `M ${c} ${c - r} A ${r} ${r} 0 0 ${outer} ${c} ${c + r} ` +
    `A ${rx.toFixed(2)} ${r} 0 0 ${inner} ${c} ${c - r} Z`
  );
}

// Waxing, judged by the moon icon of the integration ("moon-waxing-gibbous")
export function isWaxing(icon: string | undefined): boolean {
  const name = String(icon ?? "");
  return name.includes("waxing") || name.includes("first-quarter");
}

// One of five quality levels (1 = bad .. 5 = excellent), with the same
// thresholds as the condition text of the integration
export function conditionLevel(value: number | null | undefined): number {
  if (value === null || value === undefined || isNaN(Number(value))) return 0;
  const v = Number(value);
  if (v > 80) return 5;
  if (v > 60) return 4;
  if (v > 40) return 3;
  if (v > 20) return 2;
  return 1;
}
