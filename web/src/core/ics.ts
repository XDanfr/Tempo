import {
  addDaysIso,
  Assignment,
  createTimetable,
  DayHours,
  isoDayOfWeek,
  minuteLabel,
  parseIsoDateUtcMs,
  Session,
  Subject,
  suggestedSubjectIcon,
  Timetable,
  todayIsoLocal,
} from "./model";

const ICS_DAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
const CODE_TO_ISO_DAY: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const IMPORT_PALETTE = [
  0xffb7f397,
  0xffd3bcff,
  0xffa2dfff,
  0xffffd59b,
  0xffffb6c6,
  0xfface0d3,
  0xffe57373,
  0xffffb870,
  0xfff1e48a,
  0xff77d5ca,
  0xff91b8f8,
  0xfff0a5df,
];

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function unescapeIcsText(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "\\" && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === "n" || next === "N") {
        out += "\n";
        i++;
        continue;
      }
      if (next === "\\" || next === ";" || next === ",") {
        out += next;
        i++;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/** Fold RFC 5545 content lines at 75 octets using CRLF + single space. */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).byteLength <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const chBytes = encoder.encode(ch).byteLength;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ch;
      bytes = chBytes;
    } else {
      current += ch;
      bytes += chBytes;
    }
  }
  if (current.length > 0) parts.push(current);
  return parts.join("\r\n ");
}

