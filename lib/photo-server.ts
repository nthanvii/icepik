import "server-only";
import { photosOn } from "./features";
import { createAdminClient, createDemoAdminClient } from "./supabase/admin";
import { pickDemo } from "./supabase/config";

export function photoClient(useDemo: boolean) {
  return useDemo ? createDemoAdminClient() : createAdminClient();
}

// Whether photos can be stored and shown here: false where the server has no
// secret key (Vercel's preview deployments). The page is told when it is made,
// so that the report form needn't ask.
export function photosAvailable(demo: boolean) {
  const useDemo = pickDemo(demo);
  return useDemo !== null && photosOn(useDemo) && photoClient(useDemo) !== null;
}
