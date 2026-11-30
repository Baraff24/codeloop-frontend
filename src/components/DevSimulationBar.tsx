import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FastForward, SlidersHorizontal } from 'lucide-react';
import {
  LATENCY_MODES,
  USE_MOCK,
  fastForwardMockCooldown,
  getMockSimulationSnapshot,
  setMockLatencyMode,
} from '../services/api.ts';
import type { LatencyModeKey, SimulationSnapshot } from '../types/index.ts';

export interface DevSimulationBarProps {
  activeSessionId: string | null;
  refreshTrigger: number;
}

export default function DevSimulationBar({
  activeSessionId,
  refreshTrigger,
}: DevSimulationBarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [jsonTab, setJsonTab] = useState<'event' | 'decision'>('event');
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(() =>
    USE_MOCK ? getMockSimulationSnapshot(activeSessionId) : null
  );
  const [cooldownMessage, setCooldownMessage] = useState('');

  useEffect(() => {
    if (!USE_MOCK) return undefined;
    const update = () => {
      setSnapshot(getMockSimulationSnapshot(activeSessionId));
    };
    update();
    if (!isOpen) return undefined;
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [activeSessionId, refreshTrigger, isOpen]);

  // Strictly hidden when USE_MOCK === false
  if (!USE_MOCK || !snapshot) return null;

  const handleLatencyChange = (modeKey: LatencyModeKey) => {
    setMockLatencyMode(modeKey);
    setSnapshot(getMockSimulationSnapshot(activeSessionId));
  };

  const handleFastForwardCooldown = () => {
    fastForwardMockCooldown(activeSessionId);
    setSnapshot(getMockSimulationSnapshot(activeSessionId));
    setCooldownMessage('120s cooldown marked expired');
    setTimeout(() => setCooldownMessage(''), 2500);
  };

  const activeJsonPayload =
    jsonTab === 'event' ? snapshot.latestEvent : snapshot.latestDecision;

  return (
    <div className="fixed bottom-4 right-4 z-40 max-w-[calc(100vw-2rem)]">
      {isOpen ? (
        <div className="w-[380px] max-w-full rounded-xl border border-zinc-200 bg-white shadow-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 bg-zinc-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
              <span>Mock Demo Controls</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Collapse Mock Demo Controls"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <span>Hide</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 space-y-4">
            {/* Worker Latency Mode */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-zinc-700">Simulated Worker Latency</p>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-100">
                {Object.values(LATENCY_MODES).map((mode) => {
                  const active = snapshot.latencyMode === mode.key;
                  const shortLabel =
                    mode.key === 'normal'
                      ? 'Normal 1.2s'
                      : mode.key === 'slow'
                        ? 'Slow 4s'
                        : 'Outage >16s';
                  return (
                    <button
                      key={mode.key}
                      type="button"
                      onClick={() => handleLatencyChange(mode.key)}
                      className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                        active
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cooldown Fast-Forward */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-100">
              <div className="text-xs">
                <p className="font-medium text-zinc-700">Difficulty Cooldown</p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  {cooldownMessage
                    ? cooldownMessage
                    : snapshot.cooldownRemainingSeconds > 0
                      ? `${snapshot.cooldownRemainingSeconds}s remaining`
                      : 'Expired (R2 / R4 eligible)'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleFastForwardCooldown}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                <FastForward className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                Fast-forward 120s
              </button>
            </div>

            {/* Raw JSON Inspector */}
            <div className="space-y-2 pt-1 border-t border-zinc-100">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-700">Latest Payload</span>
                <div className="flex items-center gap-1 bg-zinc-100 p-0.5 rounded-md">
                  <button
                    type="button"
                    onClick={() => setJsonTab('event')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      jsonTab === 'event'
                        ? 'bg-white text-zinc-900'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    LearningEvent
                  </button>
                  <button
                    type="button"
                    onClick={() => setJsonTab('decision')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      jsonTab === 'decision'
                        ? 'bg-white text-zinc-900'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    AdaptationDecision
                  </button>
                </div>
              </div>
              <pre className="max-h-44 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                {activeJsonPayload
                  ? JSON.stringify(activeJsonPayload, null, 2)
                  : '// No event recorded yet'}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-expanded="false"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-white hover:border-slate-300 hover:text-slate-900 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
          <span>Mock Demo Controls</span>
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
