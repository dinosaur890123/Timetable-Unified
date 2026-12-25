import { cx } from "../ui/cx";

/**
 * What a good screenshot has in it, as a picture rather than a list: a made-up portal, dimmed, with the timetable selected the way a
 * screenshot tool selects it. The days along the top are inside the selection, because they're the part people cut off.
 */
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
// Subject colours, and how wide each line of writing is.
const CLASSES: [number, number, number][][] = [
  [[1, 62, 40], [9, 78, 52], [1, 62, 40], [6, 58, 46], [10, 74, 52]],
  [[0, 76, 34], [4, 50, 48], [9, 78, 52], [1, 62, 40], [7, 66, 0]],
  [[6, 58, 46], [0, 76, 34], [4, 50, 48], [10, 74, 52], [6, 58, 46]],
  [[11, 66, 44], [6, 58, 46], [0, 76, 34], [3, 70, 36], [1, 62, 40]],
  [[10, 74, 52], [3, 70, 36], [11, 66, 44], [8, 44, 42], [0, 76, 34]],
];

export const PortalDrawing = ({ className }: { className?: string }) => (
  <div aria-hidden className={cx("portal", className)}>
    <div className="portal__page">
      <div className="portal__tabs"><span /><span /><span /></div>
      <div className="portal__week">
        <span className="portal__rail" />
        {DAYS.map((day, i) => <span key={day} className="portal__day"><b>{day}</b> {11 + i}</span>)}
        {CLASSES.map((row, y) => [
          <span key={`rail${y}`} className="portal__rail">{y + 1}</span>,
          ...row.map(([colour, name, who], x) => (
            <span key={`${y}${x}`} data-subject={colour} className="portal__class">
              <i style={{ width: `${name}%` }} />
              {who > 0 && <i style={{ width: `${who}%` }} />}
              {who > 0 && <i style={{ width: "22%" }} />}
            </span>
          )),
        ])}
      </div>
      <div className="portal__below"><span /><span /></div>
    </div>
    <div className="portal__select"><span /><span /><span /><span /></div>
  </div>
);
