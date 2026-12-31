import * as xb from 'xrblocks';
import { createInitialState, stepTelemetryState } from './core/engine';
import type { SystemState } from './core/types';
import { SovereignGridScene } from './scene/sovereignScene';
import { DashboardController } from './ui/dashboard';

let state: SystemState = createInitialState();
let sceneScript: SovereignGridScene | null = null;
let dashboard: DashboardController | null = null;
let tickInterval = 0;

function setState(next: SystemState) {
  state = next;
  (window as unknown as Record<string, unknown>).__PSYCHO_STATE__ = state;
}

function bootstrap() {
  const root = document.getElementById('root') ?? document.body;
  const options = new xb.Options();
  options.enableVR();
  options.xrButton.enabled = false; // Dashboard header provides clean "Enter XR" CTA with zero landing modal blocker
  options.xrButton.alwaysAutostartSimulator = false;
  options.simulator.instructions.overlayEnabled = false;
  options.simulator.instructions.showAutomatically = false;
  options.simulator.instructions.enabled = false;
  options.simulator.simulatorSettingsPanel.enabled = false;

  sceneScript = new SovereignGridScene(
    () => state,
    (entityId) => {
      setState({ ...state, selectedEntityId: entityId });
      sceneScript?.focusEntity(entityId);
      dashboard?.onStateUpdated(false);
    },
  );

  xb.add(sceneScript);
  xb.init(options).then(() => {
    dashboard = new DashboardController(root, {
      getState: () => state,
      setState: (next) => {
        setState(next);
      },
      focusEntity: (entityId) => sceneScript?.focusEntity(entityId),
      enterXR: async () => {
        try {
          const xrSupported =
            typeof navigator !== 'undefined' &&
            'xr' in navigator &&
            navigator.xr &&
            (await navigator.xr.isSessionSupported('immersive-ar').catch(() => false));
          if (xrSupported && xb.core.webXRSessionManager) {
            await xb.core.webXRSessionManager.startSession();
          } else if (typeof xb.core.startSimulator === 'function') {
            await xb.core.startSimulator();
            dashboard?.showToast('XR Simulator launched — use mouse/WASD to inspect spatially');
          } else {
            dashboard?.showToast('WebXR unavailable on this browser; use desktop 3D preview');
          }
        } catch {
          dashboard?.showToast('WebXR session not available on desktop; continuing in 3D preview');
        }
      },
    });

    (window as unknown as Record<string, unknown>).__PSYCHO_STATE__ = state;

    // Live telemetry tick every 2.0s (decoupled from 60fps 3D render loop)
    tickInterval = window.setInterval(() => {
      setState(stepTelemetryState(state, Date.now(), 2));
      dashboard?.onStateUpdated(true);
    }, 2000);
  });

  window.addEventListener('beforeunload', () => {
    window.clearInterval(tickInterval);
    dashboard?.dispose();
  });
}

document.addEventListener('DOMContentLoaded', bootstrap);
