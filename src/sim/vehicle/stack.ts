/**
 * StageModel / assembly stack.
 *
 * Describes the PSLV-XL as a set of components with 3D attachment sockets, and
 * tracks which of them the commander has actually attached. Every engineering
 * check and every department review reads this structure — so a "GO" always
 * reflects the real configuration, never a hardcoded constant.
 */

import { PS1, PS2, PS3, PS4, PSOM_XL, HEAT_SHIELD, SPACECRAFT } from "./pslv";

export type ComponentCategory =
  | "STRUCTURE"
  | "PROPULSION"
  | "AVIONICS"
  | "PAYLOAD"
  | "GUIDANCE";

export interface ComponentDef {
  id: string;
  label: string;
  designation: string;
  category: ComponentCategory;
  /** Dry mass contribution, kg. */
  dryMass: number;
  /** Propellant carried by this component, kg. */
  propMass: number;
  /** Height of the socket above the vehicle base, m. */
  y: number;
  /** Component length along the stack axis, m. */
  length: number;
  /** Outer diameter, m. */
  diameter: number;
  /** Components that must already be attached before this one can be. */
  requires: string[];
  /** Radial offset for strap-on hardware, m. Zero for core components. */
  radius?: number;
  /** Angular position around the core for strap-on hardware, radians. */
  angle?: number;
  /** Short engineering note shown in the inspector. */
  note: string;
}

/* Stack geometry, measured from the base of PS1 upward. Lengths are the
 * published component lengths; the small gaps between them are the interstage
 * structures, which are modelled as part of the upper component. */
const Y_PS1 = 0;
const Y_PS2 = PS1.length; // 20.34
const Y_PS3 = Y_PS2 + PS2.length; // 33.14
const Y_PS4 = Y_PS3 + PS3.length; // 36.68
const Y_BAY = Y_PS4 + PS4.length; // 39.68
const Y_SPACECRAFT = Y_BAY + 1.2;
const Y_SHIELD = Y_PS4 + PS4.length;

/** The six PSOM-XL strap-ons. Four are ground-lit, two air-lit. */
export const STRAP_ON_IDS = ["SOM1", "SOM2", "SOM3", "SOM4", "SOM5", "SOM6"] as const;
export type StrapOnId = (typeof STRAP_ON_IDS)[number];

/** Ignition group: the two air-lit motors are diametrically opposed. */
export const AIR_LIT: StrapOnId[] = ["SOM5", "SOM6"];
export const GROUND_LIT: StrapOnId[] = ["SOM1", "SOM2", "SOM3", "SOM4"];

const strapOnComponents: ComponentDef[] = STRAP_ON_IDS.map((id, i) => ({
  id,
  label: `STRAP-ON MOTOR ${i + 1}`,
  designation: PSOM_XL.designation,
  category: "PROPULSION" as const,
  dryMass: PSOM_XL.dryMass.value,
  propMass: PSOM_XL.propMass.value,
  y: 1.6,
  length: PSOM_XL.length,
  diameter: PSOM_XL.diameter,
  requires: ["PS1"],
  radius: PS1.diameter / 2 + PSOM_XL.diameter / 2 + 0.08,
  angle: (i / 6) * Math.PI * 2,
  note: AIR_LIT.includes(id)
    ? "Air-lit motor. Ignites in flight at approximately T+25 s."
    : "Ground-lit motor. Ignites on the pad at T-0 with the core.",
}));

