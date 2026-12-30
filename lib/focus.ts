import { useEffect, useRef } from "react";

/**
 * Enter in a form with several boxes goes to the next one while that is still
 * empty, as a phone keyboard's "Next" key promises, instead of sending a form
 * that can only answer with an error. With the next box filled (a password
 * manager fills them together), Enter sends the form as usual. Not while an
 * input method is composing (Enter then picks the word).
 */
export function enterToNextEmpty(event: React.KeyboardEvent<HTMLFormElement>) {
  const field = event.target;
  if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
  if (!(field instanceof HTMLInputElement) || !field.value) return;
  const fields = [...event.currentTarget.querySelectorAll<HTMLInputElement>("input:not([hidden]):not(:disabled)")];
  const next = fields[fields.indexOf(field) + 1];
  if (!next?.required || next.value) return;
  event.preventDefault();
  next.focus();
}

/**
 * After a form shows an error, puts the cursor back in the field that needs
 * fixing and selects what's in it, so typing replaces it. Call the function
 * together with setting the message: focus moves once that message is on the
 * page, and the field's aria-invalid with it. `prefer` picks one field when a
 * message marks several (a wrong login marks the username and the password,
 * but the password is the likelier mistake).
 */
export function useFocusInvalid(message: object | null) {
  const asked = useRef<{ form: HTMLFormElement; prefer?: string } | null>(null);
  useEffect(() => {
    if (!message || !asked.current) return;
    const { form, prefer } = asked.current;
    asked.current = null;
    const marked = 'input[aria-invalid="true"]:not([hidden]):not(:disabled)';
    const field =
      (prefer ? form.querySelector<HTMLInputElement>(`${marked}${prefer}`) : null) ??
      form.querySelector<HTMLInputElement>(marked);
    field?.focus();
    field?.select();
  }, [message]);
  return (form: HTMLFormElement, prefer?: string) => {
    asked.current = { form, prefer };
  };
}

/**
 * Call from a button that removes its own list row (or changes it). Once
 * the list redraws, focus stays where the person was: the same row's first
 * button if the row is still there, else the next row's, else the row
 * before, else the first button after the list. Leaves focus alone if it
 * already moved somewhere on purpose.
 */
export function keepFocusInList(button: HTMLElement) {
  const row = button.closest("li");
  const list = row?.parentElement;
  if (!row || !list) return;
  const index = Array.from(list.children).indexOf(row);
  window.requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const rows = Array.from(list.children);
    const near = row.isConnected ? row : (rows[index] ?? rows[index - 1]);
    const after = list.parentElement?.querySelector<HTMLElement>(
      `:scope > :not(ul, ol) button:not(:disabled)`,
    );
    const target = near?.querySelector<HTMLElement>("button:not(:disabled)") ?? after;
    target?.focus();
  });
}

/**
 * A dialog shows its next page or section: it starts at the top, with focus on
 * `focus` in it (its heading, say), so keyboard users carry on from there and
 * screen readers read it. `kind`: the caller's own dialog, as another one can
 * wait behind it. While it waits there itself, nothing moves.
 * Returns the dialog.
 */
export function startAtTop(kind: string, focus: string | null = null) {
  const dialog = document.querySelector<HTMLElement>(`.modal-layer[data-kind="${kind}"]:not([hidden])`);
  if (!dialog) return null;
  for (const box of [dialog, ...dialog.querySelectorAll(".modal, .split-pane")]) box.scrollTo(0, 0);
  if (focus) dialog.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  return dialog;
}

/** Focus the first of these that is on screen and can take focus. */
export function focusFirst(candidates: (HTMLElement | string | null)[]) {
  for (const candidate of candidates) {
    const element =
      typeof candidate === "string" ? document.querySelector<HTMLElement>(candidate) : candidate;
    if (
      element?.isConnected &&
      element.getClientRects().length &&
      getComputedStyle(element).visibility !== "hidden" &&
      !element.closest("[inert]")
    ) {
      element.focus({ preventScroll: true });
      return;
    }
  }
}
