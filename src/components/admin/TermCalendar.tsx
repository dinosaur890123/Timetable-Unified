import { termWeeks } from "@/lib/client/admin/school";
import { shortDate } from "@/lib/client/format";
import { mondayOf } from "@/lib/timetable/time";
import type { CalendarDay, Term } from "@/lib/timetable/types";
import { cx } from "../ui/cx";
import "./admin.css";

const LETTERS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

/** A term laid out by week, so a letter on the wrong week or a holiday on the wrong day is easy to spot. */
export const TermCalendar = ({ term, days, today, className }: { term: Term; days: CalendarDay[]; today: string; className?: string }) => {
  const weeks = termWeeks(term, days);
  if (!weeks.length) return null;
  const monday = mondayOf(today);
  return (
    <table className={cx("weeks", className)}>
      <caption className="sr-only">{term.name}, week by week</caption>
      <thead><tr><th scope="col" className="!text-left"><span className="sr-only">Week</span></th>{LETTERS.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week.monday} className={week.letter === "B" ? "weeks__week--b" : undefined} data-now={week.monday === monday ? "" : undefined}>
            <th scope="row">{week.number > 0 ? week.number : "–"}{week.letter}</th>
            {week.days.map((day) => {
              const first = day.date.endsWith("-01") || day === weeks[0].days[0];
              return (
                <td
                  key={day.date} title={day.label ?? undefined}
                  className={cx("weeks__day", !day.inTerm ? "weeks__day--out" : day.mark === "off" ? "weeks__day--off" : day.mark === "bells" && "weeks__day--bells", day.date === today && "weeks__day--today")}
                >
                  <span>{first ? shortDate(day.date) : Number(day.date.slice(8))}</span>
                  {day.label && <span className="sr-only">, {day.label}</span>}
                  {!day.inTerm && <span className="sr-only">, not at school</span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
};
