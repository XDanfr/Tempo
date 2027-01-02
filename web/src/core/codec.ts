import {
  Appearance,
  Assignment,
  BlockStyle,
  BreakKind,
  CheckIn,
  createTimetable,
  DatedException,
  DayHours,
  defaultAppearance,
  ExpressiveFeel,
  Holiday,
  PeriodTemplate,
  ProfileAvatarShape,
  ProgressMode,
  SavedTimetable,
  ScheduledBreak,
  SeasonalTheme,
  Session,
  Subject,
  SUBJECT_ICONS,
  SubjectIcon,
  ThemeMode,
  ThemePreset,
  TimeSpan,
  Timetable,
  TimetableCollection,
  TimetablePurpose,
  validateCollection,
  validateTimetable,
  WeekCycle,
} from "./model";

export const TRANSFER_MAX_BYTES = 2 * 1024 * 1024;
const MAX_NESTING_DEPTH = 32;

const THEME_PRESETS = new Set<ThemePreset>(["FOREST", "OCEAN", "AMBER", "MATERIAL_YOU", "RED", "VIOLET", "ROSE"]);
const SEASONAL_THEMES = new Set<SeasonalTheme>([
  "AUTO",
  "NEW_YEARS",
  "VALENTINES",
  "ST_PATRICKS",
  "EASTER",
  "HALLOWEEN",
  "BONFIRE",
  "CHRISTMAS",
  "WINTER",
  "BLOSSOM",
  "SOLSTICE",
]);
const PROFILE_AVATAR_SHAPES = new Set<ProfileAvatarShape>(["COOKIE_9", "SOFT_BURST", "CLOVER_4", "SUNNY", "ARCH", "CIRCLE"]);
const THEME_MODES = new Set<ThemeMode>(["SYSTEM", "LIGHT", "DARK"]);
const EXPRESSIVE_FEELS = new Set<ExpressiveFeel>(["EXPRESSIVE", "CALM"]);
const BLOCK_STYLES = new Set<BlockStyle>(["FILLED", "OUTLINED"]);
const BREAK_KINDS = new Set<BreakKind>(["BREAK", "LUNCH", "CHANGEOVER", "CUSTOM"]);
const PURPOSES = new Set<TimetablePurpose>(["SCHOOL", "COLLEGE", "WORK", "PERSONAL"]);
const PROGRESS_MODES = new Set<ProgressMode>(["OFF", "CELEBRATIONS", "STREAKS"]);
const ICON_SET = new Set<string>(SUBJECT_ICONS);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rejectUnknownKeys(obj: Record<string, unknown>, allowed: Set<string>, label: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) throw new Error(`Unexpected field '${key}' in ${label}`);
  }
}

function asString(v: unknown, fallback?: string): string {
  if (typeof v === "string") return v;
  if (v === undefined && fallback !== undefined) return fallback;
  throw new Error("Expected string");
}

function asNullableString(v: unknown, fallback: string | null = null): string | null {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "string") return v;
  throw new Error("Expected string or null");
}

function asBool(v: unknown, fallback: boolean): boolean {
  if (v === undefined) return fallback;
  if (typeof v === "boolean") return v;
  throw new Error("Expected boolean");
}

function asInt(v: unknown, fallback?: number): number {
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  throw new Error("Expected integer");
}

function asNullableInt(v: unknown, fallback: number | null = null): number | null {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  throw new Error("Expected integer or null");
}

function asEnum<T extends string>(v: unknown, allowed: Set<T>, fallback: T): T {
  if (v === undefined) return fallback;
  if (typeof v === "string" && allowed.has(v as T)) return v as T;
  throw new Error(`Invalid enum value: ${String(v)}`);
}

function asArray(v: unknown, fallback: unknown[] = []): unknown[] {
  if (v === undefined) return fallback;
  if (Array.isArray(v)) return v;
  throw new Error("Expected array");
}

function decodeTimeSpan(v: unknown): TimeSpan {
  if (!isPlainObject(v)) throw new Error("Expected TimeSpan object");
  rejectUnknownKeys(v, new Set(["start", "end"]), "TimeSpan");
  return { start: asInt(v.start), end: asInt(v.end) };
}

function decodeSubject(v: unknown): Subject {
  if (!isPlainObject(v)) throw new Error("Expected Subject object");
  rejectUnknownKeys(v, new Set(["id", "name", "colour", "icon", "location"]), "Subject");
  const icon = v.icon === undefined ? "NONE" : (typeof v.icon === "string" && ICON_SET.has(v.icon) ? (v.icon as SubjectIcon) : (() => { throw new Error(`Invalid SubjectIcon: ${String(v.icon)}`); })());
  return {
    id: asString(v.id),
    name: asString(v.name),
    colour: v.colour === undefined ? 0xffb7f397 : asInt(v.colour),
    icon,
    location: asString(v.location, ""),
  };
}

