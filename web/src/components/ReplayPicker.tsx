import { REPLAY_MODES, type ReplayMode } from "../api/types";
import input from "./RunInput.module.css";
import styles from "./ReplayPicker.module.css";

/** What each mode is called. */
const NAMES: Readonly<Record<ReplayMode, string>> = {
  slots: "As its steps say",
  latest: "Latest answers",
  off: "Ask every model",
};

/** What each mode does to a step that asks a model (Azathoth's ADR 0153). */
const MEANINGS: Readonly<Record<ReplayMode, string>> = {
  slots:
    "A step that replays gives a recorded answer as often as its slots say, and otherwise asks its model.",
  latest:
    "Each step that asks a model is given the latest answer found, and asks only when none is. Re-run the steps before the one you're editing for nothing.",
  off: "Every step asks its model, and what it answers is recorded.",
};

/**
 * How a run replays its models' recorded answers: as its steps say, unless
 * a person editing a later step wants the earlier ones' latest answers, or
 * none. Production only ever replays as its steps say.
 */
export function ReplayPicker({
  value,
  onChange,
}: {
  readonly value: ReplayMode;
  readonly onChange: (value: ReplayMode) => void;
}) {
  return (
    <fieldset className={input.panel}>
      <legend className={input.legend}>Replay</legend>
      <div className={input.modes} role="radiogroup" aria-label="How the run replays">
        {REPLAY_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            role="radio"
            className={input.mode}
            aria-checked={value === mode}
            onClick={() => {
              onChange(mode);
            }}
          >
            {NAMES[mode]}
          </button>
        ))}
      </div>
      <p className={styles.hint} aria-live="polite">
        {MEANINGS[value]}
      </p>
    </fieldset>
  );
}
