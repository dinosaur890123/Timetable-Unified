import "./import.css";

export const ImportSkeleton = () => (
  <div className="start" aria-hidden>
    <div className="bar" />
    <div className="start__body">
      <div className="start__words">
        <span className="skeleton block h-10 w-72 max-w-full rounded-chip bg-wash-2 max-md:h-9" />
        <span className="skeleton mt-3 block h-11 w-96 max-w-full rounded-chip bg-wash" />
      </div>
    </div>
  </div>
);
