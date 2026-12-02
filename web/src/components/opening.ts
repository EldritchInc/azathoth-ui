import { createContext } from "react";

import type { Size } from "../graph";

/** The size of a step's node opened to show the workflow it runs (ADR 0020). */
export const OPEN_SIZE: Size = { width: 640, height: 400 };

/** How tall an opened node's own top is, above the workflow it shows. */
export const OPEN_TOP = 64;

/** How many workflows deep steps open, counting the one a step on the canvas runs. */
export const DEEPEST = 3;

/**
 * The steps opened on a canvas, by their nodes' ids, how to open or close
 * one, and the workflows already open on the way to them: the canvas's own.
 */
export interface Opening {
  readonly opened: ReadonlySet<string>;
  readonly toggle: (id: string) => void;
  readonly path: readonly string[];
}

/** The canvas's opened steps, when there is a canvas that opens them. */
export const OpeningContext = createContext<Opening | null>(null);
