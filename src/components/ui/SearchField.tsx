import { useRef } from "react";
import closeIcon from "../../assets/icons/Close.svg";
import searchIcon from "../../assets/icons/search.svg";
import "../../styles/SearchField.css";

type Props = {
  className: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
};

export default function SearchField({
  className,
  placeholder,
  value,
  onChange,
}: Props) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className={`search-field ${className}`}>
      <label className="search-field-entry">
        <img src={searchIcon} alt="" />
        <input
          ref={input}
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {value.length > 0 && (
        <button
          type="button"
          className="search-field-clear"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <img src={closeIcon} alt="" />
        </button>
      )}
    </div>
  );
}
