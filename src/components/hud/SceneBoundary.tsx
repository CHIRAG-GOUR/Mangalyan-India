import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Error fallback for the 3D scene (spec §12 of the finalisation brief).
 *
 * A WebGL failure or a shader compile error must never leave the user on a
 * blank white screen. The technical detail goes to the console; the user gets
 * a professional error state and a retry.
 */

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class SceneBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Simulation initialisation failed:", error, info.componentStack);
  }

  private retry = () => {
    this.setState({ error: null });
  };

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="absolute inset-0 z-30 grid place-items-center bg-background font-mono">
        <div className="w-[min(560px,86vw)] border border-status-bad/50 bg-hud-panel/80 p-6">
          <div className="mb-1 text-[10px] uppercase tracking-[0.4em] text-status-bad">
            Simulation initialisation failed
          </div>
          <h2 className="text-xl font-light tracking-[0.14em] text-hud-bright">
            The 3D environment could not start
          </h2>
          <p className="mt-3 text-[11px] leading-relaxed text-hud-dim">
            This usually means WebGL is unavailable or disabled in this browser, or the graphics driver
            refused a shader. Hardware acceleration must be enabled to run the simulation.
          </p>
          <pre className="mt-3 max-h-[120px] overflow-auto border border-hud-line/50 bg-black/40 p-2 text-[9px] leading-snug text-hud-dim">
            {error.message}
          </pre>
          <button
            onClick={this.retry}
            className="mt-4 w-full border border-status-go/60 bg-status-go/10 py-2.5 text-[11px] uppercase tracking-[0.4em] text-hud-bright hover:bg-status-go/20"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
}
