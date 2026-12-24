// The dialogs over the map. The first pins need none of their code, so each
// of these three downloads arrives after them (loadDialogs), or while the
// terms are read (map-files.ts). map-app.tsx opens a dialog only once its
// code is here (whenHere), so none ever shows empty.
import type { ComponentProps } from "react";
import { later } from "@/lib/later";

// Settings and the setup share most of their code.
export const settingsCode = later(() => import("./settings-and-setup"));
export const reportCode = later(() => import("./report-form"));
export const rightsCode = later(() => import("./rights-resources"));

// The setup and Settings first: they are the likeliest to be opened early.
export const loadDialogs = () =>
  Promise.all([settingsCode.load(), reportCode.load(), rightsCode.load()]);

type SettingsCode = NonNullable<ReturnType<typeof settingsCode.get>>;
type ReportCode = NonNullable<ReturnType<typeof reportCode.get>>;

export function SettingsDialog(props: ComponentProps<SettingsCode["SettingsDialog"]>) {
  const code = settingsCode.get();
  return code && <code.SettingsDialog {...props} />;
}

export function SetupScreen(props: ComponentProps<SettingsCode["SetupScreen"]>) {
  const code = settingsCode.get();
  return code && <code.SetupScreen {...props} />;
}

export function ReportForm(props: ComponentProps<ReportCode["ReportForm"]>) {
  const code = reportCode.get();
  return code && <code.ReportForm {...props} />;
}

export function RightsResources() {
  const code = rightsCode.get();
  return code && <code.RightsResources />;
}
