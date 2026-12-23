import type { BoardData } from "./model";
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("gummer", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("boards");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function restore(): Promise<BoardData | undefined> {
  const db = await database;
  return new Promise((resolve, reject) => {
    const req = db.transaction("boards").objectStore("boards").get("current");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function save(snapshot: BoardData) {
  const db = await database;
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("boards", "readwrite");
    tx.objectStore("boards").put(snapshot, "current");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
