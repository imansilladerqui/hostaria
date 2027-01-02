/** A few choices side by side, one always picked: which rooms, which view. */
export const Segmented = <Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Names the group for screen readers. */
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) => (
  <fieldset className="flex w-fit max-w-full flex-wrap gap-tight rounded-panel border border-line bg-surface p-tight">
    <legend className="sr-only">{label}</legend>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={`h-control-sm cursor-pointer rounded-control px-group text-small font-semibold transition-colors ${value === option.value ? "bg-ink text-surface" : "text-subtle hover:bg-ground"}`}
      >
        {option.label}
      </button>
    ))}
  </fieldset>
);
