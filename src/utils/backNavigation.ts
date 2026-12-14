import { useEffect, useRef } from 'react';

interface BackHandlerEntry {
  id: number;
  priority: number;
  onBack: () => void;
}

let nextHandlerId = 1;
let sentinelSeq = 1;
const activeHandlers: BackHandlerEntry[] = [];
const layerListeners = new Set<() => void>();

function notifyLayerListeners() {
  layerListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener error
    }
  });
}

export function subscribeBackLayerChanges(cb: () => void): () => void {
  layerListeners.add(cb);
  return () => {
    layerListeners.delete(cb);
  };
}

export function getActiveBackHandlerCount(): number {
  return activeHandlers.length;
}

export function dispatchTopBackHandler(): boolean {
  if (activeHandlers.length === 0) return false;
  // Pick highest priority; break ties by most recently mounted/activated handler
  let bestIdx = activeHandlers.length - 1;
  for (let i = activeHandlers.length - 2; i >= 0; i--) {
    if (activeHandlers[i].priority > activeHandlers[bestIdx].priority) {
      bestIdx = i;
    }
  }
  const target = activeHandlers[bestIdx];
  if (!target) return false;
  target.onBack();
  return true;
}

export function ensureBackHistoryGuard(force = false): void {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    const state = window.history.state as { slNav?: boolean; slGuardSeq?: number } | null;
    if (force || !state?.slNav) {
      sentinelSeq += 1;
      window.history.pushState(
        { ...(state || {}), slNav: true, slGuardSeq: sentinelSeq },
        ''
      );
    }
  } catch {
    // Ignore history API restrictions in sandboxed environments
  }
}

export function syncHistorySentinel(hasActiveAppLayer: boolean): void {
  if (hasActiveAppLayer) {
    ensureBackHistoryGuard(false);
  }
}

export type BackPressOutcome = 'handled' | 'confirm_exit' | 'exit';

export function createBackPressCoordinator(exitWindowMs = 2400) {
  let lastRootPressAt = 0;

  return {
    handlePress(params: {
      now?: number;
      tryStepBack: () => boolean;
    }): BackPressOutcome {
      const now = params.now ?? Date.now();
      if (params.tryStepBack()) {
        lastRootPressAt = 0;
        return 'handled';
      }
      if (lastRootPressAt > 0 && now - lastRootPressAt <= exitWindowMs) {
        lastRootPressAt = 0;
        return 'exit';
      }
      lastRootPressAt = now;
      return 'confirm_exit';
    },
    reset(): void {
      lastRootPressAt = 0;
    },
  };
}

export function useBackHandler(active: boolean, onBack: () => void, priority = 10): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const id = nextHandlerId++;
    const entry: BackHandlerEntry = {
      id,
      priority,
      onBack: () => onBackRef.current(),
    };
    activeHandlers.push(entry);
    ensureBackHistoryGuard(true);
    notifyLayerListeners();

    return () => {
      const idx = activeHandlers.findIndex((h) => h.id === id);
      if (idx !== -1) {
        activeHandlers.splice(idx, 1);
        notifyLayerListeners();
      }
    };
  }, [active, priority]);
}
