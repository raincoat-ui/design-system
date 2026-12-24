"use client";
// The region that holds the toasts, for the components that keep focus to themselves while they
// are open. A dialog moves focus back when it leaves the dialog. The toasts are drawn over it, and
// F8 moves focus to them, so for a dialog they are not outside.
import { FocusScope } from "radix-ui/internal";
import * as React from "react";

/** The region of the `ToastProvider` around a component, once it is on the page. */
export const ToastRegionContext = React.createContext<HTMLElement | null>(null);

/**
 * Counts the toasts as part of the dialog around this component: focus may move to them and
 * back, and they are not closed off from touch or scrolling. Rendered inside a dialog's content.
 */
export function ToastsInReach() {
  FocusScope.useFocusScopeBranch(React.useContext(ToastRegionContext));
  return null;
}
