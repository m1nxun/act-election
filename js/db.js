import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocs, setDoc, deleteDoc,
  writeBatch, runTransaction, serverTimestamp, Timestamp, Bytes
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import * as cfg from "./config.js";

export const configured = Boolean(cfg.firebaseConfig.apiKey);
export const app = configured ? initializeApp(cfg.firebaseConfig) : null;
export const db = configured ? getFirestore(app) : null;
export const emulator = Boolean(cfg.emulator);
if (db && emulator) connectFirestoreEmulator(db, "127.0.0.1", 8080);

export { doc, collection, getDoc, getDocs, setDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp, Timestamp, Bytes };

export async function loadSettings() {
  if (!configured) return null;
  const s = await getDoc(doc(db, "settings", "public"));
  if (!s.exists()) return null;
  const d = s.data();
  return { title: d.title, notice: d.notice, deadline: d.deadline.toDate(), publishAt: d.publishAt.toDate() };
}

export async function loadPoster(col, id) {
  const s = await getDoc(doc(db, col, id));
  if (!s.exists()) return null;
  return new Blob([s.data().data.toUint8Array()], { type: "image/jpeg" });
}

export async function loadCandidates() {
  const s = await getDocs(collection(db, "candidates"));
  return sortCandidates(s.docs.map(d => ({ id: d.id, ...d.data() })));
}

// 이름 가나다순, 동명이인은 고정된 ID순
export function sortCandidates(list) {
  return list
    .sort((a, b) => a.name.localeCompare(b.name, "ko") || (a.id < b.id ? -1 : 1))
    .map((c, i) => ({ ...c, no: i + 1 }));
}
