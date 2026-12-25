// After a press that opens a dialog, or "Submit a report": waits until it is
// there and takes presses. For half a second it ignores them, as the rest of a
// double press (lib/double-press.ts).
export async function opened(page, selector = ".modal, .pick-banner") {
  await page.waitForSelector(selector);
  await page.waitForTimeout(550);
}
