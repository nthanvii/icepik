import type { ReactNode, Ref } from "react";

// A row with a switch: its name, a line under it, and the switch itself.
export function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
  card = false,
  ref,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  // On a card of its own, as in Settings, General.
  card?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className={card ? "switch-row info-card" : "switch-row"}>
      <span className="switch-text">
        <span id={`${id}-label`} className="switch-label">
          {label}
        </span>
        {hint ? (
          <span id={`${id}-hint`} className="detail-hint">
            {hint}
          </span>
        ) : null}
      </span>
      <span className="switch">
        <input
          ref={ref}
          type="checkbox"
          role="switch"
          // Safari on iPhone: a haptic tick when it flips (the system setting).
          {...{ switch: "" }}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-labelledby={`${id}-label`}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        <span className="switch-track" aria-hidden="true" />
      </span>
    </label>
  );
}
