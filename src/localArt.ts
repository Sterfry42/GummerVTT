const art = new Map<string, { portrait?: string; token?: string }>();
export async function loadLocalArt() {
  if (!import.meta.env.DEV) return;
  try {
    const r = await fetch("/.local-art/manifest.json");
    if (!r.ok || !r.headers.get("content-type")?.includes("json")) return;
    for (const [key, value] of Object.entries(await r.json()))
      if (value && typeof value === "object") art.set(key, value);
  } catch {
    /* The local test set is optional. */
  }
}
export function localArt(key?: string, token = false) {
  const a = art.get(key ?? "");
  return (token ? a?.token || a?.portrait : a?.portrait || a?.token) || "";
}
