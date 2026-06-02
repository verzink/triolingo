import { type CalendarDay, practiceCalendar } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { Section } from "../ui/Section";
import { calendarStep, calendarSummary, monthLabel, practiceDay } from "./calendar";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const shortWeekdayLength = 3;

const square = "block size-4 rounded-sm";

const shades = [
  "bg-line",
  "bg-[color-mix(in_oklch,var(--color-accent)_50%,var(--color-canvas))]",
  "bg-[color-mix(in_oklch,var(--color-accent)_67%,var(--color-canvas))]",
  "bg-[color-mix(in_oklch,var(--color-accent)_83%,var(--color-canvas))]",
  "bg-accent",
] as const;

export function PracticeCalendar({
  conversations,
  now,
}: {
  conversations: Stats["conversations"];
  now: number;
}) {
  const weeks = practiceCalendar(conversations, now);

  return (
    <Section title="Practice calendar">
      <table className="-mx-1 border-separate border-spacing-1">
        <caption className="px-1 pb-2 text-left">{calendarSummary(weeks)}</caption>
        <thead aria-hidden>
          <tr className="h-4">
            <td aria-hidden />
            {weeks.map((week, index) => (
              <td key={index} className="relative">
                <span className="absolute bottom-0 left-0 text-xs whitespace-nowrap text-muted">
                  {monthLabel(week)}
                </span>
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {weekdays.map((weekday, row) => (
            <tr key={weekday}>
              <th scope="row" className="pr-1 text-left text-xs font-normal text-muted">
                <span aria-hidden>{weekday.slice(0, shortWeekdayLength)}</span>
                <span className="sr-only">{weekday}</span>
              </th>
              {weeks.map((week, index) => {
                const day = week.at(row);
                return <td key={index}>{day !== undefined && <DaySquare day={day} />}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div aria-hidden className="mt-2 flex items-center gap-2 text-xs text-muted">
        Less
        <span className="flex gap-1">
          {shades.map((shade) => (
            <span key={shade} className={`${square} ${shade}`} />
          ))}
        </span>
        More
      </div>
    </Section>
  );
}

function DaySquare({ day }: { day: CalendarDay }) {
  const { date, details } = practiceDay(day);
  return (
    <>
      <span aria-hidden className={`${square} ${shades[calendarStep(day)]}`} />
      <span className="sr-only">{`${date}: ${details.join(", ")}`}</span>
    </>
  );
}