function decodeSession(v: unknown): Session {
  if (!isPlainObject(v)) throw new Error("Expected Session object");
  rejectUnknownKeys(v, new Set(["id", "subjectId", "day", "time", "location", "notes", "cycleWeek"]), "Session");
  return {
    id: asString(v.id),
    subjectId: asString(v.subjectId),
    day: asInt(v.day),
    time: decodeTimeSpan(v.time),
    location: asString(v.location, ""),
    notes: asString(v.notes, ""),
    cycleWeek: asNullableInt(v.cycleWeek, null),
  };
}

function decodeDayHours(v: unknown): DayHours {
  if (!isPlainObject(v)) throw new Error("Expected DayHours object");
  rejectUnknownKeys(v, new Set(["day", "time"]), "DayHours");
  return { day: asInt(v.day), time: decodeTimeSpan(v.time) };
}

function decodePeriod(v: unknown): PeriodTemplate {
  if (!isPlainObject(v)) throw new Error("Expected PeriodTemplate object");
  rejectUnknownKeys(v, new Set(["id", "name", "time", "location", "colour"]), "PeriodTemplate");
  return {
    id: asString(v.id),
    name: asString(v.name),
    time: decodeTimeSpan(v.time),
    location: asString(v.location, ""),
    colour: asNullableInt(v.colour, null),
  };
}

function decodeAppearance(v: unknown): Appearance {
  const def = defaultAppearance();
  if (v === undefined) return def;
  if (!isPlainObject(v)) throw new Error("Expected Appearance object");
  rejectUnknownKeys(
    v,
    new Set([
      "preset",
      "mode",
      "dynamicColour",
      "showIcons",
      "blockStyle",
      "breakStyle",
      "showLocations",
      "feel",
      "customThemeSeed",
      "seasonalTheme",
      "profileThemePreset",
      "profileThemeSeed",
      "profileAvatarShape",
    ]),
    "Appearance",
  );
  const customThemeSeed = asNullableInt(v.customThemeSeed, null);
  if (
    customThemeSeed !== null &&
    (!Number.isFinite(customThemeSeed) || customThemeSeed < -0x80000000 || customThemeSeed > 0xffffffff)
  ) {
    throw new Error("customThemeSeed must be a finite 32-bit integer or null");
  }
  const profileThemeSeed = asNullableInt(v.profileThemeSeed, null);
  if (
    profileThemeSeed !== null &&
    (!Number.isFinite(profileThemeSeed) || profileThemeSeed < -0x80000000 || profileThemeSeed > 0xffffffff)
  ) {
    throw new Error("profileThemeSeed must be a finite 32-bit integer or null");
  }
  const seasonalTheme = asEnum(v.seasonalTheme, SEASONAL_THEMES, def.seasonalTheme ?? "AUTO");
  const profileThemePreset =
    v.profileThemePreset === undefined || v.profileThemePreset === null
      ? null
      : asEnum(v.profileThemePreset, THEME_PRESETS, "FOREST");
  const profileAvatarShape =
    v.profileAvatarShape === undefined || v.profileAvatarShape === null
      ? null
      : asEnum(v.profileAvatarShape, PROFILE_AVATAR_SHAPES, "COOKIE_9");
  return {
    preset: asEnum(v.preset, THEME_PRESETS, def.preset),
    mode: asEnum(v.mode, THEME_MODES, def.mode),
    dynamicColour: asBool(v.dynamicColour, def.dynamicColour),
    showIcons: asBool(v.showIcons, def.showIcons),
    blockStyle: asEnum(v.blockStyle, BLOCK_STYLES, def.blockStyle),
    breakStyle: v.breakStyle === undefined || v.breakStyle === null ? null : asEnum(v.breakStyle, BLOCK_STYLES, "FILLED"),
    showLocations: asBool(v.showLocations, def.showLocations),
    feel: asEnum(v.feel, EXPRESSIVE_FEELS, def.feel),
    customThemeSeed,
    seasonalTheme,
    profileThemePreset,
    profileThemeSeed,
    profileAvatarShape,
  };
}

function decodeBreak(v: unknown): ScheduledBreak {
  if (!isPlainObject(v)) throw new Error("Expected ScheduledBreak object");
  rejectUnknownKeys(v, new Set(["id", "name", "days", "time", "kind", "cycleWeek"]), "ScheduledBreak");
  const days = asArray(v.days).map((d) => asInt(d));
  return {
    id: asString(v.id),
    name: asString(v.name),
    days,
    time: decodeTimeSpan(v.time),
    kind: asEnum(v.kind, BREAK_KINDS, "BREAK"),
    cycleWeek: asNullableInt(v.cycleWeek, null),
  };
}

