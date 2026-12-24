"use client";
// The Raincoat Toast. It follows specs/components/toast/spec.yaml.
//
// Written on Radix's Toast primitive, which gives the region landmark, the order of the toasts
// for Tab, Escape, and the swipe. shadcn/ui offers a toast only through the sonner library, so
// there is no shadcn/ui source to adapt (see shadcn.lock.json). Raincoat adds what the spec asks
// for and Radix does not do: one toast at a time with a queue, its own timer that pauses, its own
// announcement, F8 to reach the toast and to go back, and room for the on-screen keyboard. Every
// color, size, and duration comes from a Raincoat token.
import { Toast as RadixToast, VisuallyHidden } from "radix-ui";
import * as React from "react";
import { CloseCross } from "../../lib/close-cross.js";
import { ToastRegionContext } from "../../lib/toast-region.js";
import { cn } from "../../lib/utils.js";
import { Button } from "./button.js";

/** How long a toast without an action stays, in milliseconds (RFC 0008). */
const TOAST_DURATION = 6000;

/** The containers that keep focus in themselves while they are open. */
const MODALS =
  '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"]';

/** What Tab stops at in the open toast: the toast, and its buttons. */
const STOPS = ["", " button"]
  .map((inside) => `[data-slot="toast"][data-state="open"]${inside}`)
  .join(", ");

/** The one action a toast can offer. */
type ToastAction = {
  /** One or two words, such as "Undo" or "View". */
  label: string;
  /** What the action does. The toast closes after it. */
  onClick: () => void;
};

/**
 * What a toast says. A toast with an action stays until it is used or closed, so it must have a
 * close button, and the close button must have a name.
 */
type ToastOptions =
  | {
      /** What happened, in one short sentence, such as "Address deleted". */
      message: string;
      action?: never;
      /** The name of a close button, such as "Close". Without it, there is no close button. */
      closeLabel?: string;
    }
  | {
      message: string;
      /** One action, such as Undo. */
      action: ToastAction;
      /** The name of the close button, such as "Close". The button shows only a cross. */
      closeLabel: string;
    };

const toastClasses = [
  // Container: a raised surface with an ink outline, as wide as its content up to the panel
  // width.
  "pointer-events-auto relative box-border m-0 flex max-w-(--rc-toast-max-width)",
  "rounded-(--rc-toast-radius) border-(length:--rc-toast-border-width) border-solid border-(--rc-toast-border-color)",
  "bg-(--rc-toast-bg) px-(--rc-toast-padding-inline) py-(--rc-toast-padding-block) text-(--rc-toast-fg)",
  "[box-shadow:var(--rc-toast-shadow)]",
  // The same focus ring as a Button, for keyboard focus only. F8 brings focus here.
  "focus-visible:outline-(length:--rc-button-focus-ring-width) focus-visible:outline-offset-(--rc-button-focus-ring-offset) focus-visible:outline-(--rc-button-focus-ring-color) focus-visible:outline-solid",
  // Entering, it slides up a short way while it fades in; leaving, the reverse. With reduced
  // motion it only fades.
  "data-[state=open]:animate-rc-toast-enter data-[state=closed]:animate-rc-toast-exit",
  "motion-reduce:data-[state=open]:animate-rc-toast-fade-in motion-reduce:data-[state=closed]:animate-rc-toast-fade-out",
];

// The parts of a toast are floats, because only floats give the action both of its places without
// measuring anything: beside the message, before the close button, while they all fit on one line,
// and otherwise under both, at the end edge. A float goes as high as it fits, and then as far to
// its side as it can. Browsers that do not know the logical sides yet get the physical ones.
const floatStart =
  "float-start not-supports-[float:inline-start]:float-left not-supports-[float:inline-start]:rtl:float-right";
const floatEnd =
  "float-end not-supports-[float:inline-end]:float-right not-supports-[float:inline-end]:rtl:float-left";

