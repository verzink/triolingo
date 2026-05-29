import type { CalendarDay } from "@triolingo/shared/progress";
import { speakingTime } from "../report/format";

type PracticeDay = { date: string; details: string[] };

const minuteMs = 60_000;

const step2Minutes = 3;

const step3Minutes = 6;

const step4Minutes = 10;

const daysPerWeek = 7;

const longDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short" });

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function calendarStep({ conversations, speakingMs }: CalendarDay): 0 | 1 | 2 | 3 | 4 {
  if (conversations === 0) {
    return 0;
  }
  const minutes = speakingMs / minuteMs;
  if (minutes < step2Minutes) {
    return 1;
  }
  if (minutes < step3Minutes) {
    return 2;
  }
  return minutes < step4Minutes ? 3 : 4;
}

export function practiceDay({ day, conversations, speakingMs }: CalendarDay): PracticeDay {
  const date = longDate.format(day);
  if (conversations === 0) {
    return { date, details: ["no practice"] };
  }
  const count = counted(conversations, "conversation");
  return {
    date,
    details: speakingMs === 0 ? [count] : [count, `${speakingTime(speakingMs)} of speaking`],
  };
}

export function monthLabel([monday]: CalendarDay[]): string | null {
  if (monday === undefined || new Date(monday.day).getDate() > daysPerWeek) {
    return null;
  }
  return shortMonth.format(monday.day);
}

export function calendarSummary(weeks: CalendarDay[][]): string {
  const practiceDays = weeks.flat().filter(({ conversations }) => conversations > 0).length;
  const lastWeeks = `in the last ${weeks.length} weeks`;
  return practiceDays === 0
    ? `No practice ${lastWeeks}`
    : `${counted(practiceDays, "practice day")} ${lastWeeks}`;
}
