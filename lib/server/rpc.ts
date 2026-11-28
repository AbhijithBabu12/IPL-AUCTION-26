// True when a Postgres function is not installed yet (migration not applied).
// Callers then take their older multi-write path so the app keeps working.
export function isMissingRpc(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    Boolean(error.message?.includes("Could not find the function"))
  );
}