// The close button comes last for the keyboard and for assistive technology, so an empty float
// keeps its place at the end of the first line. That place is as large as the button: a small
// Button's height, with its icon grown to the person's text size. The message is at least as tall
// and leaves it free, so that an action that does not fit goes below both, never beside the place.
const closePlace =
  "size-[calc(var(--rc-button-height-sm)_-_var(--rc-button-icon-size-sm)_+_var(--rc-button-icon-size-sm)_*_tan(atan2(var(--rc-font-size-16),var(--rc-dimension-16))))]";
const besideClosePlace = cn(
  "min-h-[calc(var(--rc-button-height-sm)_-_var(--rc-button-icon-size-sm)_+_var(--rc-button-icon-size-sm)_*_tan(atan2(var(--rc-font-size-16),var(--rc-dimension-16))))]",
  "py-[calc((var(--rc-button-height-sm)_-_var(--rc-button-icon-size-sm)_+_var(--rc-button-icon-size-sm)_*_tan(atan2(var(--rc-font-size-16),var(--rc-dimension-16)))_-_1lh)_/_2)]",
  "max-w-[calc(100%_-_(var(--rc-button-height-sm)_-_var(--rc-button-icon-size-sm)_+_var(--rc-button-icon-size-sm)_*_tan(atan2(var(--rc-font-size-16),var(--rc-dimension-16))))_-_var(--rc-toast-gap))]",
);

/**
 * The parts inside a toast. `Closes` wraps each button: in a live toast it makes the button close
 * the toast, and in a static one it leaves the button as it is.
 */
function ToastParts({
  options,
  onClose,
  Closes,
}: {
  options: ToastOptions;
  onClose?: () => void;
  Closes: (props: { children: React.ReactElement }) => React.ReactNode;
}) {
  const { message, action, closeLabel } = options;
  return (
    <>
      {/* Each part has the gap below it, for the part that may come under it, and the negative
          margin takes the last one back. */}
      <div
        data-slot="toast-content"
        className="mb-[calc(0px_-_var(--rc-toast-gap))] flow-root min-w-0 flex-auto"
      >
        {closeLabel !== undefined && (
          <div
            aria-hidden="true"
            className={cn(floatEnd, "ms-(--rc-toast-gap) mb-(--rc-toast-gap)", closePlace)}
          />
        )}
        <RadixToast.Description
          data-slot="toast-message"
          // The first line is centered on the buttons beside it. Lines break by the rules of the
          // message's language, read from lang, as in Text: strictly for Japanese, and between
          // whole words for Korean. The action's label, a Button's, breaks by the same rules.
          className={cn(
            floatStart,
            "m-0 mb-(--rc-toast-gap) box-border py-[calc((var(--rc-button-height-sm)_-_1lh)_/_2)] font-(family-name:--rc-toast-message-font-family) text-(length:--rc-toast-message-font-size) leading-(--rc-toast-message-line-height) font-(--rc-toast-message-font-weight) tracking-(--rc-toast-message-letter-spacing) wrap-break-word text-pretty whitespace-normal [&:lang(ja)]:[line-break:strict] [&:lang(ko)]:break-keep",
            closeLabel !== undefined && besideClosePlace,
          )}
        >
          {message}
        </RadixToast.Description>
        {action && (
          <Closes>
            <Button
              data-slot="toast-action"
              variant="ghost"
              size="sm"
              className={cn(floatEnd, "ms-(--rc-toast-gap) mb-(--rc-toast-gap)")}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          </Closes>
        )}
      </div>
      {closeLabel !== undefined && (
        <Closes>
          <Button
            data-slot="toast-close"
            variant="ghost"
            size="sm"
            aria-label={closeLabel}
            leadingIcon={<CloseCross data-slot="toast-close-icon" />}
            // At the end of the first line.
            className="absolute end-(--rc-toast-padding-inline) top-(--rc-toast-padding-block)"
            onClick={onClose}
          />
        </Closes>
      )}
    </>
  );
}

