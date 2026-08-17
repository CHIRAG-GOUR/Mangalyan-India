import { useSyncExternalStore } from "react";

/**
 * View state: camera mode, selection and presentation toggles.
 *
 * Kept outside React so the render loop can read it every frame without
 * causing re-renders, while the HUD subscribes through useSyncExternalStore.
 */

export type CameraId =
  | "FREE"
  | "WIDE"
  | "PAD"
  | "ENGINE"
  | "TOWER"
  | "GROUND"
  | "TRACK"
  | "ONBOARD"
  | "FOLLOW"
  | "CLOSE"
  | "SEP";

export const CAMERAS: { id: CameraId; label: string }[] = [
  { id: "FREE", label: "FREE ORBIT" },
  { id: "WIDE", label: "WIDE ESTABLISHING" },
  { id: "PAD", label: "LAUNCH PAD" },
  { id: "ENGINE", label: "ENGINE BAY" },
  { id: "TOWER", label: "SERVICE TOWER" },
  { id: "GROUND", label: "GROUND CAM" },
  { id: "TRACK", label: "LONG RANGE TRACKER" },
  { id: "ONBOARD", label: "ONBOARD" },
  { id: "FOLLOW", label: "VEHICLE FOLLOW" },
  { id: "CLOSE", label: "CLOSE-UP DETAIL" },
  { id: "SEP", label: "SEPARATION CAM" },
];

export type Quality = "HIGH" | "BALANCED";

interface ViewState {
  camera: CameraId;
  /** Automatic shot direction. Ignored in FREE. */
  auto: boolean;
  muted: boolean;
  quality: Quality;
  /** Currently selected component id, for the inspector. */
  selected: string | null;
  /** Component under the cursor. */
  hovered: string | null;
  /** World-space point to focus on double-click. */
  focusPoint: [number, number, number] | null;
  /** Which HUD panel is open. */
  panel: "TELEMETRY" | "ASSEMBLY" | "CHECKS" | "DEPARTMENTS" | "WEATHER" | "MISSION" | "REPORT";
}

let state: ViewState = {
  camera: "WIDE",
  auto: true,
  muted: false,
  quality: "HIGH",
  selected: null,
  hovered: null,
  focusPoint: null,
  panel: "TELEMETRY",
};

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
    // Choosing a camera by hand takes over from the automatic director; the
    // director's own cuts pass fromAuto and leave it running.
    if (!fromAuto) state.auto = false;
    state.camera = c;
    emit();
  },
  setAuto(a: boolean) {
    state.auto = a;
    if (a && state.camera === "FREE") state.camera = "WIDE";
    emit();
  },
  setMuted(m: boolean) {
    state.muted = m;
    emit();
  },
  setQuality(q: Quality) {
    state.quality = q;
    emit();
  },
  select(id: string | null) {
    state.selected = id;
    emit();
  },
  hover(id: string | null) {
    if (state.hovered === id) return;
    state.hovered = id;
    emit();
  },
  setFocusPoint(p: [number, number, number] | null) {
    state.focusPoint = p;
    // Focus point changes every pointer move; no re-render needed.
  },
  setPanel(p: ViewState["panel"]) {
    state.panel = p;
    emit();
  },
};

export function useView() {
  return useSyncExternalStore(viewStore.subscribe, viewStore.get, viewStore.get);
}
