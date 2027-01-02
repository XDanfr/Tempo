export const SETUP_STEPS = 11;

export interface TimeSpan {
  start: number;
  end: number;
}

export function timeSpanMinutes(span: TimeSpan): number {
  return span.end - span.start;
}

export function validateTimeSpan(span: TimeSpan): void {
  if (
    !Number.isInteger(span.start) ||
    !Number.isInteger(span.end) ||
    span.start < 0 ||
    span.start > 1439 ||
    span.end < 1 ||
    span.end > 1440 ||
    span.end <= span.start
  ) {
    throw new Error("Times must form a positive interval within one day");
  }
}

export const SUBJECT_ICONS = [
  "NONE", "CODE", "SCIENCE", "MUSIC", "PERSON", "WORK", "BOOK", "MATHS", "ART",
  "HISTORY", "LANGUAGES", "GEOGRAPHY", "BIOLOGY", "PHYSICS", "LITERATURE",
  "WRITING", "ECONOMICS", "BUSINESS", "LAW", "MEDICINE", "PSYCHOLOGY", "SPORT",
  "FITNESS", "DANCE", "DRAMA", "FILM", "PHOTOGRAPHY", "DESIGN", "ENGINEERING",
  "ROBOTICS", "ELECTRONICS", "GAMING", "NETWORKING", "SECURITY", "TRAVEL",
  "CAR", "BUS", "BIKE", "WALK", "COFFEE", "LUNCH", "BREAK", "CHANGEOVER",
  "REST", "SHOPPING", "VOLUNTEER", "MEETING", "CALL", "EMAIL", "HOME",
  "OFFICE", "LIBRARY", "CALENDAR", "TIME", "STAR", "HEART", "IDEA", "CHECK",
  "FOLDER", "TOOLS", "NATURE", "PETS", "ACCESSIBILITY",
] as const;

export type SubjectIcon = (typeof SUBJECT_ICONS)[number];

export interface Subject {
  id: string;
  name: string;
  colour: number;
  icon: SubjectIcon;
  location: string;
}

export interface Session {
  id: string;
  subjectId: string;
  day: number;
  time: TimeSpan;
  location: string;
  notes: string;
  cycleWeek: number | null;
}

export interface DayHours {
  day: number;
  time: TimeSpan;
}

export interface PeriodTemplate {
  id: string;
  name: string;
  time: TimeSpan;
  location: string;
  colour: number | null;
}

export type ThemePreset = "FOREST" | "OCEAN" | "AMBER" | "MATERIAL_YOU" | "RED" | "VIOLET" | "ROSE";
export type SeasonalTheme =
  | "AUTO"
  | "NEW_YEARS"
  | "VALENTINES"
  | "ST_PATRICKS"
  | "EASTER"
  | "HALLOWEEN"
  | "BONFIRE"
  | "CHRISTMAS"
  | "WINTER"
  | "BLOSSOM"
  | "SOLSTICE";

export const SELECTABLE_SEASONAL_THEMES = [
  "AUTO",
  "NEW_YEARS",
  "VALENTINES",
  "ST_PATRICKS",
  "EASTER",
  "HALLOWEEN",
  "BONFIRE",
  "CHRISTMAS",
] as const;

export function normalizeSeasonalTheme(season: SeasonalTheme | null | undefined): SeasonalTheme {
  switch (season) {
    case "WINTER":
      return "CHRISTMAS";
    case "BLOSSOM":
      return "EASTER";
    case "SOLSTICE":
      return "AUTO";
    case "NEW_YEARS":
    case "VALENTINES":
    case "ST_PATRICKS":
    case "EASTER":
    case "HALLOWEEN":
    case "BONFIRE":
    case "CHRISTMAS":
    case "AUTO":
      return season;
    default:
      return "AUTO";
  }
}

export interface Assignment {
  id: string;
  title: string;
  subjectId: string | null;
  dueDate: string;
  dueMinute: number | null;
  notes: string;
  completed: boolean;
}

export type ProfileAvatarShape = "COOKIE_9" | "SOFT_BURST" | "CLOVER_4" | "SUNNY" | "ARCH" | "CIRCLE";
export type ThemeMode = "SYSTEM" | "LIGHT" | "DARK";
export type ExpressiveFeel = "EXPRESSIVE" | "CALM";
export type BlockStyle = "FILLED" | "OUTLINED";
export type BreakKind = "BREAK" | "LUNCH" | "CHANGEOVER" | "CUSTOM";
export type TimetablePurpose = "SCHOOL" | "COLLEGE" | "WORK" | "PERSONAL";
export type ProgressMode = "OFF" | "CELEBRATIONS" | "STREAKS";