const Unchanged = ({ children }: { children: React.ReactElement }) => children;
const ClosesTheToast = ({ children }: { children: React.ReactElement }) => (
  <RadixToast.Close asChild>{children}</RadixToast.Close>
);

type ToastProps = Omit<React.ComponentProps<"div">, "children"> &
  ToastOptions & {
    /** Called by the close button. */
    onClose?: () => void;
  };

/**
 * A toast as `ToastProvider` draws it, standing still: for documentation, design reviews, and
 * tests. It is not announced and does not close by itself. To show a toast to people, use
 * `useToast()`.
 */
function Toast({ message, action, closeLabel, onClose, className, ...props }: ToastProps) {
  const options = { message, action, closeLabel } as ToastOptions;
  return (
    <div data-slot="toast" className={cn(toastClasses, className)} {...props}>
      <ToastParts options={options} onClose={onClose} Closes={Unchanged} />
    </div>
  );
}

type ToastContextValue = {
  /** Shows a toast now, or after the toasts already waiting. */
  show: (toast: ToastOptions) => void;
};

const ToastContext = React.createContext<ToastContextValue | null>(null);

/**
 * Shows toasts from anywhere inside a `ToastProvider`:
 *
 *     const toast = useToast();
 *     toast.show({ message: "Address deleted", action: { label: "Undo", onClick: undo }, closeLabel: "Close" });
 */
function useToast(): ToastContextValue {
  const context = React.useContext(ToastContext);
  if (!context) throw new Error("useToast() needs a ToastProvider around the component.");
  return context;
}

/**
 * Whether the app is in the background: its page hidden, as when the person switches to another
 * tab or app, or locks the screen.
 */