function unfoldIcsLines(text: string): string[] {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const unfolded: string[] = [];
  for (const line of raw) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function isoToCompactDate(iso: string): string {
  return iso.replace(/-/g, "");
}

function formatLocalDateTime(iso: string, minute: number): string {
  const datePart = isoToCompactDate(iso);
  if (minute >= 1440) {
    return `${isoToCompactDate(addDaysIso(iso, 1))}T000000`;
  }
  const hh = String(Math.floor(minute / 60)).padStart(2, "0");
  const mm = String(minute % 60).padStart(2, "0");
  return `${datePart}T${hh}${mm}00`;
}

function formatUtcStamp(date: Date = new Date()): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const mo = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const h = String(date.getUTCHours()).padStart(2, "0");
  const mi = String(date.getUTCMinutes()).padStart(2, "0");
  const s = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${mo}${d}T${h}${mi}${s}Z`;
}

function anchorMondayFor(referenceIso: string): string {
  const dow = isoDayOfWeek(referenceIso);
  return addDaysIso(referenceIso, -(dow - 1));
}

function sanitizeUidPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 64) || "event";
}

/**
 * Exports a Tempo timetable (recurring sessions + incomplete assignments)
 * into an RFC 5545 `.ics` calendar string.
 */
export function exportTimetableToIcs(
  timetable: Timetable,
  referenceDate: string = timetable.cycle.anchorDate || todayIsoLocal(),
): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tempo//Timetable//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(timetable.name)}`,
  ];

  const dtStamp = formatUtcStamp(new Date());
  const subjectsById = new Map<string, Subject>(timetable.subjects.map((s) => [s.id, s]));
  const baseMonday = anchorMondayFor(referenceDate);

  for (const session of timetable.sessions) {
    const subject = subjectsById.get(session.subjectId);
    const title = subject?.name ?? "Session";
    const location = (session.location || subject?.location || "").trim();
    const weekOffset =
      timetable.cycle.weeks > 1 && session.cycleWeek != null ? (session.cycleWeek - 1) * 7 : 0;
    const eventIso = addDaysIso(baseMonday, weekOffset + (session.day - 1));
    const byDay = ICS_DAY_CODES[Math.max(0, Math.min(6, session.day - 1))];
    const intervalPart =
      timetable.cycle.weeks > 1 && session.cycleWeek != null
        ? `;INTERVAL=${timetable.cycle.weeks}`
        : "";

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:tempo-session-${sanitizeUidPart(session.id)}@tempo.xdan.cc`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatLocalDateTime(eventIso, session.time.start)}`);
    lines.push(`DTEND:${formatLocalDateTime(eventIso, session.time.end)}`);
    lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${byDay}${intervalPart}`);
    lines.push(`SUMMARY:${escapeIcsText(title)}`);
    if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
    if (session.notes.trim()) lines.push(`DESCRIPTION:${escapeIcsText(session.notes.trim())}`);
    lines.push("END:VEVENT");
  }

  for (const assignment of timetable.assignments ?? []) {
    if (assignment.completed) continue;
    const subject = assignment.subjectId ? subjectsById.get(assignment.subjectId) : undefined;
    const summary = subject ? `[${subject.name}] ${assignment.title}` : assignment.title;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:tempo-assignment-${sanitizeUidPart(assignment.id)}@tempo.xdan.cc`);
    lines.push(`DTSTAMP:${dtStamp}`);
    if (assignment.dueMinute != null) {
      const startMin = Math.max(0, Math.min(1439, assignment.dueMinute));
      const endMin = Math.min(1440, startMin + 30);
      lines.push(`DTSTART:${formatLocalDateTime(assignment.dueDate, startMin)}`);
      lines.push(`DTEND:${formatLocalDateTime(assignment.dueDate, endMin)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${isoToCompactDate(assignment.dueDate)}`);
      lines.push(`DTEND;VALUE=DATE:${isoToCompactDate(addDaysIso(assignment.dueDate, 1))}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (assignment.notes.trim()) lines.push(`DESCRIPTION:${escapeIcsText(assignment.notes.trim())}`);
    lines.push("CATEGORIES:ASSIGNMENT");
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

interface ParsedProp {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseIcsProperty(line: string): ParsedProp | null {
  let inQuotes = false;
  let colonIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ":" && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx <= 0) return null;
  const header = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts = header.split(";");
  const name = parts[0].trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf("=");
    if (eq > 0) {
      params[parts[i].slice(0, eq).trim().toUpperCase()] = parts[i]
        .slice(eq + 1)
        .trim()
        .replace(/^"|"$/g, "");
    }
  }
  return { name, params, value };
}

function parseIcsDateTime(raw: string): { iso: string; minute: number | null } | null {
  const clean = raw.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (dateOnly) {
    const iso = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    try {
      parseIsoDateUtcMs(iso);
      return { iso, minute: null };
    } catch {
      return null;
    }
  }
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?Z?$/.exec(clean);
  if (!dt) return null;
  const iso = `${dt[1]}-${dt[2]}-${dt[3]}`;
  const hh = Number(dt[4]);
  const mm = Number(dt[5]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  try {
    parseIsoDateUtcMs(iso);
    return { iso, minute: hh * 60 + mm };
  } catch {
    return null;
  }
}

function parseRrule(raw: string): { freq: string | null; days: number[]; interval: number } {
  const out: { freq: string | null; days: number[]; interval: number } = {
    freq: null,
    days: [],
    interval: 1,
  };
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toUpperCase();
    const val = part.slice(eq + 1).trim().toUpperCase();
    if (key === "FREQ") out.freq = val;
    else if (key === "INTERVAL") {
      const n = Number.parseInt(val, 10);
      if (Number.isInteger(n) && n >= 1 && n <= 52) out.interval = n;
    } else if (key === "BYDAY") {
      const found: number[] = [];
      for (const token of val.split(",")) {
        const stripped = token.replace(/^[+-]?\d+/, "").trim();
        const isoDay = CODE_TO_ISO_DAY[stripped];
        if (isoDay && !found.includes(isoDay)) found.push(isoDay);
      }
      out.days = found;
    }
  }
  return out;
}

/**
 * Parses an RFC 5545 `.ics` string into a Tempo `Timetable`.
 * Timed `VEVENT`s become `Subject`s & `Session`s; all-day `VALUE=DATE` events
 * (or `CATEGORIES:ASSIGNMENT` events) become `Assignment`s.
 */
export function importIcsToTimetable(icsText: string, name = "Imported calendar"): Timetable {
  const lines = unfoldIcsLines(icsText);
  const events: Array<Record<string, ParsedProp>> = [];
  let current: Record<string, ParsedProp> | null = null;
  let calName: string | null = null;

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (upper === "END:VEVENT") {
      if (current) events.push(current);
      current = null;
      continue;
    }
    const prop = parseIcsProperty(line);
    if (!prop) continue;
    if (!current) {
      if (prop.name === "X-WR-CALNAME" && prop.value.trim()) {
        calName = unescapeIcsText(prop.value.trim());
      }
      continue;
    }
    current[prop.name] = prop;
  }

  const subjectsByKey = new Map<string, Subject>();
  const subjects: Subject[] = [];
  const sessions: Session[] = [];
  const assignments: Assignment[] = [];
  let maxInterval = 1;
  let earliestAnchor: string | null = null;

  const ensureSubject = (rawName: string, location: string): Subject => {
    const cleanName = rawName.trim() || "Session";
    const key = cleanName.toLowerCase();
    const existing = subjectsByKey.get(key);
    if (existing) {
      if (!existing.location && location) existing.location = location;
      return existing;
    }
    const created: Subject = {
      id: `sub-${subjects.length + 1}`,
      name: cleanName,
      colour: IMPORT_PALETTE[subjects.length % IMPORT_PALETTE.length],
      icon: suggestedSubjectIcon(cleanName),
      location,
    };
    subjectsByKey.set(key, created);
    subjects.push(created);
    return created;
  };

  let eventIdx = 0;
  for (const ev of events) {
    eventIdx++;
    const dtStartProp = ev.DTSTART;
    if (!dtStartProp) continue;
    const start = parseIcsDateTime(dtStartProp.value);
    if (!start) continue;

    const dtEndProp = ev.DTEND;
    const end = dtEndProp ? parseIcsDateTime(dtEndProp.value) : null;
    const rawSummary = ev.SUMMARY ? unescapeIcsText(ev.SUMMARY.value).trim() : "Session";
    const location = ev.LOCATION ? unescapeIcsText(ev.LOCATION.value).trim() : "";
    const description = ev.DESCRIPTION ? unescapeIcsText(ev.DESCRIPTION.value).trim() : "";
    const categories = ev.CATEGORIES ? unescapeIcsText(ev.CATEGORIES.value).toUpperCase() : "";
    const isDateOnly = dtStartProp.params.VALUE?.toUpperCase() === "DATE" || start.minute === null;
    const isAssignmentCategory = categories.includes("ASSIGNMENT");

    if ((isDateOnly || isAssignmentCategory) && !ev.RRULE) {
      let subjectId: string | null = null;
      let title = rawSummary || "Assignment";
      const bracketMatch = /^\[([^\]]+)\]\s+(.+)$/.exec(rawSummary);
      if (bracketMatch) {
        subjectId = ensureSubject(bracketMatch[1], "").id;
        title = bracketMatch[2].trim();
      }
      assignments.push({
        id: `asg-${eventIdx}`,
        title,
        subjectId,
        dueDate: start.iso,
        dueMinute: isDateOnly ? null : start.minute,
        notes: description,
        completed: false,
      });
      continue;
    }

    const startMin = start.minute ?? 540;
    let endMin = end?.minute ?? startMin + 60;
    if (end && end.iso > start.iso && endMin === 0) {
      endMin = 1440;
    }
    if (endMin <= startMin) {
      endMin = Math.min(1440, startMin + 60);
    }
    if (endMin <= startMin || startMin >= 1440) continue;

    const rrule = ev.RRULE ? parseRrule(ev.RRULE.value) : null;
    const days = rrule && rrule.days.length > 0 ? rrule.days : [isoDayOfWeek(start.iso)];
    const interval = rrule && rrule.interval > 1 ? rrule.interval : 1;
    if (interval > maxInterval) maxInterval = interval;

    const mondayIso = anchorMondayFor(start.iso);
    if (!earliestAnchor || mondayIso < earliestAnchor) earliestAnchor = mondayIso;

    const subject = ensureSubject(rawSummary, location);

    for (const day of days) {
      sessions.push({
        id: `ses-${eventIdx}-${day}`,
        subjectId: subject.id,
        day,
        time: { start: startMin, end: endMin },
        location,
        notes: description,
        cycleWeek: interval > 1 ? 1 : null,
      });
    }
  }

  // Derive DayHours from imported sessions, falling back to Mon–Fri 09:00–16:30.
  const dayMap = new Map<number, { start: number; end: number }>();
  for (const s of sessions) {
    const prev = dayMap.get(s.day);
    if (!prev) {
      dayMap.set(s.day, { start: s.time.start, end: s.time.end });
    } else {
      dayMap.set(s.day, {
        start: Math.min(prev.start, s.time.start),
        end: Math.max(prev.end, s.time.end),
      });
    }
  }
  const days: DayHours[] =
    dayMap.size > 0
      ? Array.from(dayMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([day, span]) => ({ day, time: span }))
      : [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 990 } }));

  const effectiveName = name.trim() || calName || "Imported calendar";
  return createTimetable({
    name: effectiveName,
    onboarded: true,
    onboardingStep: 3,
    subjects,
    sessions,
    breaks: [],
    days,
    cycle: {
      weeks: maxInterval,
      anchorDate: earliestAnchor ?? "2026-01-05",
    },
    assignments,
  });
}

export function downloadIcsFile(timetable: Timetable): void {
  const ics = exportTimetableToIcs(timetable);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeName =
    timetable.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").trim().slice(0, 80) || "Timetable";
  a.href = url;
  a.download = `${safeName}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export { minuteLabel };
