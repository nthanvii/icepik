/**
 * After a form shows an error, put the cursor back in the field that needs
 * fixing and select what's in it, so typing replaces it. `prefer` picks one
 * field when a message marks several (a wrong login marks the username and
 * the password, but the password is the likelier mistake). Waits a frame so
 * the error's aria-invalid is on the page first.
 */
export function focusInvalid(form: HTMLFormElement | null, prefer?: string) {
  if (!form) return;
  window.requestAnimationFrame(() => {
    const marked = 'input[aria-invalid="true"]:not([hidden]):not(:disabled)';
    const field =
      (prefer ? form.querySelector<HTMLInputElement>(`${marked}${prefer}`) : null) ??
      form.querySelector<HTMLInputElement>(marked);
    if (!field) return;
    field.focus();
    field.select();
  });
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