export const PURPOSE_META: Record<TimetablePurpose, { label: string; sessionWord: string; subjectWord: string }> = {
  SCHOOL: { label: "School", sessionWord: "lesson", subjectWord: "subject" },
  COLLEGE: { label: "College or university", sessionWord: "session", subjectWord: "module" },
  WORK: { label: "Work or shifts", sessionWord: "shift", subjectWord: "activity" },
  PERSONAL: { label: "Personal", sessionWord: "activity", subjectWord: "activity" },
};

export interface Appearance {
  preset: ThemePreset;
  mode: ThemeMode;
  dynamicColour: boolean;
  showIcons: boolean;
  blockStyle: BlockStyle;
  breakStyle: BlockStyle | null;
  showLocations: boolean;
  feel: ExpressiveFeel;
  customThemeSeed?: number | null;
  seasonalTheme?: SeasonalTheme;
  profileThemePreset?: ThemePreset | null;
  profileThemeSeed?: number | null;
  profileAvatarShape?: ProfileAvatarShape | null;
}

export function defaultAppearance(): Appearance {
  return {
    preset: "FOREST",
    mode: "SYSTEM",
    dynamicColour: false,
    showIcons: true,
    blockStyle: "FILLED",
    breakStyle: null,
    showLocations: true,
    feel: "EXPRESSIVE",
    customThemeSeed: null,
    seasonalTheme: "AUTO",
    profileThemePreset: null,
    profileThemeSeed: null,
    profileAvatarShape: null,
  };
}

export function effectiveBreakStyle(appearance: Appearance): BlockStyle {
  return appearance.breakStyle ?? appearance.blockStyle;
}

export function selectedPreset(appearance: Appearance): ThemePreset {
  return appearance.dynamicColour ? "MATERIAL_YOU" : appearance.preset;
}

export interface ScheduledBreak {
  id: string;
  name: string;
  days: number[];
  time: TimeSpan;
  kind: BreakKind;
  cycleWeek: number | null;
}

export interface WeekCycle {
  weeks: number;
  anchorDate: string;
}