export const COMPONENTS: ComponentDef[] = [
  {
    id: "PS1",
    label: "FIRST STAGE CORE MOTOR",
    designation: PS1.designation,
    category: "PROPULSION",
    dryMass: PS1.dryMass.value,
    propMass: PS1.propMass.value,
    y: Y_PS1,
    length: PS1.length,
    diameter: PS1.diameter,
    requires: [],
    note: "S139 solid motor. One of the largest solid boosters in service. Ignited at T-0.",
  },
  ...strapOnComponents,
  {
    id: "PS2",
    label: "SECOND STAGE",
    designation: PS2.designation,
    category: "PROPULSION",
    dryMass: PS2.dryMass.value,
    propMass: PS2.propMass.value,
    y: Y_PS2,
    length: PS2.length,
    diameter: PS2.diameter,
    requires: ["PS1"],
    note: "Liquid stage, single gimballed Vikas engine burning UH25 with N2O4.",
  },
  {
    id: "PS3",
    label: "THIRD STAGE",
    designation: PS3.designation,
    category: "PROPULSION",
    dryMass: PS3.dryMass.value,
    propMass: PS3.propMass.value,
    y: Y_PS3,
    length: PS3.length,
    diameter: PS3.diameter,
    requires: ["PS2"],
    note: "HTPB solid upper stage with flex-nozzle thrust vector control.",
  },
  {
    id: "PS4",
    label: "FOURTH STAGE",
    designation: PS4.designation,
    category: "PROPULSION",
    dryMass: PS4.dryMass.value,
    propMass: PS4.propMass.value,
    y: Y_PS4,
    length: PS4.length,
    diameter: PS4.diameter,
    requires: ["PS3"],
    note: "Restartable twin-engine liquid stage. Performs the injection burn.",
  },
  {
    id: "BAY",
    label: "EQUIPMENT BAY",
    designation: "PSLV EB",
    category: "AVIONICS",
    dryMass: 240,
    propMass: 0,
    y: Y_BAY,
    length: 1.2,
    diameter: PS4.diameter,
    requires: ["PS4"],
    note: "Carries the navigation, guidance and control computers and telemetry.",
  },
  {
    id: "GUIDANCE",
    label: "GUIDANCE PACKAGE",
    designation: "INS / RLG",
    category: "GUIDANCE",
    dryMass: 60,
    propMass: 0,
    y: Y_BAY + 0.4,
    length: 0.6,
    diameter: 1.2,
    requires: ["BAY"],
    note: "Redundant inertial navigation system. Must be installed inside the equipment bay.",
  },
  {
    id: "SPACECRAFT",
    label: "MANGALYAAN SPACECRAFT",
    designation: "MOM",
    category: "PAYLOAD",
    dryMass: SPACECRAFT.dryMass.value,
    propMass: SPACECRAFT.propellantMass.value,
    y: Y_SPACECRAFT,
    length: 1.5,
    diameter: 1.5,
    requires: ["BAY", "GUIDANCE"],
    note: "1,337.2 kg orbiter carrying a 15 kg indigenous science payload suite.",
  },
  {
    id: "SHIELD",
    label: "HEAT SHIELD",
    designation: "3.2 m PLF",
    category: "STRUCTURE",
    dryMass: HEAT_SHIELD.mass.value,
    propMass: 0,
    y: Y_SHIELD,
    length: HEAT_SHIELD.length,
    diameter: HEAT_SHIELD.diameter,
    requires: ["SPACECRAFT"],
    note: "Two-piece payload fairing. Jettisoned once aerodynamic heating is negligible.",
  },
];

export const componentById = (id: string) => COMPONENTS.find((c) => c.id === id);

/** Every component that must be present for a flight-ready vehicle. */
export const REQUIRED_COMPONENTS = COMPONENTS.map((c) => c.id);

/* ------------------------------------------------------------------- stack */

export interface AttachmentIssue {
  componentId: string;
  reason: string;
}

/**
 * The assembled vehicle. Starts empty — the commander attaches every
 * component. Nothing here auto-assembles.
 */
export class VehicleStack {
  private attached = new Set<string>();
  /** Propellant loading fraction per component, 0..1. */
  private loading = new Map<string, number>();

  get attachedIds(): string[] {
    return COMPONENTS.filter((c) => this.attached.has(c.id)).map((c) => c.id);
  }

  has(id: string) {
    return this.attached.has(id);
  }