function decodeCycle(v: unknown): WeekCycle {
  if (v === undefined) return { weeks: 1, anchorDate: "2026-01-05" };
  if (!isPlainObject(v)) throw new Error("Expected WeekCycle object");
  rejectUnknownKeys(v, new Set(["weeks", "anchorDate"]), "WeekCycle");
  return { weeks: asInt(v.weeks, 1), anchorDate: asString(v.anchorDate, "2026-01-05") };
}

function decodeHoliday(v: unknown): Holiday {
  if (!isPlainObject(v)) throw new Error("Expected Holiday object");
  rejectUnknownKeys(v, new Set(["id", "name", "startDate", "endDate"]), "Holiday");
  return {
    id: asString(v.id),
    name: asString(v.name),
    startDate: asString(v.startDate),
    endDate: asString(v.endDate),
  };
}

function decodeException(v: unknown): DatedException {
  if (!isPlainObject(v)) throw new Error("Expected DatedException object");
  rejectUnknownKeys(v, new Set(["date", "name", "closed", "sessions", "breaks"]), "DatedException");
  return {
    date: asString(v.date),
    name: asString(v.name, ""),
    closed: asBool(v.closed, false),
    sessions: asArray(v.sessions, []).map(decodeSession),
    breaks: asArray(v.breaks, []).map(decodeBreak),
  };
}

function decodeCheckIn(v: unknown): CheckIn {
  if (!isPlainObject(v)) throw new Error("Expected CheckIn object");
  rejectUnknownKeys(v, new Set(["date", "sessionId"]), "CheckIn");
  return { date: asString(v.date), sessionId: asString(v.sessionId) };
}

function decodeAssignment(v: unknown): Assignment {
  if (!isPlainObject(v)) throw new Error("Expected Assignment object");
  rejectUnknownKeys(
    v,
    new Set(["id", "title", "subjectId", "dueDate", "dueMinute", "notes", "completed"]),
    "Assignment",
  );
  return {
    id: asString(v.id),
    title: asString(v.title),
    subjectId: asNullableString(v.subjectId, null),
    dueDate: asString(v.dueDate),
    dueMinute: asNullableInt(v.dueMinute, null),
    notes: asString(v.notes, ""),
    completed: asBool(v.completed, false),
  };
}

const TIMETABLE_KEYS = new Set([
  "schemaVersion", "name", "onboarded", "onboardingStep", "subjects", "sessions", "breaks",
  "days", "periods", "appearance", "cycle", "holidays", "exceptions", "purpose",
  "progress", "setupStep", "checkIns", "frozenDays", "person", "assignments",
]);

export function decodeTimetableObject(raw: unknown): Timetable {
  if (!isPlainObject(raw)) throw new Error("Expected Timetable object");
  const version = raw.schemaVersion === undefined ? 1 : asInt(raw.schemaVersion);
  if (version < 1 || version > 3) throw new Error(`Unsupported timetable version: ${version}`);

  const obj: Record<string, unknown> = { ...raw, schemaVersion: 3 };
  if (version === 1) {
    const step = asInt(raw.onboardingStep, 0);
    const onboarded = asBool(raw.onboarded, false);
    obj.onboardingStep = onboarded ? step : step === 1 ? 2 : step === 2 ? 3 : step;
  }

  rejectUnknownKeys(obj, TIMETABLE_KEYS, "Timetable");
  const def = createTimetable();
  const purpose =
    obj.purpose === undefined || obj.purpose === null
      ? null
      : asEnum(obj.purpose, PURPOSES, "SCHOOL");

  const timetable: Timetable = {
    schemaVersion: 3,
    name: asString(obj.name, def.name),
    onboarded: asBool(obj.onboarded, def.onboarded),
    onboardingStep: asInt(obj.onboardingStep, def.onboardingStep),
    subjects: asArray(obj.subjects, []).map(decodeSubject),
    sessions: asArray(obj.sessions, []).map(decodeSession),
    breaks: asArray(obj.breaks, []).map(decodeBreak),
    days: obj.days === undefined ? def.days : asArray(obj.days).map(decodeDayHours),
    periods: obj.periods === undefined ? def.periods : asArray(obj.periods).map(decodePeriod),
    appearance: decodeAppearance(obj.appearance),
    cycle: decodeCycle(obj.cycle),
    holidays: asArray(obj.holidays, []).map(decodeHoliday),
    exceptions: asArray(obj.exceptions, []).map(decodeException),
    purpose,
    progress: asEnum(obj.progress, PROGRESS_MODES, def.progress),
    setupStep: asNullableInt(obj.setupStep, null),
    checkIns: asArray(obj.checkIns, []).map(decodeCheckIn),
    frozenDays: asArray(obj.frozenDays, []).map((d) => asString(d)),
    person: asNullableString(obj.person, null),
    assignments: asArray(obj.assignments, []).map(decodeAssignment),
  };
  validateTimetable(timetable);
  return timetable;
}

