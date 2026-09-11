import { create } from "zustand";

interface AuthState {
  isAuthenticated: boolean;
  teacherName: string | null;
  login: (name: string) => void;
  logout: () => void;
}

const STORAGE_KEY = "parakh:auth";

function loadInitial(): Pick<AuthState, "isAuthenticated" | "teacherName"> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { isAuthenticated: false, teacherName: null };
    return JSON.parse(raw);
  } catch {
    return { isAuthenticated: false, teacherName: null };
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  ...loadInitial(),
  login: (name: string) => {
    const next = { isAuthenticated: true, teacherName: name };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    set(next);
  },
  logout: () => {
    window.localStorage.removeItem(STORAGE_KEY);
    set({ isAuthenticated: false, teacherName: null });
  },
}));