export interface Holiday {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface DatedException {
  date: string;
  name: string;
  closed: boolean;
  sessions: Session[];
  breaks: ScheduledBreak[];
}

export interface CheckIn {
  date: string;
  sessionId: string;
}

export interface Timetable {
  schemaVersion: number;
  name: string;
  onboarded: boolean;
  onboardingStep: number;
  subjects: Subject[];
  sessions: Session[];
  breaks: ScheduledBreak[];
  days: DayHours[];
  periods: PeriodTemplate[];
  appearance: Appearance;
  cycle: WeekCycle;
  holidays: Holiday[];
  exceptions: DatedException[];
  purpose: TimetablePurpose | null;
  progress: ProgressMode;
  setupStep: number | null;
  checkIns: CheckIn[];
  frozenDays: string[];
  person: string | null;
  assignments?: Assignment[];
}

export interface SavedTimetable {
  id: string;
  timetable: Timetable;
  updatedAt: number;
}

export interface TimetableCollection {
  format: string;
  formatVersion: number;
  activeId: string;
  timetables: SavedTimetable[];
  profileName: string;
  progress: ProgressMode | null;
  achievements: boolean;
  tombstones: Record<string, number>;
}

// ---- Pure ISO Date Utilities (UTC-safe, no local-DST drift) ----

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function parseIsoDateUtcMs(iso: string): number {
  const m = ISO_DATE_RE.exec(iso);
  if (!m) throw new Error(`Invalid ISO date: ${iso}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    throw new Error(`Invalid calendar date: ${iso}`);
  }
  return ms;
}

export function isValidIsoDate(iso: string): boolean {
  try {
    parseIsoDateUtcMs(iso);
    return true;
  } catch {
    return false;
  }
}

export function formatUtcMsAsIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** ISO day of week: Monday = 1 .. Sunday = 7. */
export function isoDayOfWeek(iso: string): number {
  const ms = parseIsoDateUtcMs(iso);
  return ((new Date(ms).getUTCDay() + 6) % 7) + 1;
}

export function addDaysIso(iso: string, deltaDays: number): string {
  return formatUtcMsAsIso(parseIsoDateUtcMs(iso) + deltaDays * MS_PER_DAY);
}

export function daysBetweenIso(startIso: string, endIso: string): number {
  return Math.round((parseIsoDateUtcMs(endIso) - parseIsoDateUtcMs(startIso)) / MS_PER_DAY);
}

let fixedNowMs: number | null = null;

export function setFixedNow(date: Date | null): void {
  fixedNowMs = date && !Number.isNaN(date.getTime()) ? date.getTime() : null;
}

export function getNow(): Date {
  return fixedNowMs !== null ? new Date(fixedNowMs) : new Date();
}

export function todayIsoLocal(now: Date = getNow()): string {
  const y = String(now.getFullYear()).padStart(4, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function currentMinuteLocal(now: Date = getNow()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function displayDate(iso: string, locale = typeof navigator !== "undefined" ? navigator.language : "en-GB"): string {
  const ms = parseIsoDateUtcMs(iso);
  const date = new Date(ms);
  if (!locale.toLowerCase().startsWith("en")) {
    return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date);
  }
  const day = date.getUTCDate();
  const suffix =
    day % 100 >= 11 && day % 100 <= 13
      ? "th"
      : day % 10 === 1
        ? "st"
        : day % 10 === 2
          ? "nd"
          : day % 10 === 3
            ? "rd"
            : "th";
  const monthYear = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  return `${day}${suffix} ${monthYear}`;
}

export function minuteLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseMinute(text: string): number | null {
  if (!/^[0-9]{1,2}:[0-9]{2}$/.test(text)) return null;
  const [h, m] = text.split(":").map(Number);
  if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  if (h === 24 && m === 0) return 1440;
  return null;
}

// ---- Factory & Validation Helpers ----

export function createTimetable(overrides: Partial<Timetable> = {}): Timetable {
  return {
    schemaVersion: 3,
    name: "My timetable",
    onboarded: false,
    onboardingStep: 0,
    subjects: [],
    sessions: [],
    breaks: [],
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 990 } })),
    periods: [
      { id: "p1", name: "Period 1", time: { start: 540, end: 630 }, location: "", colour: null },
      { id: "p2", name: "Period 2", time: { start: 645, end: 735 }, location: "", colour: null },
      { id: "p3", name: "Period 3", time: { start: 780, end: 870 }, location: "", colour: null },
      { id: "p4", name: "Period 4", time: { start: 885, end: 975 }, location: "", colour: null },
    ],
    appearance: defaultAppearance(),
    cycle: { weeks: 1, anchorDate: "2026-01-05" },
    holidays: [],
    exceptions: [],
    purpose: null,
    progress: "CELEBRATIONS",
    setupStep: null,
    checkIns: [],
    frozenDays: [],
    person: null,
    assignments: [],
    ...overrides,
  };
}

export function createCollection(overrides: Partial<TimetableCollection> = {}): TimetableCollection {
  return {
    format: "cc.xdan.tempo.library",
    formatVersion: 1,
    activeId: "local",
    timetables: [{ id: "local", timetable: createTimetable(), updatedAt: 0 }],
    profileName: "",
    progress: null,
    achievements: true,
    tombstones: {},
    ...overrides,
  };
}

function assertNonBlank(value: string, msg: string): void {
  if (!value || value.trim().length === 0) throw new Error(msg);
}

function assertUnique<T>(items: T[], msg: string): void {
  if (new Set(items).size !== items.length) throw new Error(msg);
}

function validateReasonableIsoDate(iso: string, label: string): void {
  const ms = parseIsoDateUtcMs(iso);
  const year = new Date(ms).getUTCFullYear();
  const maxYear = Math.max(getNow().getFullYear(), new Date().getFullYear()) + 5;
  if (year < 2000 || year > maxYear) {
    throw new Error(`Invalid ${label} date out of range: ${iso}`);
  }
}

export function validateTimetable(t: Timetable): void {
  if (!Number.isInteger(t.onboardingStep) || t.onboardingStep < 0 || t.onboardingStep > 3) {
    throw new Error("Invalid onboardingStep");
  }
  if (t.setupStep !== null && (!Number.isInteger(t.setupStep) || t.setupStep < 0 || t.setupStep >= SETUP_STEPS)) {
    throw new Error("Invalid setupStep");
  }
  if (t.schemaVersion !== 2 && t.schemaVersion !== 3) {
    throw new Error("Unsupported timetable version");
  }
  assertNonBlank(t.name, "Timetable name cannot be blank");
  for (const s of t.subjects) {
    assertNonBlank(s.id, "Subject ID cannot be blank");
    assertNonBlank(s.name, "Subject name cannot be blank");
    if (!Number.isInteger(s.colour) || s.colour < 0 || s.colour > 0xffffffff) {
      throw new Error("Subject colours must be valid ARGB values");
    }
  }
  const subjectIds = new Set(t.subjects.map((s) => s.id));
  assertUnique(t.subjects.map((s) => s.id), "Duplicate subject IDs");

  for (const s of t.sessions) {
    assertNonBlank(s.id, "Session ID cannot be blank");
    assertNonBlank(s.subjectId, "Session subjectId cannot be blank");
    if (!Number.isInteger(s.day) || s.day < 1 || s.day > 7) throw new Error("Invalid session day");
    validateTimeSpan(s.time);
    if (s.cycleWeek !== null && (!Number.isInteger(s.cycleWeek) || s.cycleWeek < 1 || s.cycleWeek > t.cycle.weeks)) {
      throw new Error("Invalid session cycleWeek");
    }
    if (!subjectIds.has(s.subjectId)) throw new Error("Unknown session subject");
  }
  assertUnique(t.sessions.map((s) => s.id), "Duplicate session IDs");

  for (const b of t.breaks) {
    assertNonBlank(b.id, "Break ID cannot be blank");
    assertNonBlank(b.name, "Break name cannot be blank");
    if (b.days.length === 0 || b.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      throw new Error("Invalid break days");
    }
    assertUnique(b.days, "Duplicate break days");
    validateTimeSpan(b.time);
    if (b.cycleWeek !== null && (!Number.isInteger(b.cycleWeek) || b.cycleWeek < 1 || b.cycleWeek > t.cycle.weeks)) {
      throw new Error("Invalid break cycleWeek");
    }
  }
  assertUnique(t.breaks.map((b) => b.id), "Duplicate break IDs");

  for (const d of t.days) {
    if (!Number.isInteger(d.day) || d.day < 1 || d.day > 7) throw new Error("Invalid day");
    validateTimeSpan(d.time);
  }
  assertUnique(t.days.map((d) => d.day), "Duplicate day hours");

  for (const p of t.periods) {
    assertNonBlank(p.id, "Period ID cannot be blank");
    assertNonBlank(p.name, "Period name cannot be blank");
    validateTimeSpan(p.time);
  }
  assertUnique(t.periods.map((p) => p.id), "Duplicate period IDs");

  if (!Number.isInteger(t.cycle.weeks) || t.cycle.weeks < 1 || t.cycle.weeks > 52) {
    throw new Error("Invalid cycle weeks");
  }
  parseIsoDateUtcMs(t.cycle.anchorDate);

  for (const h of t.holidays) {
    assertNonBlank(h.id, "Holiday ID cannot be blank");
    assertNonBlank(h.name, "Holiday name cannot be blank");
    if (parseIsoDateUtcMs(h.endDate) < parseIsoDateUtcMs(h.startDate)) {
      throw new Error("Holiday endDate cannot precede startDate");
    }
  }
  assertUnique(t.holidays.map((h) => h.id), "Duplicate holiday IDs");

  for (const ex of t.exceptions) {
    const day = isoDayOfWeek(ex.date);
    if (ex.closed && (ex.sessions.length > 0 || ex.breaks.length > 0)) {
      throw new Error("Closed exception cannot have sessions or breaks");
    }
    assertUnique(ex.sessions.map((s) => s.id), "Duplicate exception session IDs");
    assertUnique(ex.breaks.map((b) => b.id), "Duplicate exception break IDs");
    for (const s of ex.sessions) {
      if (s.day !== day || s.cycleWeek !== null) throw new Error("Invalid exception session");
      validateTimeSpan(s.time);
      if (!subjectIds.has(s.subjectId)) throw new Error("Unknown exception subject");
    }
    for (const b of ex.breaks) {
      if (b.days.length !== 1 || b.days[0] !== day || b.cycleWeek !== null) throw new Error("Invalid exception break");
      validateTimeSpan(b.time);
    }
  }
  assertUnique(t.exceptions.map((e) => e.date), "Duplicate exception dates");

  for (const c of t.checkIns) {
    validateReasonableIsoDate(c.date, "check-in");
  }
  for (const d of t.frozenDays) {
    validateReasonableIsoDate(d, "frozen day");
  }

  const assignments = t.assignments ?? [];
  for (const a of assignments) {
    assertNonBlank(a.id, "Assignment ID cannot be blank");
    assertNonBlank(a.title, "Assignment title cannot be blank");
    parseIsoDateUtcMs(a.dueDate);
    if (a.dueMinute !== null && (!Number.isInteger(a.dueMinute) || a.dueMinute < 0 || a.dueMinute > 1439)) {
      throw new Error("Invalid assignment dueMinute");
    }
    if (a.subjectId !== null && !subjectIds.has(a.subjectId)) {
      throw new Error("Unknown assignment subject");
    }
  }
  assertUnique(assignments.map((a) => a.id), "Duplicate assignment IDs");

  if (
    t.schemaVersion !== 3 &&
    (t.cycle.weeks !== 1 ||
      t.holidays.length > 0 ||
      t.exceptions.length > 0 ||
      t.sessions.some((s) => s.cycleWeek !== null) ||
      t.breaks.some((b) => b.cycleWeek !== null))
  ) {
    throw new Error("Schema v2 cannot contain v3 dated fields");
  }
}

export function validateCollection(c: TimetableCollection): void {
  if (c.format !== "cc.xdan.tempo.library" || c.formatVersion !== 1) {
    throw new Error("Unsupported timetable collection");
  }
  if (c.timetables.length === 0) throw new Error("Keep at least one timetable");
  for (const saved of c.timetables) {
    assertNonBlank(saved.id, "SavedTimetable id cannot be blank");
    validateTimetable(saved.timetable);
  }
  assertUnique(c.timetables.map((t) => t.id), "Duplicate timetable IDs");
  if (!c.timetables.some((t) => t.id === c.activeId)) {
    throw new Error("Active timetable not found");
  }
}

// ---- Collection Immutable Operations ----

export function activeTimetable(c: TimetableCollection): Timetable {
  const found = c.timetables.find((t) => t.id === c.activeId);
  if (!found) throw new Error("Active timetable not found");
  return found.timetable;
}

export function isReadOnlyTimetable(t: Timetable): boolean {
  return t.person !== null;
}

export function ownTimetable(c: TimetableCollection): Timetable {
  const active = activeTimetable(c);
  if (!isReadOnlyTimetable(active)) return active;
  return c.timetables.find((t) => !isReadOnlyTimetable(t.timetable))?.timetable ?? active;
}

export function updateTimetableInCollection(
  c: TimetableCollection,
  id: string,
  transform: (t: Timetable) => Timetable,
  now = Date.now(),
): TimetableCollection {
  if (!c.timetables.some((t) => t.id === id)) throw new Error("Timetable no longer exists");
  const nextTombstones = { ...c.tombstones };
  delete nextTombstones[id];
  return {
    ...c,
    timetables: c.timetables.map((entry) =>
      entry.id === id ? { ...entry, timetable: transform(entry.timetable), updatedAt: now } : entry,
    ),
    tombstones: nextTombstones,
  };
}

/**
 * A brand-new timetable created from within the app (timetable manager).
 * It starts NOT onboarded so creating one opens the setup flow — but scoped
 * to timetable-relevant steps only (see onboardingStepIds), never the
 * account/welcome or celebrations steps: the user is already in the app.
 * Appearance, purpose and progress carry over from the current own timetable
 * so the setup starts from sensible defaults and the app doesn't change
 * theme under the user.
 */
export function newTimetableForCollection(c: TimetableCollection, name: string): Timetable {
  const source =
    c.timetables.find((t) => t.id === c.activeId && t.timetable.person === null)?.timetable ??
    c.timetables.find((t) => t.timetable.person === null)?.timetable;
  return createTimetable({
    name,
    onboarded: false,
    onboardingStep: 0,
    appearance: source ? { ...source.appearance } : defaultAppearance(),
    purpose: source?.purpose ?? null,
    progress: source?.progress ?? "CELEBRATIONS",
  });
}

export type OnboardingStepId =
  | "welcome"
  | "purpose"
  | "days"
  | "periods"
  | "subjects"
  | "theme"
  | "progress"
  | "done";

/**
 * Steps for the onboarding/setup flow. First-run (scoped = false) keeps the
 * full flow including the account welcome and progress/celebrations steps.
 * A new timetable created from within the app (scoped = true) only asks
 * about the timetable itself: purpose, days/hours, periods (school/college),
 * subjects/lessons and theme — no account step, no celebrations step.
 */
export function onboardingStepIds(scoped: boolean, includePeriods: boolean): OnboardingStepId[] {
  const timetableSteps: OnboardingStepId[] = includePeriods
    ? ["purpose", "days", "periods", "subjects", "theme"]
    : ["purpose", "days", "subjects", "theme"];
  return scoped
    ? [...timetableSteps, "done"]
    : ["welcome", ...timetableSteps, "progress", "done"];
}

/**
 * True when the active timetable is a new one being set up from within the
 * app: it isn't onboarded yet, but another own timetable already is — so
 * this is not first-run and setup should be scoped to timetable steps.
 * Abandoning setup mid-flow and relaunching lands back here (the new
 * timetable is still active and not onboarded); the scoped flow offers
 * "Skip setup" and switching timetables, so the user is never trapped.
 */
/**
 * True when closing the account modal during first-run onboarding should
 * advance past the welcome step: the user now has a signed-in, unlocked
 * account, so onboarding continues at the purpose step. Without this the
 * welcome screen just reappears after successful account creation/sign-in
 * (a fresh account's vault has no onboarded timetable to sync down, so the
 * app gate keeps showing onboarding). Cancelling the modal signed-out, or
 * closing it while the vault is still locked (recovery-code / blocked
 * states), stays on welcome.
 */
export function shouldContinueOnboardingAfterAccount(
  currentStepId: OnboardingStepId,
  accountId: string | null,
  vaultKey: string | null,
): boolean {
  return currentStepId === "welcome" && !!accountId && !!vaultKey;
}

export function isScopedTimetableSetup(c: TimetableCollection): boolean {
  const active = c.timetables.find((t) => t.id === c.activeId)?.timetable;
  if (!active || active.onboarded) return false;
  return c.timetables.some(
    (t) => t.id !== c.activeId && t.timetable.onboarded && t.timetable.person === null,
  );
}

export function addTimetableToCollection(
  c: TimetableCollection,
  id: string,
  timetable: Timetable,
  now = Date.now(),
): TimetableCollection {
  const nextTombstones = { ...c.tombstones };
  delete nextTombstones[id];
  return {
    ...c,
    activeId: id,
    timetables: [...c.timetables, { id, timetable, updatedAt: now }],
    tombstones: nextTombstones,
  };
}

export function selectTimetableInCollection(c: TimetableCollection, id: string): TimetableCollection {
  if (!c.timetables.some((t) => t.id === id)) throw new Error("Timetable no longer exists");
  return { ...c, activeId: id };
}

export function removeTimetableFromCollection(
  c: TimetableCollection,
  id: string,
  now = Date.now(),
): TimetableCollection {
  if (!c.timetables.some((t) => t.id === id)) throw new Error("Timetable no longer exists");
  if (c.timetables.length <= 1) throw new Error("Keep at least one timetable");
  const cutoff = now - 90 * MS_PER_DAY;
  const nextTombstones: Record<string, number> = {};
  for (const [k, ts] of Object.entries({ ...c.tombstones, [id]: now })) {
    if (ts >= cutoff) nextTombstones[k] = ts;
  }
  const remaining = c.timetables.filter((t) => t.id !== id);
  const remainingOwn = remaining.filter((t) => t.timetable.person === null);
  if (remainingOwn.length === 0) {
    const freshId = crypto.randomUUID();
    return {
      ...c,
      activeId: freshId,
      timetables: [...remaining, { id: freshId, timetable: createTimetable(), updatedAt: now }],
      tombstones: nextTombstones,
    };
  }
  const activeStillOwn = remaining.find((t) => t.id === c.activeId)?.timetable.person === null;
  const nextActive = c.activeId === id || !activeStillOwn ? remainingOwn[0].id : c.activeId;
  return {
    ...c,
    activeId: nextActive,
    timetables: remaining,
    tombstones: nextTombstones,
  };
}

export function currentSetupStep(t: Timetable): number {
  if (t.setupStep !== null) return t.setupStep;
  switch (t.onboardingStep) {
    case 1: return 4;
    case 2: return 6;
    case 3: return 8;
    default: return 0;
  }
}

export function sessionWord(t: Timetable): string {
  return t.purpose ? PURPOSE_META[t.purpose].sessionWord : "session";
}

export function subjectWord(t: Timetable): string {
  return t.purpose ? PURPOSE_META[t.purpose].subjectWord : "subject";
}

export function collectionProgressMode(c: TimetableCollection): ProgressMode {
  if (c.progress !== null) return c.progress;
  return c.timetables.find((t) => t.timetable.onboarded && t.timetable.person === null)?.timetable.progress ?? "CELEBRATIONS";
}

export function collectionOwnAppearance(c: TimetableCollection): Appearance {
  const act = activeTimetable(c);
  if (act.person === null) return act.appearance;
  return c.timetables.find((t) => t.timetable.person === null)?.timetable.appearance ?? defaultAppearance();
}

// ---- Subject Icon Suggestions ----

const SUBJECT_ICON_ALIASES: Record<string, SubjectIcon> = {
  maths: "MATHS", mathematics: "MATHS", math: "MATHS",
  biology: "BIOLOGY", chemistry: "SCIENCE", science: "SCIENCE",
  physics: "PHYSICS", "computer science": "CODE", computing: "CODE",
  programming: "CODE", history: "HISTORY", geography: "GEOGRAPHY",
  english: "LITERATURE", "english literature": "LITERATURE",
  french: "LANGUAGES", spanish: "LANGUAGES", german: "LANGUAGES",
  languages: "LANGUAGES", art: "ART", design: "DESIGN",
  music: "MUSIC", drama: "DRAMA", dance: "DANCE",
  pe: "SPORT", "physical education": "SPORT", sport: "SPORT",
  economics: "ECONOMICS", business: "BUSINESS",
  psychology: "PSYCHOLOGY", engineering: "ENGINEERING",
  law: "LAW", photography: "PHOTOGRAPHY",
};

export function suggestedSubjectIcon(name: string): SubjectIcon {
  const key = name.trim().toLowerCase().replace(/\s+/g, " ");
  return SUBJECT_ICON_ALIASES[key] ?? "NONE";
}

// ---- Deep Equality & Bounded Undo/Redo History ----

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === "object" && typeof b === "object") {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA);
    const keysB = Object.keys(objB);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(objB, k) || !deepEqual(objA[k], objB[k])) return false;
    }
    return true;
  }
  return false;
}

interface HistoryEntry<T> {
  state: T;
  label: string | null;
}

export class ChangeHistory<T> {
  private readonly limit: number;
  private past: HistoryEntry<T>[] = [];
  private future: HistoryEntry<T>[] = [];
  private currentLabel: string | null = null;
  public revision = 0;

  constructor(limit = 50) {
    if (limit <= 0) throw new Error("History limit must be positive");
    this.limit = limit;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoLabel(): string | null {
    return this.canUndo ? this.currentLabel : null;
  }

  get redoLabel(): string | null {
    return this.future.length > 0 ? this.future[this.future.length - 1].label : null;
  }

  record(before: T, after: T, label: string | null): boolean {
    if (deepEqual(before, after)) return false;
    this.past.push({ state: before, label: this.currentLabel });
    while (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.currentLabel = label;
    this.revision++;
    return true;
  }

  undoTarget(): T | null {
    return this.past.length > 0 ? this.past[this.past.length - 1].state : null;
  }

  redoTarget(): T | null {
    return this.future.length > 0 ? this.future[this.future.length - 1].state : null;
  }

  didUndo(current: T): string | null {
    if (!this.canUndo) throw new Error("Nothing to undo");
    const undone = this.currentLabel;
    const target = this.past.pop()!;
    this.future.push({ state: current, label: this.currentLabel });
    this.currentLabel = target.label;
    this.revision++;
    return undone;
  }

  didRedo(current: T): string | null {
    if (!this.canRedo) throw new Error("Nothing to redo");
    const target = this.future.pop()!;
    this.past.push({ state: current, label: this.currentLabel });
    this.currentLabel = target.label;
    this.revision++;
    return target.label;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.currentLabel = null;
    this.revision++;
  }
}