  get complete() {
    return REQUIRED_COMPONENTS.every((id) => this.attached.has(id));
  }

  get progress() {
    return this.attached.size / REQUIRED_COMPONENTS.length;
  }

  /** Why a component cannot currently be attached, or null if it can. */
  blockedReason(id: string): string | null {
    const def = componentById(id);
    if (!def) return "Unknown component";
    if (this.attached.has(id)) return "Already attached";
    const missing = def.requires.filter((r) => !this.attached.has(r));
    if (missing.length > 0) {
      const labels = missing.map((m) => componentById(m)?.label ?? m);
      return `Requires ${labels.join(", ")}`;
    }
    return null;
  }

  canAttach(id: string) {
    return this.blockedReason(id) === null;
  }

  attach(id: string): boolean {
    if (!this.canAttach(id)) return false;
    this.attached.add(id);
    if (!this.loading.has(id)) this.loading.set(id, 1);
    return true;
  }

  /** Detaching a component also detaches anything that depends on it. */
  detach(id: string): string[] {
    if (!this.attached.has(id)) return [];
    const removed: string[] = [];
    const remove = (target: string) => {
      if (!this.attached.has(target)) return;
      this.attached.delete(target);
      removed.push(target);
      for (const c of COMPONENTS) {
        if (c.requires.includes(target)) remove(c.id);
      }
    };
    remove(id);
    return removed;
  }

  /** Propellant load fraction for a component, 0..1. */
  getLoading(id: string) {
    return this.loading.get(id) ?? 1;
  }

  setLoading(id: string, fraction: number) {
    this.loading.set(id, Math.max(0, Math.min(1, fraction)));
  }

  /** Total dry mass of everything attached, kg. */
  get dryMass() {
    return COMPONENTS.filter((c) => this.attached.has(c.id)).reduce((m, c) => m + c.dryMass, 0);
  }

  /** Total loaded propellant, kg. */
  get propellantMass() {
    return COMPONENTS.filter((c) => this.attached.has(c.id)).reduce(
      (m, c) => m + c.propMass * this.getLoading(c.id),
      0,
    );
  }

  get grossMass() {
    return this.dryMass + this.propellantMass;
  }

  /** Attached strap-on motors, in ignition-group order. */
  get strapOns(): StrapOnId[] {
    return STRAP_ON_IDS.filter((id) => this.attached.has(id));
  }

  get groundLitAttached() {
    return GROUND_LIT.filter((id) => this.attached.has(id));
  }

  get airLitAttached() {
    return AIR_LIT.filter((id) => this.attached.has(id));
  }

  /**
   * Structural symmetry check. An odd or asymmetric strap-on arrangement
   * produces a real thrust imbalance, so the structural review rejects it.
   */
  get strapOnSymmetric() {
    const on = this.strapOns;
    if (on.length === 0) return true;
    if (on.length % 2 !== 0) return false;
    // Each attached motor must have its diametric opposite attached too.
    return on.every((id) => {
      const i = STRAP_ON_IDS.indexOf(id);
      const opposite = STRAP_ON_IDS[(i + 3) % 6]!;
      return this.attached.has(opposite);
    });
  }

  reset() {
    this.attached.clear();
    this.loading.clear();
  }

  /** Attach everything — used only by the explicit "auto-stack" command. */
  attachAll() {
    // Repeated passes so dependency order does not matter.
    for (let pass = 0; pass < COMPONENTS.length; pass++) {
      for (const c of COMPONENTS) this.attach(c.id);
      if (this.complete) break;
    }
  }

  serialise() {
    return {
      attached: [...this.attached],
      loading: Object.fromEntries(this.loading),
    };
  }

  restore(data: { attached: string[]; loading: Record<string, number> }) {
    this.attached = new Set(data.attached.filter((id) => componentById(id)));
    this.loading = new Map(Object.entries(data.loading ?? {}));
  }
}
