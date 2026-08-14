import { useSyncExternalStore } from "react";

export type CameraId = "WIDE" | "PAD" | "ENGINE" | "TOWER" | "GROUND" | "TRACK" | "ONBOARD" | "ORBIT";

export const CAMERAS: { id: CameraId; label: string }[] = [
  { id: "WIDE", label: "WIDE ESTABLISHING" },
  { id: "PAD", label: "PAD PERIMETER" },
  { id: "ENGINE", label: "ENGINE BAY" },
  { id: "TOWER", label: "TOWER 04" },
  { id: "GROUND", label: "GROUND CAM 12" },
  { id: "TRACK", label: "LONG RANGE TRACKER" },
  { id: "ONBOARD", label: "ONBOARD FWD" },
  { id: "ORBIT", label: "FREE ORBIT" },
];

interface ViewState {
  camera: CameraId;
  auto: boolean;
  muted: boolean;
  quality: "HIGH" | "BALANCED";
}

let state: ViewState = { camera: "WIDE", auto: true, muted: false, quality: "HIGH" };
const listeners = new Set<() => void>();

function emit() {
  state = { ...state };
  listeners.forEach((l) => l());
}

export const viewStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setCamera(c: CameraId, fromAuto = false) {
    if (!fromAuto) state.auto = false;
    state.camera = c;
    emit();
  },
  setAuto(a: boolean) {
    state.auto = a;
    emit();
  },
  setMuted(m: boolean) {
    state.muted = m;
    emit();
  },
  setQuality(q: ViewState["quality"]) {
    state.quality = q;
    emit();
  },
};

export function useView() {
  return useSyncExternalStore(viewStore.subscribe, viewStore.get, viewStore.get);
}
