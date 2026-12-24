import type * as React from "react";

/**
 * The cross of a close button, drawn here rather than taken from an icon set. Its stroke is the
 * one of the Button's spinner, an eighth of the icon's size, on every platform.
 */
export function CloseCross(props: React.ComponentProps<"svg">) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" {...props}>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
