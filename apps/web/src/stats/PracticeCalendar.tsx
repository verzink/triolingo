import { type CalendarDay, practiceCalendar } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { useId } from "react";
import { calendarStep, calendarSummary, dayLabel, monthLabel } from "./calendar";
import { Card } from "./Card";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const shortWeekdayLength = 3;

const square =
  "block rounded-sm forced-color-adjust-none forced-colors:outline forced-colors:-outline-offset-1 forced-colors:outline-[CanvasText]";

const shades = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"] as const;

export function PracticeCalendar({
  conversations,
  now,
}: {
  conversations: Stats["conversations"];
  now: number;
}) {
  const summaryId = useId();
  const weeks = practiceCalendar(conversations, now);

  return (
    <Card
      title="Practice calendar"
      subline={calendarSummary(weeks)}
      sublineId={summaryId}
      className="flex flex-col"
    >
      <div className="m-auto pt-4">
        <table aria-labelledby={summaryId} className="-mx-1 border-separate border-spacing-1">
          <thead aria-hidden>
            <tr className="h-5">
              <td aria-hidden />
              {weeks.map((week, index) => (
                <td key={index} className="relative">
                  <span className="absolute bottom-0.5 left-0 text-xs whitespace-nowrap text-muted">
                    {monthLabel(week)}
                  </span>
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((weekday, row) => (
              <tr key={weekday}>
                <th scope="row" className="pr-1.5 text-left text-xs font-normal text-muted">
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
        <div aria-hidden className="mt-3 flex items-center justify-end gap-2 text-xs text-muted">
          Less
          <span className="flex gap-1">
            {shades.map((shade) => (
              <span key={shade} className={`size-3 ${square} ${shade}`} />
            ))}
          </span>
          More
        </div>
      </div>
    </Card>
  );
}

function DaySquare({ day }: { day: CalendarDay }) {
  return (
    <>
      <span aria-hidden className={`size-4.5 ${square} ${shades[calendarStep(day)]}`} />
      <span className="sr-only">{dayLabel(day)}</span>
    </>
  );
}
