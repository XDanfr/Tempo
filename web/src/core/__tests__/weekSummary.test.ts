import { describe, expect, it } from "vitest";
import { addDaysIso, createTimetable, Timetable } from "../model";
import { clipSpanForCutoff, computeWeekSummary } from "../weekSummary";

function makeTable(overrides: Partial<Timetable> = {}): Timetable {
  return createTimetable({
    onboarded: true,
    subjects: [
      { id: "math", name: "Mathematics", colour: 0xffb7f397, icon: "MATHS", location: "Room 1" },
      { id: "phys", name: "Physics", colour: 0xffa2dfff, icon: "PHYSICS", location: "Lab 2" },
    ],
    days: [
      { day: 1, time: { start: 540, end: 780 } }, // Mon 09:00-13:00
      { day: 2, time: { start: 540, end: 780 } }, // Tue 09:00-13:00
      { day: 3, time: { start: 540, end: 780 } }, // Wed 09:00-13:00
    ],
    periods: [],
    sessions: [
      // Mon 09:00-10:00 Math
      { id: "s1", subjectId: "math", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      // Tue 09:00-10:00 Math, 11:00-12:00 Physics
      { id: "s2", subjectId: "math", day: 2, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      { id: "s3", subjectId: "phys", day: 2, time: { start: 660, end: 720 }, location: "", notes: "", cycleWeek: null },
      // Wed 09:00-10:00 Physics
      { id: "s4", subjectId: "phys", day: 3, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
    ],
    breaks: [
      // Tue 10:00-10:30 Break
      { id: "b1", name: "Morning break", kind: "BREAK", days: [2], time: { start: 600, end: 630 }, cycleWeek: null },
    ],
    ...overrides,
  });
}

describe("clipSpanForCutoff", () => {
  it("returns full span when effectiveAhead is false", () => {
    expect(clipSpanForCutoff({ start: 540, end: 600 }, "2026-12-14", "2026-12-15", 560, false)).toEqual({
      start: 540,
      end: 600,
    });
  });

  it("drops past dates and clips in-progress spans on today when effectiveAhead is true", () => {
    expect(clipSpanForCutoff({ start: 540, end: 600 }, "2026-12-14", "2026-12-15", 560, true)).toBeNull();
    expect(clipSpanForCutoff({ start: 540, end: 560 }, "2026-12-15", "2026-12-15", 560, true)).toBeNull();
    expect(clipSpanForCutoff({ start: 540, end: 600 }, "2026-12-15", "2026-12-15", 560, true)).toEqual({
      start: 560,
      end: 600,
    });
    expect(clipSpanForCutoff({ start: 540, end: 600 }, "2026-12-16", "2026-12-15", 560, true)).toEqual({
      start: 540,
      end: 600,
    });
  });
});

describe("computeWeekSummary", () => {
  const monday = "2026-12-14";
  const tuesday = "2026-12-15";
  const wednesday = "2026-12-16";
  const weekDates = Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));

  it("clips in-progress lesson, break, free, and bySubject totals when effectiveAhead is active", () => {
    const tt = makeTable();

    // Whole week totals:
    // Mon: 60m math + 180m free
    // Tue: 60m math + 30m break + 30m free (10:30-11:00) + 60m phys + 60m free (12:00-13:00)
    // Wed: 60m phys + 180m free
    const whole = computeWeekSummary({
      timetable: tt,
      weekDates,
      todayIso: tuesday,
      minute: 560, // Tue 09:20 (20 min into Tue Math 09:00-10:00)
      effectiveAhead: false,
      people: [],
      hiddenFriends: [],
      groups: [],
      accountId: null,
    });
    expect(whole.sessions).toBe(4);
    expect(whole.scheduledMin).toBe(240);
    expect(whole.breakMin).toBe(30);
    expect(whole.freeMin).toBe(450);

    // Still ahead on Tue at 09:20 (minute 560):
    // Mon skipped completely
    // Tue Math clipped from 09:00-10:00 -> 09:20-10:00 (40m)
    // Tue break 30m, Tue frees 30m + 60m = 90m, Tue Phys 60m
    // Wed Phys 60m, Wed free 180m
    const aheadDuringLesson = computeWeekSummary({
      timetable: tt,
      weekDates,
      todayIso: tuesday,
      minute: 560,
      effectiveAhead: true,
      people: [],
      hiddenFriends: [],
      groups: [],
      accountId: null,
    });
    expect(aheadDuringLesson.sessions).toBe(3);
    expect(aheadDuringLesson.scheduledMin).toBe(40 + 60 + 60);
    expect(aheadDuringLesson.breakMin).toBe(30);
    expect(aheadDuringLesson.freeMin).toBe(90 + 180);
    const mathSubj = aheadDuringLesson.bySubject.find((s) => s.subject.id === "math");
    expect(mathSubj?.mins).toBe(40);
    expect(mathSubj?.sessions).toBe(1);

    // Still ahead during Tue break at 10:15 (minute 615):
    // Tue break clipped from 10:00-10:30 -> 15m remaining
    const aheadDuringBreak = computeWeekSummary({
      timetable: tt,
      weekDates,
      todayIso: tuesday,
      minute: 615,
      effectiveAhead: true,
      people: [],
      hiddenFriends: [],
      groups: [],
      accountId: null,
    });
    expect(aheadDuringBreak.sessions).toBe(2);
    expect(aheadDuringBreak.scheduledMin).toBe(120);
    expect(aheadDuringBreak.breakMin).toBe(15);
    expect(aheadDuringBreak.freeMin).toBe(90 + 180);

    // Still ahead during Tue free at 12:20 (minute 740):
    // Tue 12:00-13:00 free clipped -> 40m remaining + Wed 180m = 220m
    const aheadDuringFree = computeWeekSummary({
      timetable: tt,
      weekDates,
      todayIso: tuesday,
      minute: 740,
      effectiveAhead: true,
      people: [],
      hiddenFriends: [],
      groups: [],
      accountId: null,
    });
    expect(aheadDuringFree.sessions).toBe(1);
    expect(aheadDuringFree.scheduledMin).toBe(60);
    expect(aheadDuringFree.breakMin).toBe(0);
    expect(aheadDuringFree.freeMin).toBe(40 + 180);
  });

  it("filters hiddenFriends and clips shared frees in both weekSharedSlots and sharedByDate", () => {
    const me = makeTable();
    const alex = createTimetable({
      onboarded: true,
      person: "Alex",
      days: [
        { day: 2, time: { start: 600, end: 780 } }, // Tue 10:00-13:00 free
        { day: 3, time: { start: 600, end: 720 } }, // Wed 10:00-12:00 free
      ],
    });
    const sam = createTimetable({
      onboarded: true,
      person: "Sam",
      days: [
        { day: 2, time: { start: 720, end: 780 } }, // Tue 12:00-13:00 free
      ],
    });
    const people = [
      { name: "Alex", timetable: alex },
      { name: "Sam", timetable: sam },
    ];

    // Hide Alex: only Sam's Tue 12:00-13:00 shared free remains in both card and grid bands
    const hiddenAlex = computeWeekSummary({
      timetable: me,
      weekDates,
      todayIso: tuesday,
      minute: 735, // Tue 12:15
      effectiveAhead: false,
      people,
      hiddenFriends: ["Alex"],
      groups: [],
      accountId: null,
    });
    expect(hiddenAlex.weekSharedSlots).toEqual([
      { dateIso: tuesday, dayName: "Tuesday", start: 720, end: 780, people: ["Sam"] },
    ]);
    expect(hiddenAlex.sharedByDate[tuesday]).toEqual([
      { time: { start: 720, end: 780 }, people: ["Sam"] },
    ]);
    expect(hiddenAlex.sharedByDate[wednesday]).toEqual([]);

    // With effectiveAhead = true at Tue 12:15 (735), Sam's Tue 12:00-13:00 band clips to 12:15-13:00
    const hiddenAlexAhead = computeWeekSummary({
      timetable: me,
      weekDates,
      todayIso: tuesday,
      minute: 735,
      effectiveAhead: true,
      people,
      hiddenFriends: ["Alex"],
      groups: [],
      accountId: null,
    });
    expect(hiddenAlexAhead.weekSharedSlots).toEqual([
      { dateIso: tuesday, dayName: "Tuesday", start: 735, end: 780, people: ["Sam"] },
    ]);
    expect(hiddenAlexAhead.sharedByDate[tuesday]).toEqual([
      { time: { start: 735, end: 780 }, people: ["Sam"] },
    ]);
  });

  it("clips in-progress group frees when effectiveAhead is active", () => {
    const me = makeTable();
    const alex = createTimetable({
      onboarded: true,
      person: "Alex",
      days: [{ day: 2, time: { start: 720, end: 780 } }], // Tue 12:00-13:00
    });

    const summary = computeWeekSummary({
      timetable: me,
      weekDates,
      todayIso: tuesday,
      minute: 745, // Tue 12:25
      effectiveAhead: true,
      people: [{ name: "Alex", timetable: alex }],
      hiddenFriends: [],
      groups: [
        {
          id: "g1",
          name: "Study Group",
          ownerId: "acc-me",
          isOwner: true,
          rev: 1,
          members: [
            { accountId: "acc-me", entry: null, identityPub: null, handle: null, displayName: null },
            {
              accountId: "acc-alex",
              entry: { name: "Alex", link: { id: "share-alex", key: "k-alex" } },
              identityPub: null,
              handle: null,
              displayName: null,
            },
          ],
        },
      ],
      accountId: "acc-me",
    });

    expect(summary.groupRows).toEqual([
      {
        groupName: "Study Group",
        dateIso: tuesday,
        dayName: "Tuesday",
        start: 745,
        end: 780,
        freePeople: ["Alex"],
        totalMembers: 1,
        everyone: true,
      },
    ]);
  });

  it("matches group member timetables using memberDisplayName fallbacks", () => {
    const me = makeTable();
    const sam = createTimetable({
      onboarded: true,
      person: "@sam_handle",
      days: [{ day: 2, time: { start: 720, end: 780 } }],
    });

    const summary = computeWeekSummary({
      timetable: me,
      weekDates,
      todayIso: tuesday,
      minute: 720,
      effectiveAhead: false,
      people: [{ name: "@sam_handle", timetable: sam }],
      hiddenFriends: [],
      groups: [
        {
          id: "g1",
          name: "Study Group",
          ownerId: "acc-me",
          isOwner: true,
          rev: 1,
          members: [
            { accountId: "acc-me", entry: null, identityPub: null, handle: null, displayName: null },
            {
              accountId: "acc-sam",
              entry: { name: "Member", link: { id: "share-sam", key: "k-sam" } },
              identityPub: null,
              handle: "sam_handle",
              displayName: null,
            },
          ],
        },
      ],
      accountId: "acc-me",
    });

    expect(summary.groupRows).toEqual([
      {
        groupName: "Study Group",
        dateIso: tuesday,
        dayName: "Tuesday",
        start: 720,
        end: 780,
        freePeople: ["@sam_handle"],
        totalMembers: 1,
        everyone: true,
      },
    ]);
  });
});
