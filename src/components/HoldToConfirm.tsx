import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, Loader2 } from 'lucide-react';

interface HoldToConfirmProps {
  label: string;
  sublabel?: string;
  disabled?: boolean;
  loading?: boolean;
  accent?: 'rose' | 'slate';
  onConfirm: () => void;
}

export const HoldToConfirm: React.FC<HoldToConfirmProps> = ({
  label,
  sublabel = 'Press & hold to confirm',
  disabled = false,
  loading = false,
  accent = 'rose',
  onConfirm,
}) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const HOLD_DURATION_MS = 950;

  const stopHold = () => {
    setHolding(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!completed) {
      setProgress(0);
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setCompleted(false);
      setProgress(0);
    }
  }, [loading]);

  const startHold = () => {
    if (disabled || loading || completed) return;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
      setProgress(pct);
      if (pct >= 1) {
        setHolding(false);
        setCompleted(true);
        rafRef.current = null;
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const baseBg =
    accent === 'rose'
      ? 'liquid-glass-rose hover:brightness-105'
      : 'liquid-glass-dark hover:brightness-110';
  const fillBg = accent === 'rose' ? 'bg-rose-900/45' : 'bg-emerald-500/35';

  return (
    <div className="select-none">
      <motion.button
        type="button"
        disabled={disabled || loading}
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled && !loading) {
            e.preventDefault();
            onConfirm();
          }
        }}
        whileTap={!disabled && !loading ? { scale: 0.985 } : undefined}
        className={`relative w-full h-14 rounded-2xl overflow-hidden text-white font-display font-semibold text-sm flex items-center justify-between px-5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 ${
          disabled
            ? 'bg-slate-400/40 backdrop-blur-md border border-white/50 text-slate-600 cursor-not-allowed'
            : `${baseBg} cursor-pointer`
        }`}
      >
        {/* Specular liquid top sheen */}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none"
        />

        {/* Animated fill bar during hold */}
        <div
          className={`absolute inset-y-0 left-0 ${fillBg} backdrop-blur-sm transition-none pointer-events-none`}
          style={{ width: `${Math.round(progress * 100)}%` }}
        />

        <span className="relative z-10 flex flex-col items-start text-left">
          <span className="leading-tight whitespace-nowrap">
            {loading ? 'Processing AB Transfer...' : label}
          </span>
          <span className="text-[11px] font-sans font-normal text-white/85 leading-tight">
            {holding ? 'Keep holding...' : sublabel}
          </span>
        </span>

        {/* Circular AB progress ring */}
        <span className="relative z-10 w-10 h-10 rounded-xl bg-white/20 border border-white/30 backdrop-blur-md flex items-center justify-center shrink-0">
          <svg
            className="absolute inset-0 w-10 h-10 -rotate-90"
            viewBox="0 0 40 40"
            aria-hidden="true"
          >
            <circle
              cx="20"
              cy="20"
              r="16"
              fill="none"
              stroke="rgba(255,255,255,0.25)"
              strokeWidth="2.5"
            />
            <circle
              cx="20"
              cy="20"
              r="16"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeDasharray={100.53}
              strokeDashoffset={100.53 * (1 - progress)}
              strokeLinecap="round"
            />
          </svg>
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : completed ? (
            <Check className="w-4 h-4" />
          ) : (
            <ArrowRight className="w-4 h-4" />
          )}
        </span>
      </motion.button>
    </div>
  );
};
