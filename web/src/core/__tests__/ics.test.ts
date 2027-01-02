import { describe, expect, it } from "vitest";
import { exportTimetableToIcs, importIcsToTimetable } from "../ics";
import { createTimetable, validateTimetable } from "../model";

describe("core/ics RFC 5545 codec", () => {
  it("exports recurring sessions with RRULE, INTERVAL, LOCATION, DESCRIPTION, and incomplete assignments", () => {
    const tt = createTimetable({
      name: "Autumn Term",
      onboarded: true,
      cycle: { weeks: 2, anchorDate: "2026-09-07" },
      subjects: [
        { id: "s1", name: "Maths", colour: 0xffb7f397, icon: "MATHS", location: "Room 101" },
        { id: "s2", name: "Biology; Lab", colour: 0xfface0d3, icon: "BIOLOGY", location: "East Wing, B2" },
      ],
      sessions: [
        {
          id: "l1",
          subjectId: "s1",
          day: 1,
          time: { start: 540, end: 600 },
          location: "",
          notes: "Bring calculator\nChapter 3",
          cycleWeek: 1,
        },
        {
          id: "l2",
          subjectId: "s2",
          day: 3,
          time: { start: 660, end: 750 },
          location: "East Wing, B2",
          notes: "",
          cycleWeek: 2,
        },
      ],
      assignments: [
        {
          id: "a1",
          title: "Problem set 4",
          subjectId: "s1",
          dueDate: "2026-09-14",
          dueMinute: 1020,
          notes: "Questions 1-8",
          completed: false,
        },
        {
          id: "a2",
          title: "Lab report",
          subjectId: "s2",
          dueDate: "2026-09-18",
          dueMinute: null,
          notes: "PDF upload",
          completed: false,
        },
        {
          id: "a3",
          title: "Already done",
          subjectId: null,
          dueDate: "2026-09-08",
          dueMinute: null,
          notes: "",
          completed: true,
        },
      ],
    });

    const ics = exportTimetableToIcs(tt, "2026-09-07");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("X-WR-CALNAME:Autumn Term");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO;INTERVAL=2");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=WE;INTERVAL=2");
    expect(ics).toContain("SUMMARY:Maths");
    expect(ics).toContain("SUMMARY:Biology\\; Lab");
    expect(ics).toContain("LOCATION:East Wing\\, B2");
    expect(ics).toContain("DESCRIPTION:Bring calculator\\nChapter 3");
    expect(ics).toContain("SUMMARY:[Maths] Problem set 4");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260918");
    expect(ics).not.toContain("Already done");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("imports multi-day BYDAY, folded lines, escaped text, and assignments into a valid Timetable", () => {
    const sample = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "X-WR-CALNAME:University",
      "BEGIN:VEVENT",
      "UID:1@example.com",
      "DTSTART:20260907T090000",
      "DTEND:20260907T103000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR",
      "SUMMARY:Computer Science",
      "LOCATION:Hall A\\, Floor 2",
      "DESCRIPTION:Lectures on algorithms",
      " and data structures",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:2@example.com",
      "DTSTART;VALUE=DATE:20260920",
      "DTEND;VALUE=DATE:20260921",
      "SUMMARY:[Computer Science] Assignment 1",
      "DESCRIPTION:Submit repo link",
      "CATEGORIES:ASSIGNMENT",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const imported = importIcsToTimetable(sample, "Spring");
    expect(() => validateTimetable(imported)).not.toThrow();
    expect(imported.name).toBe("Spring");
    expect(imported.onboarded).toBe(true);
    expect(imported.subjects).toHaveLength(1);
    expect(imported.subjects[0].name).toBe("Computer Science");
    expect(imported.subjects[0].icon).toBe("CODE");
    expect(imported.subjects[0].location).toBe("Hall A, Floor 2");
    expect(imported.sessions).toHaveLength(3);
    expect(imported.sessions.map((s) => s.day)).toEqual([1, 3, 5]);
    expect(imported.sessions[0].notes).toBe("Lectures on algorithmsand data structures");
    expect(imported.assignments).toHaveLength(1);
    expect(imported.assignments?.[0].title).toBe("Assignment 1");
    expect(imported.assignments?.[0].dueDate).toBe("2026-09-20");
    expect(imported.assignments?.[0].subjectId).toBe(imported.subjects[0].id);
  });

  it("round-trips a Tempo timetable through export -> import without losing sessions or assignments", () => {
    const original = createTimetable({
      name: "My Week",
      onboarded: true,
      subjects: [
        { id: "s1", name: "Physics", colour: 0xffa2dfff, icon: "PHYSICS", location: "Lab 1" },
      ],
      sessions: [
        {
          id: "l1",
          subjectId: "s1",
          day: 2,
          time: { start: 600, end: 690 },
          location: "Lab 1",
          notes: "Optics",
          cycleWeek: null,
        },
      ],
      assignments: [
        {
          id: "a1",
          title: "Quiz prep",
          subjectId: "s1",
          dueDate: "2026-09-25",
          dueMinute: null,
          notes: "Waves chapter",
          completed: false,
        },
      ],
    });

    const roundTripped = importIcsToTimetable(exportTimetableToIcs(original, "2026-09-07"), "My Week");
    expect(() => validateTimetable(roundTripped)).not.toThrow();
    expect(roundTripped.subjects[0].name).toBe("Physics");
    expect(roundTripped.sessions).toHaveLength(1);
    expect(roundTripped.sessions[0].day).toBe(2);
    expect(roundTripped.sessions[0].time).toEqual({ start: 600, end: 690 });
    expect(roundTripped.assignments).toHaveLength(1);
    expect(roundTripped.assignments?.[0].title).toBe("Quiz prep");
  });
});
