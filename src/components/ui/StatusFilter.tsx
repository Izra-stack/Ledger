import { useId, useRef, useState } from "react";
import dropdownIcon from "../../assets/icons/drop-down.svg";
import "../../styles/StatusFilter.css";

export default function StatusFilter<T extends string>({
  value,
  options,
  change,
  label,
}: {
  value: T;
  options: readonly T[];
  change: (value: T) => void;
  label: string;
}) {
  const optionsId = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="status-filter"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          close();
        }
      }}
    >
      <button
        type="button"
        className="status-filter-trigger"
        ref={trigger}
        aria-label={`${label}: ${value}`}
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={() => setOpen((current) => !current)}
      >
        {value}
        <img className="status-filter-icon" src={dropdownIcon} alt="" />
      </button>
      <ul
        id={optionsId}
        className="status-filter-options"
        hidden={!open}
        aria-label="Status options"
      >
        {options
          .filter((option) => option !== value)
          .map((option) => (
            <li key={option}>
              <button
                type="button"
                data-status={option}
                onClick={() => {
                  change(option);
                  close();
                }}
              >
                {option}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
