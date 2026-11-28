import { useRef } from "react";
import closeIcon from "../../assets/icons/Close.svg";
import "../../styles/DateFilter.css";

export default function DateFilter({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (date: string) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="date-filter">
      <input
        ref={input}
        type="date"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear date filter"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <img src={closeIcon} alt="" width="24" height="24" />
        </button>
      )}
    </div>
  );
}
