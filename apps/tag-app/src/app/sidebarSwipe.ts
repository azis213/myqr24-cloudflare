/**
 * Wischgeste des mobilen Menü-Panels.
 *
 * Das Panel öffnet von rechts; ein deutlicher Wisch nach rechts schließt es.
 * Die Entscheidung liegt in einer reinen Funktion, damit sie ohne DOM und ohne
 * Pointer-Events testbar bleibt. Ein zu großer vertikaler Anteil gilt als
 * Scrollen, nicht als Wischen.
 */

export interface SwipeDelta {
  dx: number;
  dy: number;
}

/** Mindestweg nach rechts, damit die Geste zählt (CSS-Pixel). */
export const CLOSE_SWIPE_THRESHOLD = 60;

/** Erlaubter vertikaler Anteil; darüber scrollt der Nutzer. */
export const CLOSE_SWIPE_SLOP = 40;

export function isCloseSwipe(
  delta: SwipeDelta,
  threshold = CLOSE_SWIPE_THRESHOLD,
  slop = CLOSE_SWIPE_SLOP,
): boolean {
  return delta.dx >= threshold && Math.abs(delta.dy) <= slop;
}
