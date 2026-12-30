import "server-only";
import { featureOn } from "./features";
import { createAdminClient } from "./supabase/admin";

// Whether photos can be stored and shown here: false where the server has no
// secret key (Vercel's preview deployments). The page is told when it is made,
// so that the report form needn't ask.
export const photosAvailable = () => featureOn("photos") && createAdminClient() !== null;
