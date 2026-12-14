// Plain-English scheduling preview (build plan §1.8). Six interacting fields
// are where teachers misconfigure exams; this sentence is the safety net.

export interface ScheduleFields {
  opens_at: string | null;
  closes_at: string | null;
  duration_seconds: number | null;
  late_entry_cutoff_sec: number;
  submit_grace_sec: number;
  max_attempts: number;
}

export interface ScheduleOptions {
  timeZone?: string;
  locale?: string;
  now?: Date;
}

function fmtDay(d: Date, o: ScheduleOptions) {
  return d.toLocaleDateString(o.locale ?? 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: o.timeZone });
}
function fmtTime(d: Date, o: ScheduleOptions) {
  return d.toLocaleTimeString(o.locale ?? 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: o.timeZone });
}
function sameDay(a: Date, b: Date, o: ScheduleOptions) {
  return fmtDay(a, o) === fmtDay(b, o);
}
function mins(sec: number) {
  if (sec % 3600 === 0 && sec >= 3600) return sec === 3600 ? '1 hour' : `${sec / 3600} hours`;
  if (sec < 60) return `${sec} seconds`;
  const m = Math.round(sec / 60);
  return m === 1 ? '1 minute' : `${m} minutes`;
}
function at(d: Date, o: ScheduleOptions) {
  return `${fmtDay(d, o)}, ${fmtTime(d, o)}`;
}

export function describeSchedule(f: ScheduleFields, o: ScheduleOptions = {}): string[] {
  const out: string[] = [];
  const opens = f.opens_at ? new Date(f.opens_at) : null;
  const closes = f.closes_at ? new Date(f.closes_at) : null;

  if (opens && closes) {
    out.push(`Opens ${at(opens, o)}. Closes ${sameDay(opens, closes, o) ? fmtTime(closes, o) : at(closes, o)}.`);
  } else if (opens) {
    out.push(`Opens ${at(opens, o)} and stays open until you close it.`);
  } else if (closes) {
    out.push(`Open as soon as it's published. Closes ${at(closes, o)}.`);
  } else {
    out.push('Open as soon as it’s published, with no closing time.');
  }

  if (f.duration_seconds) {
    let s = `Students get ${mins(f.duration_seconds)}`;
    if (opens && closes) {
      const window = (closes.getTime() - opens.getTime()) / 1000;
      if (window < f.duration_seconds) {
        s += `, but the window is only ${mins(window)}, so nobody gets the full time`;
      } else if (f.late_entry_cutoff_sec <= 0) {
        s += '; anyone starting after ' + fmtTime(new Date(closes.getTime() - f.duration_seconds * 1000), o) + ' gets less time, because every attempt ends at closing';
      }
    } else if (closes) {
      s += '; attempts started close to the closing time are cut short at closing';
    }
    out.push(s + '.');
  } else {
    out.push(closes ? 'There is no per-student time limit; every attempt ends at closing.' : 'There is no time limit, so attempts never time out.');
  }

  if (f.late_entry_cutoff_sec > 0) {
    out.push(opens
      ? `Entry closes ${fmtTime(new Date(opens.getTime() + f.late_entry_cutoff_sec * 1000), o)}.`
      : `Entry closes ${mins(f.late_entry_cutoff_sec)} after opening — but no opening time is set, so this has no effect.`);
  }

  if (f.submit_grace_sec > 0) {
    out.push(`Late submissions accepted for ${mins(f.submit_grace_sec)} past the deadline.`);
  } else {
    out.push('Answers arriving after the deadline are rejected, with no grace period.');
  }

  out.push(f.max_attempts === 1 ? 'Each student gets one attempt.' : `Each student gets ${f.max_attempts} attempts.`);
  if (closes && o.now && closes <= o.now) out.push('Warning: the closing time is already in the past.');
  return out;
}
