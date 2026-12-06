import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { PhysicsCanvas } from './game/PhysicsCanvas';
import { pickRandomSpawnTier, SPHERE_TIERS } from './game/constants';
import { soundEngine } from './game/audio';

interface ComboBanner {
  count: number;
  bonus: number;
  id: number;
}

const HIGH_SCORE_STORAGE_KEY = 'orbital_merge_high_score';

function loadHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(value: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export default function App() {
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState<number>(() => loadHighScore());
  const [currentTier, setCurrentTier] = useState<number>(() => pickRandomSpawnTier());
  const [nextTier, setNextTier] = useState<number>(() => pickRandomSpawnTier());
  const [isMuted, setIsMuted] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [hasDroppedOrb, setHasDroppedOrb] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [gameKey, setGameKey] = useState(0);
  const [combo, setCombo] = useState<ComboBanner | null>(null);
  const [copied, setCopied] = useState(false);

  const scoreRef = useRef(0);
  const highScoreRef = useRef(highScore);
  const comboTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const confirmRestartTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (comboTimerRef.current !== null) {
        window.clearTimeout(comboTimerRef.current);
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      if (confirmRestartTimerRef.current !== null) {
        window.clearTimeout(confirmRestartTimerRef.current);
      }
    };
  }, []);

  const handleScoreAdd = useCallback((points: number) => {
    const nextScore = scoreRef.current + points;
    scoreRef.current = nextScore;
    setScore(nextScore);

    if (nextScore > highScoreRef.current) {
      highScoreRef.current = nextScore;
      setHighScore(nextScore);
      saveHighScore(nextScore);
    }
  }, []);

  const handleCombo = useCallback((comboCount: number, bonusPoints: number) => {
    if (comboTimerRef.current !== null) {
      window.clearTimeout(comboTimerRef.current);
    }
    setCombo({ count: comboCount, bonus: bonusPoints, id: Date.now() });
    comboTimerRef.current = window.setTimeout(() => {
      setCombo(null);
      comboTimerRef.current = null;
    }, 1200);
  }, []);

  const cancelRestartConfirm = useCallback(() => {
    if (confirmRestartTimerRef.current !== null) {
      window.clearTimeout(confirmRestartTimerRef.current);
      confirmRestartTimerRef.current = null;
    }
    setConfirmRestart(false);
  }, []);

  const handleSphereDropped = useCallback(() => {
    setHasDroppedOrb(true);
    cancelRestartConfirm();
    setCurrentTier(nextTier);
    setNextTier(pickRandomSpawnTier());
  }, [nextTier, cancelRestartConfirm]);

  const handleGameOver = useCallback(() => {
    setIsGameOver(true);
    setCombo(null);
    cancelRestartConfirm();
  }, [cancelRestartConfirm]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleShareScore = useCallback(async () => {
    const shareText = `I scored ${score} in Fruit Merge! 🍉`;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = shareText;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    setCopied(true);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 2000);
  }, [score]);

  const performRestart = useCallback(() => {
    if (comboTimerRef.current !== null) {
      window.clearTimeout(comboTimerRef.current);
      comboTimerRef.current = null;
    }
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    cancelRestartConfirm();
    setCombo(null);
    setCopied(false);
    setHasDroppedOrb(false);
    scoreRef.current = 0;
    setScore(0);
    setCurrentTier(pickRandomSpawnTier());
    setNextTier(pickRandomSpawnTier());
    setIsGameOver(false);
    setGameKey((prev) => prev + 1);
  }, [cancelRestartConfirm]);

  const handleRestartClick = useCallback(() => {
    // Immediate restart if game is already over or board is completely empty
    if (isGameOver || (!hasDroppedOrb && score === 0)) {
      performRestart();
      return;
    }

    // Second tap within 3 seconds confirms restart
    if (confirmRestart) {
      performRestart();
      return;
    }

    // First tap enters 3-second inline confirmation state
    setConfirmRestart(true);
    if (confirmRestartTimerRef.current !== null) {
      window.clearTimeout(confirmRestartTimerRef.current);
    }
    confirmRestartTimerRef.current = window.setTimeout(() => {
      setConfirmRestart(false);
      confirmRestartTimerRef.current = null;
    }, 3000);
  }, [isGameOver, hasDroppedOrb, score, confirmRestart, performRestart]);

  const nextSpec = SPHERE_TIERS[nextTier];

  return (
    <main className="relative min-h-dvh w-full bg-[radial-gradient(circle_at_50%_18%,#FAF8F4_0%,#F4F0E7_65%,#ECE6DA_100%)] flex flex-col items-center justify-center px-3 py-3 sm:py-6">
      <div className="flex flex-col items-center w-[min(calc(100vw-1.5rem),calc((100dvh-9.5rem)*380/540),420px)]">
        {/* Minimal Header Above Box */}
        <header className="w-full flex items-center justify-between gap-2 pb-3 px-1">
          {/* Score & Best Readout */}
          <div className="flex items-baseline gap-1.5 sm:gap-2 min-w-0">
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-sm font-medium text-[#6B675E]">
                Score:
              </span>
              <span className="font-mono-tabular text-lg font-semibold tracking-tight text-[#1F1E1B]">
                {score}
              </span>
            </div>
            <span aria-hidden="true" className="text-xs text-[#1F1E1B]/20">
              ·
            </span>
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-xs font-medium text-[#858076]">
                Best:
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-[#56524A]">
                {highScore}
              </span>
            </div>
          </div>

          {/* Top-Right Corner: Unobtrusive Next Preview & Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className="flex items-center gap-1 sm:gap-1.5 pr-0.5"
              aria-label={`Next orb: ${nextSpec.name}`}
            >
              <span className="text-xs font-medium text-[#6B675E] whitespace-nowrap">
                Next
              </span>
              <div className="w-8 h-8 flex items-center justify-center">
                <div
                  className="relative rounded-full flex items-center justify-center border transition-transform duration-150 ease-out shadow-xs"
                  style={{
                    width: `${Math.min(30, Math.max(20, nextSpec.radius * 0.88))}px`,
                    height: `${Math.min(30, Math.max(20, nextSpec.radius * 0.88))}px`,
                    background: `radial-gradient(circle at 30% 28%, ${nextSpec.fillLight}, ${nextSpec.fill})`,
                    borderColor: nextSpec.stroke,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-[14%] left-[18%] w-[36%] h-[18%] rounded-full bg-white/60 -rotate-30"
                  />
                  <span className="text-[14px] leading-none select-none">
                    {nextSpec.emoji}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute sound' : 'Mute sound'}
                title={isMuted ? 'Unmute sound' : 'Mute sound'}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-[#56524A] hover:text-[#1F1E1B] hover:bg-[#1F1E1B]/[0.05] active:scale-95 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F1E1B]/30 cursor-pointer shrink-0"
              >
                {isMuted ? (
                  <VolumeX className="w-[18px] h-[18px]" strokeWidth={1.85} />
                ) : (
                  <Volume2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
                )}
              </button>

              <button
                type="button"
                onClick={handleRestartClick}
                aria-label={confirmRestart ? 'Confirm restart game' : 'Restart game'}
                title={confirmRestart ? 'Tap again to restart' : 'Restart game'}
                className={`h-9 sm:h-10 flex items-center justify-center gap-1.5 transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
                  confirmRestart
                    ? 'px-2.5 rounded-full bg-[#DF6252]/12 border border-[#DF6252]/30 text-[#B84335] hover:bg-[#DF6252]/18 focus-visible:ring-[#DF6252]/40'
                    : 'w-9 sm:w-10 rounded-xl border border-transparent text-[#56524A] hover:text-[#1F1E1B] hover:bg-[#1F1E1B]/[0.05] focus-visible:ring-[#1F1E1B]/30'
                }`}
              >
                <RotateCcw
                  className={confirmRestart ? 'w-3.5 h-3.5 shrink-0' : 'w-[18px] h-[18px] shrink-0'}
                  strokeWidth={confirmRestart ? 2 : 1.85}
                />
                {confirmRestart && (
                  <span className="text-xs font-semibold leading-none tracking-tight">
                    Sure?
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Centered Vertical Glass-Like Container */}
        <section
          aria-label="Game container"
          className="game-touch-surface relative w-full aspect-[380/540] touch-none select-none overscroll-none rounded-2xl bg-white/50 backdrop-blur-xl border border-[#1F1E1B]/[0.11] shadow-[0_22px_54px_rgba(31,30,27,0.07),inset_0_1px_0_rgba(255,255,255,0.88)] overflow-hidden"
        >
          {/* Subtle inner glass sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(155deg,rgba(255,255,255,0.42)_0%,rgba(255,255,255,0.04)_48%,rgba(255,255,255,0.16)_100%)]"
          />

          <PhysicsCanvas
            gameKey={gameKey}
            currentTier={currentTier}
            isGameOver={isGameOver}
            onScoreAdd={handleScoreAdd}
            onCombo={handleCombo}
            onSphereDropped={handleSphereDropped}
            onCanvasInteract={cancelRestartConfirm}
            onGameOver={handleGameOver}
          />

          {/* Floating Combo Badge */}
          {combo && !isGameOver && (
            <div
              key={combo.id}
              aria-live="polite"
              className="pointer-events-none absolute top-3 right-3.5 z-10 flex items-center gap-1.5 rounded-full bg-white/85 backdrop-blur-md border border-[#1F1E1B]/10 px-3 py-1 shadow-sm animate-[comboPop_220ms_cubic-bezier(0.16,1,0.3,1)]"
            >
              <span className="text-xs font-semibold tracking-tight text-[#1F1E1B]">
                Combo x{combo.count}!
              </span>
              <span className="font-mono-tabular text-[11px] font-medium text-[#5A7D65]">
                +{combo.bonus}
              </span>
            </div>
          )}

          {/* Clean Centered Game Over Modal */}
          {isGameOver && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Game over"
              className="absolute inset-0 z-10 flex items-center justify-center bg-[#FAF8F4]/72 backdrop-blur-md px-6 animate-[fadeIn_180ms_ease-out]"
            >
              <div className="w-full max-w-[248px] rounded-2xl bg-white/92 border border-[#1F1E1B]/10 shadow-[0_18px_40px_rgba(31,30,27,0.1)] px-6 py-7 text-center">
                <p className="text-sm font-medium text-[#6B675E]">
                  Final Score
                </p>
                <p className="mt-1.5 font-mono-tabular text-3xl font-semibold tracking-tight text-[#1F1E1B]">
                  {score}
                </p>
                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={performRestart}
                    className="w-full px-6 py-2.5 rounded-xl bg-[#1F1E1B] text-[#FAF8F4] text-sm font-medium hover:bg-[#34322D] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F1E1B]/40 cursor-pointer whitespace-nowrap"
                  >
                    Play Again
                  </button>
                  <button
                    type="button"
                    onClick={handleShareScore}
                    className="w-full px-6 py-2.5 rounded-xl bg-transparent border border-[#1F1E1B]/15 text-[#1F1E1B] text-sm font-medium hover:bg-[#1F1E1B]/[0.04] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F1E1B]/30 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? 'Copied!' : 'Share Score'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Horizontal Evolution Guide Strip */}
        <footer
          aria-label="Merge evolution guide from Cherry to Watermelon"
          className="w-full pt-3 px-1 flex items-center justify-between flex-nowrap select-none"
        >
          {SPHERE_TIERS.map((tier, idx) => (
            <div key={tier.tier} className="contents">
              <span
                title={`${tier.name} (+${tier.points})`}
                className="text-[14px] sm:text-[16px] leading-none transition-transform duration-150 hover:scale-115"
              >
                {tier.emoji}
              </span>
              {idx < SPHERE_TIERS.length - 1 && (
                <span
                  aria-hidden="true"
                  className="text-[10px] text-[#1F1E1B]/25 leading-none"
                >
                  →
                </span>
              )}
            </div>
          ))}
        </footer>
      </div>
    </main>
  );
}
