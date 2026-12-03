export const appConfig = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  /** Safe in the browser (sb_publishable_...). */
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  /** Server only (sb_secret_...). Bypasses Row Level Security. */
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? "",
  /** Live auction over a WebSocket. Needs a host that supports it (Vercel). */
  liveSocket: process.env.NEXT_PUBLIC_AUCTION_LIVE_SOCKET === "1",
};

// A secret key in a NEXT_PUBLIC_ variable is shipped to every browser. Throwing
// at import time makes `next build` fail before that can happen.
function isSecretKey(key: string) {
  if (key.startsWith("sb_secret_")) return true;
  try {
    // Legacy JWT keys carry their role in the payload.
    const payload = key.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "service_role";
  } catch {
    return false;
  }
}

if (isSecretKey(appConfig.supabasePublishableKey)) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a SECRET key, which would be sent to browsers. " +
      "Put the sb_publishable_ key there, and rotate the exposed secret key in Supabase.",
  );
}

export const hasBrowserSupabaseEnv = Boolean(
  appConfig.supabaseUrl && appConfig.supabasePublishableKey,
);

// With a publishable key here every query returns zero rows and no error.
const secretKeyIsPublishable = appConfig.supabaseSecretKey.startsWith("sb_publishable_");

export const hasSecretKeyEnv =
  hasBrowserSupabaseEnv && Boolean(appConfig.supabaseSecretKey) && !secretKeyIsPublishable;

export function assertBrowserSupabaseEnv() {
  if (!hasBrowserSupabaseEnv) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).",
    );
  }
}

export function assertSecretKeyEnv() {
  if (secretKeyIsPublishable) {
    throw new Error(
      "SUPABASE_SECRET_KEY holds a publishable key. Copy the sb_secret_ key from Project Settings → API Keys.",
    );
  }
  if (!hasSecretKeyEnv) {
    throw new Error("Set SUPABASE_SECRET_KEY, the sb_secret_ key (see .env.example).");
  }
}
