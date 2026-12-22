import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  runTransaction,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";
import { db, isFirebaseConfigured } from "./firebase-config.js";

const ROOMS_COLLECTION = "rooms";
const RECENT_KEY = "moim_app_recent_v2";
const MY_MEMBER_KEY = "moim_app_my_member_v2";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatDateKey(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function createSeedDemoRoom() {
  const year = 2027;
  const month = 1;
  const defaultUnavailable = [2, 3, 9, 10, 16, 17, 23, 24, 30, 31].map((d) =>
    formatDateKey(year, month, d)
  );
  return {
    schemaVersion: 2,
    roomId: "demo1470",
    meetingTitle: "1470 교장",
    year,
    month,
    phase: "step2",
    adminPin: "1234",
    allowSelfJoin: true,
    confirmedDate: null,
    fallbackCandidates: [],
    members: [
      { id: "m1", name: "김은정", color: "#2563EB" },
      { id: "m2", name: "김은주", color: "#7C3AED" },
      { id: "m3", name: "정경진", color: "#DB2777" },
      { id: "m4", name: "조일형", color: "#EA580C" },
      { id: "m5", name: "박성진", color: "#0D9488" },
      { id: "m6", name: "이기태", color: "#4F46E5" },
      { id: "m7", name: "이혜숙", color: "#B45309" }
    ],
    defaultUnavailableDates: defaultUnavailable,
    memberUnavailableDates: {
      m1: [14, 22, 25].map((d) => formatDateKey(year, month, d)),
      m2: [5, 14, 20, 21].map((d) => formatDateKey(year, month, d)),
      m3: [4, 12, 13, 20, 21, 22].map((d) => formatDateKey(year, month, d)),
      m4: [12, 13].map((d) => formatDateKey(year, month, d)),
      m5: [22, 25].map((d) => formatDateKey(year, month, d)),
      m6: [1, 8, 20, 21, 25].map((d) => formatDateKey(year, month, d)),
      m7: [7, 11, 15, 18, 19, 26, 29].map((d) => formatDateKey(year, month, d))
    },
    memberStep1Done: {
      m1: true,
      m2: true,
      m3: true,
      m4: true,
      m5: true,
      m6: true,
      m7: true
    },
    memberPreferredDates: {
      m1: [6, 27, 28].map((d) => formatDateKey(year, month, d)),
      m2: [6].map((d) => formatDateKey(year, month, d)),
      m3: [6].map((d) => formatDateKey(year, month, d)),
      m4: [6].map((d) => formatDateKey(year, month, d)),
      m5: [],
      m6: [6].map((d) => formatDateKey(year, month, d)),
      m7: [6, 27, 28].map((d) => formatDateKey(year, month, d))
    },
    createdAt: "2026-12-11T09:26:00.000Z",
    updatedAt: "2026-12-17T08:25:23.354Z"
  };
}

export const RoomStorage = {
  async initSeed() {
    if (!isFirebaseConfigured) return;
    try {
      const ref = doc(db, ROOMS_COLLECTION, "demo1470");
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const seed = createSeedDemoRoom();
        await setDoc(ref, seed);
        this.addRecentRoom("demo1470");
      }
    } catch (e) {
      console.error("initSeed error:", e);
    }
  },

  async getRoom(roomId) {
    if (!roomId) return null;
    if (!isFirebaseConfigured) {
      throw new Error("Firebase 설정이 완료되지 않았습니다. firebase-config.js를 확인해 주세요.");
    }
    const ref = doc(db, ROOMS_COLLECTION, roomId);
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  },

  async saveRoom(room) {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase 설정이 완료되지 않았습니다. firebase-config.js를 확인해 주세요.");
    }
    const now = new Date().toISOString();
    const ref = doc(db, ROOMS_COLLECTION, room.roomId);
    const saved = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const payload = { ...room, updatedAt: now };
      if (!snap.exists()) {
        tx.set(ref, payload);
      } else {
        const { roomId, createdAt, adminPin, ...updatable } = payload;
        tx.update(ref, updatable);
      }
      return payload;
    });
    this.addRecentRoom(saved.roomId);
    return saved;
  },

  async updateRoomFields(roomId, fields) {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase 설정이 완료되지 않았습니다. firebase-config.js를 확인해 주세요.");
    }
    const ref = doc(db, ROOMS_COLLECTION, roomId);
    await updateDoc(ref, {
      ...fields,
      updatedAt: new Date().toISOString()
    });
  },

  async deleteRoom(roomId) {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase 설정이 완료되지 않았습니다. firebase-config.js를 확인해 주세요.");
    }
    const ref = doc(db, ROOMS_COLLECTION, roomId);
    await deleteDoc(ref);
    this.removeRecentRoom(roomId);
  },

  subscribeRoom(roomId, onUpdate, onError) {
    if (!isFirebaseConfigured || !roomId) return () => {};
    const ref = doc(db, ROOMS_COLLECTION, roomId);
    return onSnapshot(
      ref,
      (snap) => {
        onUpdate(snap.exists() ? snap.data() : null);
      },
      (err) => {
        console.error("subscribeRoom error:", err);
        if (onError) onError(err);
      }
    );
  },

  getRecentRoomIds() {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  },

  addRecentRoom(roomId) {
    const list = this.getRecentRoomIds().filter((id) => id !== roomId);
    list.unshift(roomId);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 20)));
    } catch (e) {}
  },

  removeRecentRoom(roomId) {
    const list = this.getRecentRoomIds().filter((id) => id !== roomId);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch (e) {}
  },

  async getRecentRooms() {
    if (!isFirebaseConfigured) return [];
    const ids = this.getRecentRoomIds();
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          return await this.getRoom(id);
        } catch (e) {
          return null;
        }
      })
    );
    return results.filter(Boolean);
  },

  getMyMemberId(roomId) {
    try {
      const raw = localStorage.getItem(MY_MEMBER_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      return obj[roomId] || null;
    } catch (e) {
      return null;
    }
  },

  setMyMemberId(roomId, memberId) {
    try {
      const raw = localStorage.getItem(MY_MEMBER_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      if (memberId) obj[roomId] = memberId;
      else delete obj[roomId];
      localStorage.setItem(MY_MEMBER_KEY, JSON.stringify(obj));
    } catch (e) {}
  },

  isAdminAuthed(roomId) {
    try {
      return sessionStorage.getItem(`moim_admin_${roomId}`) === "1";
    } catch (e) {
      return false;
    }
  },

  setAdminAuthed(roomId) {
    try {
      sessionStorage.setItem(`moim_admin_${roomId}`, "1");
    } catch (e) {}
  }
};