export function encodeTimetable(timetable: Timetable): string {
  validateTimetable(timetable);
  return JSON.stringify(timetable);
}

export function decodeTimetable(text: string): Timetable {
  return decodeTimetableObject(JSON.parse(text));
}

// ---- TimetableCollectionCodec ----

const COLLECTION_KEYS = new Set([
  "format", "formatVersion", "activeId", "timetables", "profileName", "progress", "achievements", "tombstones",
]);

export function encodeCollection(collection: TimetableCollection): string {
  validateCollection(collection);
  return JSON.stringify(collection);
}

export function decodeCollection(text: string): TimetableCollection {
  const root = JSON.parse(text);
  if (!isPlainObject(root)) throw new Error("Expected collection object");
  if (root.format === undefined || root.format === null) {
    const tt = decodeTimetableObject(root);
    return {
      format: "cc.xdan.tempo.library",
      formatVersion: 1,
      activeId: "local",
      timetables: [{ id: "local", timetable: tt, updatedAt: 0 }],
      profileName: "",
      progress: null,
      achievements: true,
      tombstones: {},
    };
  }
  if (root.format !== "cc.xdan.tempo.library") throw new Error("Unsupported saved format");
  rejectUnknownKeys(root, COLLECTION_KEYS, "TimetableCollection");
  const rawTimetables = asArray(root.timetables);
  const timetables: SavedTimetable[] = rawTimetables.map((entry) => {
    if (!isPlainObject(entry)) throw new Error("Expected SavedTimetable object");
    rejectUnknownKeys(entry, new Set(["id", "timetable", "updatedAt"]), "SavedTimetable");
    const updatedAt = entry.updatedAt === undefined ? 0 : (typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt) ? entry.updatedAt : (() => { throw new Error("Invalid updatedAt"); })());
    return {
      id: asString(entry.id),
      timetable: decodeTimetableObject(entry.timetable),
      updatedAt,
    };
  });
  const tombstones: Record<string, number> = {};
  if (root.tombstones !== undefined) {
    if (!isPlainObject(root.tombstones)) throw new Error("Expected tombstones map");
    for (const [k, v] of Object.entries(root.tombstones)) {
      if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("Invalid tombstone timestamp");
      tombstones[k] = v;
    }
  }
  const collection: TimetableCollection = {
    format: "cc.xdan.tempo.library",
    formatVersion: asInt(root.formatVersion, 1),
    activeId: asString(root.activeId, "local"),
    timetables,
    profileName: asString(root.profileName, ""),
    progress: root.progress === undefined || root.progress === null ? null : asEnum(root.progress, PROGRESS_MODES, "CELEBRATIONS"),
    achievements: asBool(root.achievements, true),
    tombstones,
  };
  validateCollection(collection);
  return collection;
}

// ---- TimetableTransfer (.tempo.json) ----

export function checkJsonNesting(text: string, maxDepth = MAX_NESTING_DEPTH): void {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      depth++;
      if (depth > maxDepth) throw new Error("Timetable file is nested too deeply");
    } else if (ch === "}" || ch === "]") {
      depth--;
    }
  }
}

export function encodeTransfer(timetable: Timetable): string {
  validateTimetable(timetable);
  return JSON.stringify(
    {
      format: "cc.xdan.tempo.timetable",
      formatVersion: 1,
      timetable,
    },
    null,
    2,
  );
}

export function decodeTransferBytes(bytes: Uint8Array): Timetable {
  if (bytes.byteLength > TRANSFER_MAX_BYTES) {
    throw new Error("Timetable files must be smaller than 2 MB");
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return decodeTransfer(text);
}

export function decodeTransfer(text: string): Timetable {
  const byteSize = new TextEncoder().encode(text).byteLength;
  if (byteSize > TRANSFER_MAX_BYTES) {
    throw new Error("Timetable files must be smaller than 2 MB");
  }
  checkJsonNesting(text);
  const root = JSON.parse(text);
  if (!isPlainObject(root)) throw new Error("Invalid timetable file");

  let payload: unknown = root;
  if (root.format !== undefined && root.format !== null) {
    const keys = Object.keys(root);
    if (
      keys.length !== 3 ||
      !Object.prototype.hasOwnProperty.call(root, "format") ||
      !Object.prototype.hasOwnProperty.call(root, "formatVersion") ||
      !Object.prototype.hasOwnProperty.call(root, "timetable")
    ) {
      throw new Error("Unexpected timetable file fields");
    }
    if (root.format !== "cc.xdan.tempo.timetable") {
      throw new Error("This is not a Tempo timetable file");
    }
    if (root.formatVersion !== 1) {
      throw new Error("This timetable file needs a newer version of Tempo");
    }
    payload = root.timetable;
  }

  return decodeTimetableObject(payload);
}
