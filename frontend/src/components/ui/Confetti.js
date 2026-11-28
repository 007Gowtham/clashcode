'use client';

import React, { createContext, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import confetti from 'canvas-confetti';

import Button from '@/components/ui/Button';

/** ClashCode theme colours for every burst. */
export const CONFETTI_COLORS = ['#0866FF', '#7DA8FF', '#22B39B', '#FFC53D', '#F2845F', '#EC4B67', '#8B5CF6'];

const ConfettiContext = createContext(null);

/**
 * Canvas confetti. Fires once on mount unless manualstart; use a ref ({ fire }) to fire again.
 * Respects prefers-reduced-motion.
 */
const ConfettiComponent = forwardRef(function Confetti(props, ref) {
  const { options, globalOptions = { resize: true, useWorker: true }, manualstart = false, children, className, ...rest } = props;

  const canvasNodeRef = useRef(null);
  const instanceRef = useRef(null);
  const optionsRef = useRef(options);
  const globalOptionsRef = useRef(globalOptions);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    globalOptionsRef.current = globalOptions;
  }, [globalOptions]);

  useEffect(() => {
    if (canvasNodeRef.current && !instanceRef.current) {
      instanceRef.current = confetti.create(canvasNodeRef.current, {
        resize: true,
        useWorker: true,
        disableForReducedMotion: true,
        ...globalOptionsRef.current,
      });
    }
    return () => {
      instanceRef.current?.reset();
      instanceRef.current = null;
    };
  }, []);

  const fire = useCallback(async (opts = {}) => {
    try {
      await instanceRef.current?.({ colors: CONFETTI_COLORS, ...optionsRef.current, ...opts });
    } catch (error) {
      console.error('Confetti error:', error);
    }
  }, []);

  const api = useMemo(() => ({ fire }), [fire]);
  useImperativeHandle(ref, () => api, [api]);

  useEffect(() => {
    if (!manualstart) void fire();
  }, [manualstart, fire]);

  return (
    <ConfettiContext.Provider value={api}>
      <canvas ref={canvasNodeRef} className={className} {...rest} />
      {children}
    </ConfettiContext.Provider>
  );
});

ConfettiComponent.displayName = 'Confetti';
export const Confetti = ConfettiComponent;

/** Button that bursts confetti from its own centre when clicked. */
export const ConfettiButton = forwardRef(function ConfettiButton({ options, children, onClick, ...props }, ref) {
  const handleClick = async (event) => {
    try {
      onClick?.(event);
      if (event?.defaultPrevented) return;
      const target = event?.currentTarget;
      if (target && 'getBoundingClientRect' in target) {
        const rect = target.getBoundingClientRect();
        const origin = {
          x: (rect.left + rect.width / 2) / window.innerWidth,
          y: (rect.top + rect.height / 2) / window.innerHeight,
        };
        await confetti({ zIndex: 9999, colors: CONFETTI_COLORS, disableForReducedMotion: true, ...options, origin });
      }
    } catch (error) {
      console.error('Confetti button error:', error);
    }
  };

  return (
    <Button ref={ref} type="button" onClick={handleClick} {...props}>
      {children}
    </Button>
  );
});

ConfettiButton.displayName = 'ConfettiButton';

/**
 * Full-screen celebration (used by the toaster's celebrate()): a centre burst followed by two side cannons.
 */
export function fireCelebration() {
  if (typeof window === 'undefined') return;
  const base = { zIndex: 9999, colors: CONFETTI_COLORS, disableForReducedMotion: true };
  confetti({ ...base, particleCount: 90, spread: 80, startVelocity: 42, origin: { x: 0.5, y: 0.35 } });
  setTimeout(() => {
    confetti({ ...base, particleCount: 55, angle: 60, spread: 60, startVelocity: 55, origin: { x: 0, y: 0.75 } });
    confetti({ ...base, particleCount: 55, angle: 120, spread: 60, startVelocity: 55, origin: { x: 1, y: 0.75 } });
  }, 180);
}

export default Confetti;