function useInBackground() {
  const [background, setBackground] = React.useState(false);
  React.useEffect(() => {
    const update = () => setBackground(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return background;
}

/**
 * How far the on-screen keyboard reaches up into the window, in pixels: the distance from the
 * bottom of the visible part of the page to the bottom of the window.
 */
function useKeyboardInset() {
  const [inset, setInset] = React.useState(0);
  React.useEffect(() => {
    const shown = window.visualViewport;
    if (!shown) return;
    const update = () => setInset(Math.max(0, window.innerHeight - shown.height - shown.offsetTop));
    update();
    shown.addEventListener("resize", update);
    shown.addEventListener("scroll", update);
    return () => {
      shown.removeEventListener("resize", update);
      shown.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

type QueuedToast = { id: number; options: ToastOptions };

/** One toast on the screen, with its timer. It reports when it has left the screen. */
function LiveToast({
  toast,
  inBackground,
  onClose,
  onGone,
}: {
  toast: QueuedToast;
  inBackground: boolean;
  onClose: () => void;
  onGone: () => void;
}) {
  const [open, setOpen] = React.useState(true);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const remaining = React.useRef(TOAST_DURATION);
  const element = React.useRef<HTMLLIElement>(null);
  // Whether the Escape being handled was pressed outside the toast. See onEscapeKeyDown below.
  const escapeOutside = React.useRef(false);
  const timed = toast.options.action === undefined;
  const paused = hovered || focused || inBackground;

  // The provider's handler changes with every render; the timer should not restart with it.
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const close = React.useCallback(() => {
    setOpen(false);
    onCloseRef.current();
  }, []);

  // The timer runs only while the toast is open and not paused, and goes on from where it
  // stopped. A toast with an action has none.
  React.useEffect(() => {
    if (!timed || !open || paused) return;
    const started = Date.now();
    const timer = setTimeout(close, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [timed, open, paused, close]);

  return (
    <RadixToast.Root
      ref={element}
      data-slot="toast"
      open={open}
      onOpenChange={(next) => {
        if (!next && !escapeOutside.current) close();
      }}
      // Radix closes a toast on an Escape pressed anywhere while the toast is the layer opened
      // last, as it is when it was shown from a dialog, and gives that Escape to no other layer.
      // Raincoat closes a toast only on an Escape pressed in it (RFC 0008). For an Escape
      // pressed elsewhere, Radix asks to close the toast at once, in this same call, and
      // onOpenChange refuses. The Escape is not prevented, which would also stop Radix asking:
      // a prevented Escape counts as handled, and the dialog or the page would ignore it.
      onEscapeKeyDown={(event) => {
        const target = event.target;
        escapeOutside.current = !(target instanceof Node && element.current?.contains(target));
        queueMicrotask(() => {
          escapeOutside.current = false;
        });
      }}
      // An Escape pressed in the toast closes it, also when a dialog is the layer opened last:
      // the dialog has then prevented it, to stay open, and Radix would leave the toast open too.
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) close();
      }}
      className={cn(toastClasses)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      // The toast follows a swipe down, and goes back if the swipe stops short.
      onSwipeMove={(event) => {
        event.currentTarget.style.translate = `0 ${event.detail.delta.y}px`;
      }}
      onSwipeCancel={(event) => {
        event.currentTarget.style.translate = "";
      }}
    >
      <ToastParts options={toast.options} Closes={ClosesTheToast} />
      <WhenGone open={open} onGone={onGone} />
    </RadixToast.Root>
  );
}

/**
 * Calls `onGone` once the toast has left the screen. Radix unmounts a closed toast when its exit
 * animation ends, and this with it. An unmount while open, as React's strict mode does, is not
 * the toast leaving.
 */
function WhenGone({ open, onGone }: { open: boolean; onGone: () => void }) {
  const state = React.useRef({ open, onGone });
  state.current = { open, onGone };
  React.useEffect(
    () => () => {
      if (!state.current.open) state.current.onGone();
    },
    [],
  );
  return null;
}

type ToastProviderProps = {
  /**
   * The name of the region that holds the toasts, in the app's language, such as
   * "Notifications". Assistive technology lists it with the page's landmarks. Mention F8 in it,
   * if you like: "Notifications (F8)".
   */
  label: string;
  /**
   * Room to leave below the toasts for a bar the app keeps at the bottom of the window: a
   * number of pixels, or any CSS length.
   */
  bottomInset?: number | string;
  children?: React.ReactNode;
};

/**
 * Shows toasts, one at a time, at the bottom center of the window. Put it around the app once;
 * `useToast()` shows a toast from anywhere inside it.
 *
 * A toast never takes focus. F8 moves focus to the toast, and F8 again moves it back.
 */
function ToastProvider({ label, bottomInset = 0, children }: ToastProviderProps) {
  const [queue, setQueue] = React.useState<QueuedToast[]>([]);
  const [announcement, setAnnouncement] = React.useState("");
  const nextId = React.useRef(0);
  const viewport = React.useRef<HTMLOListElement>(null);
  const [region, setRegion] = React.useState<HTMLElement | null>(null);
  const attachViewport = React.useCallback((list: HTMLOListElement | null) => {
    viewport.current = list;
    setRegion(list?.closest<HTMLElement>("[role=region]") ?? list);
  }, []);
  const returnFocusTo = React.useRef<HTMLElement | null>(null);
  const inBackground = useInBackground();
  const keyboard = useKeyboardInset();
  // Radix announces each toast itself, with the provider's label before the message. Raincoat
  // announces the message alone, from the status region below, so Radix's goes nowhere.
  const [nowhere] = React.useState(() =>
    typeof document === "undefined" ? undefined : document.createElement("div"),
  );

  const show = React.useCallback((options: ToastOptions) => {
    nextId.current += 1;
    const id = nextId.current;
    setQueue((waiting) => [...waiting, { id, options }]);
  }, []);
  const context = React.useMemo(() => ({ show }), [show]);

  const current = queue[0];
  // The message is announced when its toast appears, and cleared when the toast closes, so the
  // same message twice in a row is announced twice.
  React.useEffect(() => {
    setAnnouncement(current ? current.options.message : "");
  }, [current]);

  /** Returns focus to where it was before F8, if focus is among the toasts. */
  const returnFocus = React.useCallback(() => {
    if (!region?.contains(document.activeElement)) return;
    const target = returnFocusTo.current;
    returnFocusTo.current = null;
    if (target?.isConnected) target.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  }, [region]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "F8" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      const region = viewport.current;
      if (!region) return;
      if (region.contains(document.activeElement)) {
        event.preventDefault();
        returnFocus();
        return;
      }
      const toast = region.querySelector<HTMLElement>('[data-slot="toast"][data-state="open"]');
      if (!toast) return;
      event.preventDefault();
      returnFocusTo.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      toast.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [returnFocus]);

  // An open dialog keeps focus in itself and the toasts. Tab past the last button of a toast, or
  // back past the toast, goes to where focus was in the dialog, and not to the page behind it.
  React.useEffect(() => {
    if (!region) return;
    const inModal = (target: EventTarget | null) =>
      target instanceof HTMLElement && target.isConnected && target.closest(MODALS) !== null;
    const onFocusIn = (event: FocusEvent) => {
      if (inModal(event.relatedTarget)) returnFocusTo.current = event.relatedTarget as HTMLElement;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Radix has moved focus within the toasts by now, and prevented the key, unless there was
      // nowhere to go.
      if (event.key !== "Tab" || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      if (!inModal(returnFocusTo.current)) return;
      event.preventDefault();
      // It leaves Option+Tab alone, by which a keyboard reaches buttons in Safari.
      const stops = event.altKey ? [...region.querySelectorAll<HTMLElement>(STOPS)] : [];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = stops[at + (event.shiftKey ? -1 : 1)];
      if (next) next.focus();
      else returnFocus();
    };
    region.addEventListener("focusin", onFocusIn);
    region.addEventListener("keydown", onKeyDown);
    return () => {
      region.removeEventListener("focusin", onFocusIn);
      region.removeEventListener("keydown", onKeyDown);
    };
  }, [region, returnFocus]);

  const clearance = typeof bottomInset === "number" ? `${bottomInset}px` : bottomInset;

  return (
    <ToastContext.Provider value={context}>
      <RadixToast.Provider
        label={label}
        duration={Number.POSITIVE_INFINITY}
        swipeDirection="down"
        announcerContainer={nowhere}
      >
        <ToastRegionContext value={region}>{children}</ToastRegionContext>
        {current && (
          <LiveToast
            key={current.id}
            toast={current}
            inBackground={inBackground}
            onClose={() => {
              setAnnouncement("");
              // Radix has moved focus from the closing toast to the region. Send it back.
              returnFocus();
            }}
            onGone={() => setQueue((waiting) => waiting.filter(({ id }) => id !== current.id))}
          />
        )}
        <RadixToast.Viewport
          ref={attachViewport}
          data-slot="toast-viewport"
          label={label}
          // F8 is handled above, so that it also goes back.
          hotkey={[]}
          // Above an open dialog and its scrim (z-50), so that the action can be pressed (RFC 0008).
          className="pointer-events-none fixed inset-x-0 bottom-0 z-60 m-0 box-border flex list-none flex-col items-center p-(--rc-toast-margin) outline-none"
          // Above the on-screen keyboard, or above the app's bottom bar and the device's own
          // bottom edge, whichever is higher.
          style={{
            bottom: `max(${keyboard}px, calc(${clearance} + env(safe-area-inset-bottom, 0px)))`,
          }}
        />
      </RadixToast.Provider>
      {/* Read by assistive technology after whatever it is saying. */}
      <VisuallyHidden.Root data-slot="toast-announcer" role="status" aria-live="polite">
        {announcement}
      </VisuallyHidden.Root>
    </ToastContext.Provider>
  );
}

export {
  Toast,
  type ToastAction,
  type ToastOptions,
  type ToastProps,
  ToastProvider,
  type ToastProviderProps,
  useToast,
};
