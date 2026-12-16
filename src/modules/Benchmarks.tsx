import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  MousePointer2,
  Wifi,
  Gauge,
  ArrowUpRight,
  Radar,
  Lock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type {
  BenchmarkRun,
  BottleneckFinding,
  GameBoostState,
  ModuleId,
  PingProbeResult,
  SaasTier,
} from '../types/vortex';
import { TelemetrySparkline } from '../components/TelemetrySparkline';

interface BenchmarksProps {
  boostState: GameBoostState;
  tier: SaasTier;
  history: BenchmarkRun[];
  onSaveBenchmark: (run: Omit<BenchmarkRun, 'id'>) => Promise<void>;
  onNavigateModule: (id: ModuleId) => void;
  onOpenProModal: () => void;
}

const GAME_SERVERS = [
  { label: 'Cloudflare Anycast (Global)', host: '1.1.1.1' },
  { label: 'AWS SA-East (São Paulo)', host: 'dynamodb.sa-east-1.amazonaws.com' },
  { label: 'AWS US-East (Virgínia)', host: 'dynamodb.us-east-1.amazonaws.com' },
  { label: 'AWS EU-Central (Frankfurt)', host: 'dynamodb.eu-central-1.amazonaws.com' },
];

export const Benchmarks: React.FC<BenchmarksProps> = ({
  boostState,
  tier,
  history,
  onSaveBenchmark,
  onNavigateModule,
  onOpenProModal,
}) => {
  const [scanningBottlenecks, setScanningBottlenecks] = useState(false);
  const [bottlenecks, setBottlenecks] = useState<BottleneckFinding[]>([]);

  const runBottleneckScan = async () => {
    setScanningBottlenecks(true);
    try {
      const results = await window.vortexAPI.scanSystemBottlenecks();
      setBottlenecks(results);
    } finally {
      setScanningBottlenecks(false);
    }
  };

  useEffect(() => {
    void runBottleneckScan();
  }, []);

  // Stress Test de Frame-Pacing
  const [stressRunning, setStressRunning] = useState(false);
  const [stressDuration, setStressDuration] = useState<10 | 30>(30);
  const [stressProgress, setStressProgress] = useState(0);
  const [liveFps, setLiveFps] = useState(0);
  const [liveFrameMs, setLiveFrameMs] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stressAbortRef = useRef(false);

  // Polling Rate & Reação
  const [pollingHz, setPollingHz] = useState(0);
  const [peakHz, setPeakHz] = useState(0);
  const [avgHz, setAvgHz] = useState(0);
  const [inputJitterMs, setInputJitterMs] = useState(0);
  const hzSamplesRef = useRef<number[]>([]);
  const lastEventTimeRef = useRef<number | null>(null);

  const [reactionPhase, setReactionPhase] = useState<'IDLE' | 'WAIT' | 'GO' | 'RESULT'>('IDLE');
  const [reactionMs, setReactionMs] = useState<number | null>(null);
  const [reactionHistory, setReactionHistory] = useState<number[]>([]);
  const reactionGoAtRef = useRef<number>(0);
  const reactionTimerRef = useRef<number | null>(null);

  // Ping & Jitter
  const [selectedServer, setSelectedServer] = useState(GAME_SERVERS[0]);
  const [pingRunning, setPingRunning] = useState(false);
  const [pingHistory, setPingHistory] = useState<PingProbeResult[]>([]);

  useEffect(() => {
    return () => {
      stressAbortRef.current = true;
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    };
  }, []);

  const startStressTest = async () => {
    if (stressRunning) {
      stressAbortRef.current = true;
      return;
    }

    stressAbortRef.current = false;
    setStressRunning(true);
    setStressProgress(0);

    const frameTimes: number[] = [];
    let opsCount = 0;
    const startAt = performance.now();
    const durationMs = stressDuration * 1000;
    let lastFrameAt = startAt;
    let angle = 0;

    const runLoop = (now: number) => {
      if (stressAbortRef.current) {
        setStressRunning(false);
        return;
      }

      const dt = now - lastFrameAt;
      lastFrameAt = now;
      if (dt > 0 && dt < 500) {
        frameTimes.push(dt);
        setLiveFrameMs(Number(dt.toFixed(2)));
        setLiveFps(Math.round(1000 / dt));
      }

      let acc = 0;
      for (let i = 0; i < 65000; i++) {
        acc += Math.sin(i * 0.001 + angle) * Math.cos(i * 0.002);
      }
      opsCount += 65000 + (acc > 0 ? 0 : 0);
      angle += 0.04;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#0A0B0E';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = '#181B20';
          ctx.lineWidth = 1;
          for (let x = 0; x < w; x += 24) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }

          for (let p = 0; p < 120; p++) {
            const rad = 18 + (p % 15) * 4.2;
            const px = w / 2 + Math.cos(angle * 1.7 + p * 0.35) * rad * 2.1;
            const py = h / 2 + Math.sin(angle * 1.3 + p * 0.41) * rad;
            ctx.fillStyle = p % 3 === 0 ? '#10B981' : '#3B82F6';
            ctx.fillRect(px, py, 2.5, 2.5);
          }
        }
      }

      const elapsed = now - startAt;
      setStressProgress(Math.min(100, Math.round((elapsed / durationMs) * 100)));

      if (elapsed < durationMs) {
        requestAnimationFrame(runLoop);
      } else {
        setStressRunning(false);
        const sorted = [...frameTimes].sort((a, b) => a - b);
        const avgFt = sorted.reduce((s, v) => s + v, 0) / Math.max(1, sorted.length);
        const p99Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
        const p99Ft = sorted[p99Index] ?? avgFt;
        const avgFps = Math.round(1000 / Math.max(0.1, avgFt));
        const low1Fps = Math.round(1000 / Math.max(0.1, p99Ft));

        void onSaveBenchmark({
          timestamp: Date.now(),
          label: boostState.engaged ? 'Pós-Boost' : 'Baseline',
          durationSec: stressDuration,
          avgFps,
          low1PercentFps: low1Fps,
          frameTimeAvgMs: Number(avgFt.toFixed(2)),
          frameTimeP99Ms: Number(p99Ft.toFixed(2)),
          cpuOpsPerSec: Math.round(opsCount / stressDuration),
          boostEngaged: boostState.engaged,
        });
      }
    };

    requestAnimationFrame(runLoop);
  };

  const handleArenaPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const nativeEvt = e.nativeEvent;
    const events =
      typeof nativeEvt.getCoalescedEvents === 'function'
        ? nativeEvt.getCoalescedEvents()
        : [nativeEvt];

    for (const ev of events) {
      const ts = ev.timeStamp;
      if (lastEventTimeRef.current !== null) {
        const dt = ts - lastEventTimeRef.current;
        if (dt > 0.08 && dt < 200) {
          const hz = Math.min(8000, Math.round(1000 / dt));
          setPollingHz(hz);
          hzSamplesRef.current.push(hz);
          if (hzSamplesRef.current.length > 120) hzSamplesRef.current.shift();

          const samples = hzSamplesRef.current;
          const avg = Math.round(samples.reduce((s, v) => s + v, 0) / samples.length);
          const peak = Math.max(...samples);
          const meanDt = 1000 / Math.max(1, avg);
          setAvgHz(avg);
          setPeakHz(peak);
          setInputJitterMs(Number(Math.abs(dt - meanDt).toFixed(2)));
        }
      }
      lastEventTimeRef.current = ts;
    }
  };

  const startReactionTest = () => {
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    setReactionPhase('WAIT');
    setReactionMs(null);
    const delay = 1400 + Math.random() * 2400;
    reactionTimerRef.current = window.setTimeout(() => {
      reactionGoAtRef.current = performance.now();
      setReactionPhase('GO');
    }, delay);
  };

  const handleReactionClick = () => {
    if (reactionPhase === 'IDLE' || reactionPhase === 'RESULT') {
      startReactionTest();
      return;
    }
    if (reactionPhase === 'WAIT') {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      setReactionPhase('IDLE');
      setReactionMs(null);
      return;
    }
    if (reactionPhase === 'GO') {
      const delta = Math.round(performance.now() - reactionGoAtRef.current);
      setReactionMs(delta);
      setReactionHistory((prev) => [delta, ...prev].slice(0, 5));
      setReactionPhase('RESULT');
    }
  };

  useEffect(() => {
    if (!pingRunning) return;
    let active = true;
    const poll = async () => {
      const res = await window.vortexAPI.probeHostPing(
        selectedServer.host,
        selectedServer.label
      );
      if (active) {
        setPingHistory((prev) => [...prev, res].slice(-40));
      }
    };
    void poll();
    const id = window.setInterval(poll, 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [pingRunning, selectedServer]);

  const validPings = pingHistory
    .filter((p) => !p.lost && p.rttMs !== null)
    .map((p) => p.rttMs as number);
  const minPing = validPings.length ? Math.min(...validPings) : 0;
  const maxPing = validPings.length ? Math.max(...validPings) : 0;
  const avgPing = validPings.length
    ? Math.round(validPings.reduce((s, v) => s + v, 0) / validPings.length)
    : 0;
  const jitterMs =
    validPings.length > 1
      ? Number(
          (
            validPings
              .slice(1)
              .reduce((acc, v, idx) => acc + Math.abs(v - validPings[idx]), 0) /
            (validPings.length - 1)
          ).toFixed(1)
        )
      : 0;
  const lossPct = pingHistory.length
    ? Number(((pingHistory.filter((p) => p.lost).length / pingHistory.length) * 100).toFixed(1))
    : 0;

  const latestBaseline = history.find((h) => h.label === 'Baseline');
  const latestPostBoost = history.find((h) => h.label === 'Pós-Boost');

  const avgReaction = reactionHistory.length
    ? Math.round(reactionHistory.reduce((s, v) => s + v, 0) / reactionHistory.length)
    : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-base font-semibold text-[#F3F4F6] tracking-[-0.015em]">
          Raio-X do Sistema & Testes
        </h1>
        <p className="text-xs text-[#8B92A0]">
          Diagnóstico ordenado por impacto (Kernel, Hz do monitor, MHz da RAM), Polling Rate e Antes vs. Depois
        </p>
      </div>

      {/* 1. Raio-X Completo de Gargalos (ordenado por impacto) */}
      <section className="bg-[#111317] border border-[#22262F] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#22262F] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-[#3B82F6]" strokeWidth={1.5} />
            <span className="text-[13px] font-semibold text-[#F3F4F6]">
              Raio-X de Gargalos (Ordenado por Impacto)
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
              Gratuito
            </span>
          </div>

          <button
            onClick={runBottleneckScan}
            disabled={scanningBottlenecks}
            className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#10B981] disabled:opacity-50"
          >
            <Radar
              className={`w-3.5 h-3.5 text-[#3B82F6] ${scanningBottlenecks ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>{scanningBottlenecks ? 'Escaneando...' : 'Executar Raio-X'}</span>
          </button>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-[#0A0B0E] text-[#565D6D] text-[10px] uppercase border-b border-[#22262F]">
            <tr>
              <th className="px-4 py-2 font-medium">Impacto</th>
              <th className="px-4 py-2 font-medium">Parâmetro</th>
              <th className="px-4 py-2 font-medium">Leitura Atual</th>
              <th className="px-4 py-2 font-medium hidden md:table-cell">Alvo Recomendado</th>
              <th className="px-4 py-2 font-medium text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#22262F]">
            {bottlenecks.map((item) => {
              const isBottleneck = item.status === 'BOTTLENECK';
              const impactStyle =
                item.impactLevel === 'ALTO'
                  ? 'text-[#F59E0B] border-[#F59E0B]/30 bg-[#F59E0B]/10'
                  : item.impactLevel === 'MÉDIO'
                    ? 'text-[#3B82F6] border-[#3B82F6]/30 bg-[#3B82F6]/10'
                    : 'text-[#8B92A0] border-[#22262F] bg-[#181B20]';

              return (
                <tr key={item.id} className="hover:bg-[#181B20]/40">
                  <td className="px-4 py-2.5">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-telemetry border ${impactStyle}`}>
                      {item.impactLevel}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      {isBottleneck ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" strokeWidth={1.5} />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                      )}
                      <span className="font-medium text-[#F3F4F6]">{item.title}</span>
                      {item.proOnly && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/30">
                          <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#565D6D] pl-5">{item.impactSummary}</div>
                  </td>
                  <td
                    className={`px-4 py-2.5 font-telemetry ${
                      isBottleneck ? 'text-[#F59E0B]' : 'text-[#10B981]'
                    }`}
                  >
                    {item.currentReading}
                  </td>
                  <td className="px-4 py-2.5 font-telemetry text-[#8B92A0] hidden md:table-cell">
                    {item.recommendedTarget}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {isBottleneck ? (
                      <button
                        onClick={() => {
                          if (item.proOnly && tier !== 'PRO') {
                            onOpenProModal();
                          } else {
                            onNavigateModule(item.targetModule);
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-[#181B20] border border-[#22262F] text-[11px] text-[#F3F4F6] hover:border-[#10B981]"
                      >
                        {item.proOnly && tier !== 'PRO' ? 'Liberar PRO' : 'Abrir'}
                      </button>
                    ) : (
                      <span className="text-[11px] font-telemetry text-[#10B981]">Otimizado</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* 2. Arena Minimalista: Polling Rate (Hz) + Tempo de Reação (ms) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MousePointer2 className="w-4 h-4 text-[#3B82F6]" strokeWidth={1.5} />
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Teste de Polling Rate do Mouse (Hz) & Reação (ms)
              </h2>
            </div>
          </div>

          <div
            onPointerMove={handleArenaPointerMove}
            className="h-36 rounded bg-[#0A0B0E] arena-grid border border-[#22262F] hover:border-[#3B82F6]/60 flex flex-col items-center justify-center cursor-crosshair select-none transition-colors"
          >
            <div className="text-2xl font-medium font-telemetry text-[#10B981]">
              {pollingHz > 0 ? `${pollingHz} Hz` : 'MOVA O MOUSE AQUI'}
            </div>
            <div className="flex items-center gap-4 mt-2 text-[11px] font-telemetry text-[#8B92A0]">
              <span>Média: {avgHz} Hz</span>
              <span>Pico: {peakHz} Hz</span>
              <span>Estabilidade (Jitter): {inputJitterMs} ms</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8B92A0]">Teste de Tempo de Reação Visual</span>
              <span className="font-telemetry text-[#F3F4F6]">
                Média (5 tentativas): {avgReaction != null ? `${avgReaction} ms` : '--'}
              </span>
            </div>
            <button
              onClick={handleReactionClick}
              className={`w-full h-16 rounded border font-telemetry text-xs font-medium transition-colors ${
                reactionPhase === 'GO'
                  ? 'bg-[#10B981] text-[#0A0B0E] border-[#10B981]'
                  : reactionPhase === 'WAIT'
                    ? 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/35'
                    : 'bg-[#0A0B0E] text-[#F3F4F6] border-[#22262F] hover:border-[#565D6D]'
              }`}
            >
              {reactionPhase === 'IDLE' && 'CLIQUE PARA INICIAR TESTE DE REAÇÃO'}
              {reactionPhase === 'WAIT' && 'AGUARDE O SINAL VERDE...'}
              {reactionPhase === 'GO' && 'CLIQUE AGORA'}
              {reactionPhase === 'RESULT' && `${reactionMs} ms — CLIQUE PARA REPETIR`}
            </button>
          </div>
        </section>

        {/* Monitor de Ping & Jitter */}
        <section className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Monitor de Ping, Jitter e Perda de Pacotes
              </h2>
            </div>

            <button
              onClick={() => setPingRunning((r) => !r)}
              className={`px-3 py-1 rounded text-xs font-medium border ${
                pingRunning
                  ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/35'
                  : 'bg-[#F3F4F6] text-[#0A0B0E] border-[#F3F4F6]'
              }`}
            >
              {pingRunning ? 'Parar' : 'Iniciar Ping'}
            </button>
          </div>

          <select
            value={selectedServer.host}
            onChange={(e) => {
              const found = GAME_SERVERS.find((s) => s.host === e.target.value);
              if (found) {
                setSelectedServer(found);
                setPingHistory([]);
              }
            }}
            className="w-full px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6]"
          >
            {GAME_SERVERS.map((s) => (
              <option key={s.host} value={s.host}>
                {s.label} ({s.host})
              </option>
            ))}
          </select>

          <div className="bg-[#0A0B0E] border border-[#22262F] rounded p-3 space-y-2.5">
            <TelemetrySparkline
              values={pingHistory.map((p) => p.rttMs ?? 0)}
              max={Math.max(50, maxPing + 10)}
              color="#10B981"
              height={72}
            />
            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#22262F] font-telemetry text-xs text-center">
              <div>
                <div className="text-[10px] text-[#565D6D]">MÍN / MÉD</div>
                <div className="text-[#F3F4F6]">
                  {minPing} / {avgPing} ms
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#565D6D]">MÁX</div>
                <div className="text-[#F59E0B]">{maxPing} ms</div>
              </div>
              <div>
                <div className="text-[10px] text-[#565D6D]">JITTER</div>
                <div className="text-[#3B82F6]">{jitterMs} ms</div>
              </div>
              <div>
                <div className="text-[10px] text-[#565D6D]">PERDA</div>
                <div className={lossPct > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                  {lossPct}%
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 3. Relatório Técnico Antes vs. Depois (Frame-Pacing Stress Test) */}
      <section className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
            <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
              Relatório Antes vs. Depois (Estabilidade de Frametime)
            </h2>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#181B20] border border-[#22262F] text-[#8B92A0]">
              Perfil: {boostState.engaged ? 'Pós-Boost' : 'Baseline'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={stressDuration}
              disabled={stressRunning}
              onChange={(e) => setStressDuration(Number(e.target.value) as 10 | 30)}
              className="px-2.5 py-1 rounded bg-[#181B20] border border-[#22262F] text-xs font-telemetry text-[#F3F4F6]"
            >
              <option value={30}>30s Padrão</option>
              <option value={10}>10s Rápido</option>
            </select>
            <button
              onClick={startStressTest}
              className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold border ${
                stressRunning
                  ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/35'
                  : 'bg-[#F3F4F6] text-[#0A0B0E] border-[#F3F4F6]'
              }`}
            >
              {stressRunning ? (
                <Square className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>{stressRunning ? `Abortar (${stressProgress}%)` : 'Iniciar Teste de Estabilidade'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[#0A0B0E] border border-[#22262F] rounded overflow-hidden relative">
            <canvas ref={canvasRef} width={640} height={160} className="w-full h-[160px] block" />
            <div className="absolute top-2.5 left-2.5 flex items-center gap-2 font-telemetry text-[11px]">
              <span className="px-2 py-0.5 rounded bg-[#111317] border border-[#22262F] text-[#10B981]">
                {liveFps} FPS
              </span>
              <span className="px-2 py-0.5 rounded bg-[#111317] border border-[#22262F] text-[#3B82F6]">
                {liveFrameMs} ms
              </span>
            </div>
            {stressRunning && (
              <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#181B20]">
                <div className="h-full bg-[#10B981]" style={{ width: `${stressProgress}%` }} />
              </div>
            )}
          </div>

          <div className="bg-[#0A0B0E] border border-[#22262F] rounded p-3.5 flex flex-col justify-between space-y-3">
            <div className="text-[11px] font-medium text-[#8B92A0]">Comparativo Direto</div>
            <div className="grid grid-cols-2 gap-2 text-xs font-telemetry">
              <div className="p-2.5 rounded bg-[#111317] border border-[#22262F]">
                <div className="text-[10px] text-[#565D6D]">PADRÃO (ANTES)</div>
                <div className="text-base font-medium text-[#F3F4F6] mt-0.5">
                  {latestBaseline ? `${latestBaseline.avgFps} FPS` : '--'}
                </div>
                <div className="text-[10px] text-[#8B92A0]">
                  1% Low: {latestBaseline ? `${latestBaseline.low1PercentFps}` : '--'}
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#111317] border border-[#10B981]/35">
                <div className="text-[10px] text-[#10B981]">PÓS-BOOST</div>
                <div className="text-base font-medium text-[#10B981] mt-0.5">
                  {latestPostBoost ? `${latestPostBoost.avgFps} FPS` : '--'}
                </div>
                <div className="text-[10px] text-[#8B92A0]">
                  1% Low: {latestPostBoost ? `${latestPostBoost.low1PercentFps}` : '--'}
                </div>
              </div>
            </div>
            {latestBaseline && latestPostBoost ? (
              <div className="flex items-center gap-1.5 text-xs font-telemetry text-[#10B981]">
                <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>
                  Ganho 1% Low:{' '}
                  {latestPostBoost.low1PercentFps - latestBaseline.low1PercentFps >= 0 ? '+' : ''}
                  {latestPostBoost.low1PercentFps - latestBaseline.low1PercentFps} FPS
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-[#565D6D]">
                Execute uma medição Baseline e outra Pós-Boost para gerar o comparativo.
              </div>
            )}
          </div>
        </div>

        {history.length > 0 && (
          <div className="overflow-x-auto border border-[#22262F] rounded">
            <table className="w-full text-left text-xs font-telemetry">
              <thead className="bg-[#0A0B0E] text-[#565D6D] text-[10px] uppercase border-b border-[#22262F]">
                <tr>
                  <th className="px-3 py-2 font-medium">Execução</th>
                  <th className="px-3 py-2 font-medium">FPS Médio</th>
                  <th className="px-3 py-2 font-medium">1% Low</th>
                  <th className="px-3 py-2 font-medium">Frametime Médio</th>
                  <th className="px-3 py-2 font-medium">Frametime P99</th>
                  <th className="px-3 py-2 font-medium text-right">Horário</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262F] bg-[#111317]">
                {history.slice(0, 6).map((run) => (
                  <tr key={run.id}>
                    <td className="px-3 py-2">
                      <span
                        className={
                          run.label === 'Pós-Boost' ? 'text-[#10B981]' : 'text-[#F3F4F6]'
                        }
                      >
                        {run.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[#F3F4F6]">{run.avgFps}</td>
                    <td className="px-3 py-2 text-[#3B82F6]">{run.low1PercentFps}</td>
                    <td className="px-3 py-2 text-[#8B92A0]">{run.frameTimeAvgMs} ms</td>
                    <td className="px-3 py-2 text-[#8B92A0]">{run.frameTimeP99Ms} ms</td>
                    <td className="px-3 py-2 text-[#565D6D] text-right">
                      {new Date(run.timestamp).toLocaleTimeString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
