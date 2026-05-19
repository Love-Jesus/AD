import { useState, ChangeEvent, forwardRef, useImperativeHandle, useRef } from "react";
import { Search, X } from "lucide-react";
import "./SearchBar.css";

interface SearchBarProps {
  placeholder?: string;
  onSearch?: (query: string) => void;
  className?: string;
  initialValue?: string;
  hideClearButton?: boolean;
}

export interface SearchBarRef {
  focus: () => void;
  clear: () => void;
}

export const SearchBar = forwardRef<SearchBarRef, SearchBarProps>(({
  placeholder = "Search...",
  onSearch,
  className = "",
  initialValue = "",
  hideClearButton = false,
}, ref) => {
  const [query, setQuery] = useState(initialValue);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setQuery(value);
    if (onSearch) {
      onSearch(value);
    }
  };

  const handleClear = () => {
    setQuery("");
    if (onSearch) {
      onSearch("");
    }
  };

  // Expose methods to parent component
  useImperativeHandle(ref, () => ({
    focus: () => {
      inputRef.current?.focus();
    },
    clear: () => {
      setQuery("");
      if (onSearch) {
        onSearch("");
      }
    }
  }));

  return (
    <div className={`search-container ${className} ${isFocused ? "focused" : ""}`}>
      <Search className="search-icon" size={18} />
      <input
        ref={inputRef}
        type="text"
        className="search-input"
        placeholder={placeholder}
        value={query}
        onChange={handleChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
      />
      {query && !hideClearButton && (
        <button className="clear-button" onClick={handleClear}>
          <X size={16} />
        </button>
      )}
    </div>
  );
});
