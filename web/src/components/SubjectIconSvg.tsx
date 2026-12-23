import { SubjectIcon } from "../core/model";

interface Props {
  icon: SubjectIcon;
  size?: number;
  "aria-hidden"?: boolean;
}

export const SUBJECT_ICON_PATHS: Partial<Record<SubjectIcon, string>> = {
  CODE: "M8 17 3 12l5-5M16 7l5 5-5 5M14 4l-4 16",
  SCIENCE: "M9 3h6M10 3v5l-5 9a2 2 0 0 0 1.7 3h10.6A2 2 0 0 0 19 17l-5-9V3",
  MUSIC: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  PERSON: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-3.5 3.6-6 8-6s8 2.5 8 6",
  WORK: "M4 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm5 0V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2",
  BOOK: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5",
  MATHS: "M4 7h6M7 4v6M14 7h6M14 17h6M15.5 14l3 6M4 15l6 6M10 15l-6 6",
  ART: "M12 3a9 9 0 1 0 0 18c1.5 0 2.5-1 2.5-2.3 0-.6-.2-1.1-.6-1.5-.4-.4-.6-.9-.6-1.5 0-1.1.9-2 2-2H18a4 4 0 0 0 3-6.7A9 9 0 0 0 12 3Z",
  HISTORY: "M12 8v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  LANGUAGES: "M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6",
  GEOGRAPHY: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
  BIOLOGY: "M7 3c0 5 10 5 10 10M17 3c0 5-10 5-10 10M7 13c0 5 10 5 10 8M17 13c0 5-10 5-10 8",
  PHYSICS: "M12 12m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M12 2c3.5 0 6 4.5 6 10s-2.5 10-6 10-6-4.5-6-10 2.5-10 6-10ZM3 8c2-2.5 7.5-1.5 13 2.3s7.5 8.5 5 11-7.5 1.5-13-2.3-7.5-8.5-5-11Z",
  LITERATURE: "M12 6c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v15",
  WRITING: "M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3Z",
  ECONOMICS: "M3 3v18h18M7 15l4-4 3 3 6-6",
  BUSINESS: "M3 21h18M5 21V7l7-4 7 4v14M9 11h1M14 11h1M9 15h1M14 15h1",
  LAW: "M12 3v18M6 7h12M6 7l-3 6h6l-3-6Zm12 0l-3 6h6l-3-6ZM8 21h8",
  MEDICINE: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z",
  PSYCHOLOGY: "M9.5 4A4.5 4.5 0 0 0 5 8.5c0 .7.2 1.4.5 2A4 4 0 0 0 4 14c0 2 1.5 3.6 3.5 3.9V20h9v-2.1A4 4 0 0 0 20 14a4 4 0 0 0-1.5-3.5c.3-.6.5-1.3.5-2A4.5 4.5 0 0 0 14.5 4c-1 0-1.9.3-2.5.9-.6-.6-1.5-.9-2.5-.9Z",
  SPORT: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM4.9 8.5l7.1 3.5 7.1-3.5M12 12v10",
  FITNESS: "M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12",
  DANCE: "M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-4 7 4-1 4 2-3 4 3 5M9 14l-3 6",
  DRAMA: "M5 5h6v6a3 3 0 0 1-6 0V5Zm8 4h6v6a3 3 0 0 1-6 0V9Z",
  FILM: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 0v14M16 5v14M3 10h5M3 14h5M16 10h5M16 14h5",
  PHOTOGRAPHY: "M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm8 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z",
  DESIGN: "M12 3 3 20h18L12 3Zm0 7 4 7H8l4-7Z",
  ENGINEERING: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 1 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z",
  ROBOTICS: "M12 2v3M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm3 4h.01M15 12h.01M9 16h6",
  ELECTRONICS: "M9 9h6v6H9V9Zm3-7v4M12 18v4M2 12h4M18 12h4M6 6h12v12H6V6Z",
  GAMING: "M6 12h4M8 10v4M15 11h.01M17 13h.01M5 8h14a3 3 0 0 1 3 3l-1 5a2 2 0 0 1-3.5 1.3L15 15H9l-2.5 2.3A2 2 0 0 1 3 16l-1-5a3 3 0 0 1 3-3Z",
  NETWORKING: "M12 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM11 9l-4 6M13 9l4 6M8 17h8",
  SECURITY: "M12 3 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3Zm-2.5 9.5 2 2 3.5-4",
  TRAVEL: "M2 16l20-8-8 13-2-6-6-2 16-7",
  CAR: "M5 17H3v-5l2-5h14l2 5v5h-2m-12 0a2 2 0 1 0 4 0m4 0a2 2 0 1 0 4 0M5 12h14",
  BUS: "M6 4h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 8h12M7 19v2M17 19v2",
  BIKE: "M5.5 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm13 0a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 17l-2-6h5l3 6M9 8h3",
  WALK: "M13 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-2 5-3 5v6m3-11 4 3 3 2m-7 0 2 7",
  COFFEE: "M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a2 2 0 0 1 0 4h-2",
  LUNCH: "M7 3v8a2 2 0 0 0 4 0V3M9 13v8M17 3v18M17 3c2 2 2 6 0 8",
  BREAK: "M17 8h2a2 2 0 0 1 0 4h-2M4 8h13v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm3-4v2m4-2v2",
  CHANGEOVER: "M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3",
  REST: "M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z",
  SHOPPING: "M6 7h12l1 13H5L6 7Zm3 0V5a3 3 0 0 1 6 0v2",
  VOLUNTEER: "M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9Z",
  MEETING: "M4 6h16v10H7l-3 3V6Z",
  CALL: "M6 4h4l2 5-2.5 1.5a11 11 0 0 0 4 4L15 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 6a2 2 0 0 1 2-2Z",
  EMAIL: "M4 6h16v12H4V6Zm0 1 8 6 8-6",
  HOME: "M4 10.5 12 4l8 6.5V20H4v-9.5Z",
  OFFICE: "M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M9 7h2m4 0h2M9 11h2m4 0h2M9 15h6",
  LIBRARY: "M5 4h3v16H5V4Zm5 0h3v16h-3V4Zm5 1 3-1 2 15-3 1-2-15Z",
  CALENDAR: "M4 5h16v15H4V5Zm4-2v4m8-4v4M4 10h16",
  TIME: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2",
  STAR: "M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8l-5.8 3.1 1.1-6.5L2.6 9.8l6.5-.9L12 3Z",
  HEART: "M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9Z",
  IDEA: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3Z",
  CHECK: "M5 13l4 4L19 7",
  FOLDER: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z",
  TOOLS: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 1 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z",
  NATURE: "M12 21V10m0 0C7 10 5 6 5 3c4 0 7 2 7 7Zm0 0c5 0 7-4 7-7-4 0-7 2-7 7Z",
  PETS: "M7.5 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm9 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM5 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm14 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM9 18c0-2 1.3-4 3-4s3 2 3 4c0 1-1.3 1.5-3 1.5S9 19 9 18Z",
  ACCESSIBILITY: "M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM5 9h14m-7 0v5l-3 6m3-6 3 6",
};

export function getSubjectIconPath(icon: SubjectIcon): string | null {
  if (icon === "NONE") return null;
  return SUBJECT_ICON_PATHS[icon] ?? SUBJECT_ICON_PATHS.BOOK ?? null;
}

export function SubjectIconSvg({ icon, size = 18, "aria-hidden": ariaHidden = true }: Props) {
  const d = getSubjectIconPath(icon);
  if (!d) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={ariaHidden}
    >
      <path d={d} />
    </svg>
  );
}

export function formatIconName(icon: SubjectIcon): string {
  if (icon === "NONE") return "None";
  return icon
    .toLowerCase()
    .split("_")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}
