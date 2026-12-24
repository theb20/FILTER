"use client";

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useGuide } from "./guide-provider";
import { computePlacement } from "./logic";
import { bubbleIn, gsap, moveBubble, moveSpotlight, pulseRing } from "./motion";

// three.js n'est chargé que lorsqu'une étape affiche une scène 3D.
const SceneCanvas = lazy(() => import("./scene-canvas"));

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export default function GuideOverlay() {
  const { active, animate, next, prev, stop, setEnabled } = useGuide();
  const spot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLElement>(null);
  const first = useRef(true);

  const step = active?.steps[active.index];
  const total = active?.steps.length ?? 0;
  const index = active?.index ?? 0;
  const isLast = index === total - 1;

  /** Place projecteur et bulle ; `smooth` = animé (changement d'étape), sinon recalage immédiat (scroll, redimensionnement). */
  const layout = useCallback((smooth: boolean) => {
    const b = bubble.current, s = spot.current;
    if (!b || !s || !step) return;
    const el = step.target ? document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`) : null;
    const vw = window.innerWidth, vh = window.innerHeight;
    const phone = vw < 640;
    const width = phone ? vw - 16 : Math.min(380, vw - 24);
    gsap.set(b, { width });
    const bh = b.getBoundingClientRect().height;
    const doAnimate = smooth && animate && !first.current;

    if (el) {
      const r = el.getBoundingClientRect();
      gsap.set(s, { autoAlpha: 1 });
      moveSpotlight(s, r, doAnimate);
      const pos = phone ? { x: 8, y: vh - bh - 8 } : computePlacement(r, { width, height: bh }, { width: vw, height: vh }, step.placement);
      moveBubble(b, pos, doAnimate);
    } else {
      gsap.set(s, { autoAlpha: 0 });
      moveBubble(b, { x: (vw - width) / 2, y: phone ? vh - bh - 8 : Math.max(12, (vh - bh) / 2) }, false);
    }
  }, [step, animate]);

  // Changement d'étape : on amène la cible à l'écran, puis on place et on anime.
  useLayoutEffect(() => {
    if (!step) return;
    const el = step.target ? document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`) : null;
    const r = el?.getBoundingClientRect();
    if (el && r && (r.top < 80 || r.bottom > window.innerHeight - 80)) el.scrollIntoView({ block: "center", behavior: animate ? "smooth" : "auto" });
    layout(true);
    const settle = window.setTimeout(() => layout(false), animate ? 450 : 50); // après le défilement
    const ctx = gsap.context(() => {
      if (bubble.current) bubbleIn(bubble.current, animate);
      if (ring.current) pulseRing(ring.current, animate);
    });
    first.current = false;
    return () => { window.clearTimeout(settle); ctx.revert(); };
  }, [step, animate, layout]);

  // La scène 3D se charge après l'affichage de la bulle : on recale si sa hauteur change.
  useEffect(() => {
    const b = bubble.current;
    if (!b) return;
    const ro = new ResizeObserver(() => layout(false));
    ro.observe(b);
    return () => ro.disconnect();
  }, [layout]);

  // Suit le défilement et le redimensionnement (sans animation, une fois par image).
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => layout(false)); };
    window.addEventListener("scroll", on, true);
    window.addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", on, true); window.removeEventListener("resize", on); };
  }, [layout]);

  // Clavier : ← → Échap, et focus piégé dans la bulle.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select");
      if (e.key === "Escape") { e.preventDefault(); stop(); }
      else if (e.key === "ArrowRight" && !typing) { e.preventDefault(); if (isLast) stop(); else next(); }
      else if (e.key === "ArrowLeft" && !typing) { e.preventDefault(); prev(); }
      else if (e.key === "Tab" && bubble.current) {
        const items = [...bubble.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const a = document.activeElement;
        if (!bubble.current.contains(a)) { e.preventDefault(); items[0].focus(); }
        else if (e.shiftKey && (a === items[0] || a === bubble.current)) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && a === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [next, prev, stop, isLast]);

  // Le focus passe à la bulle à chaque étape (lecteurs d'écran : le titre est annoncé).
  useEffect(() => { bubble.current?.focus({ preventScroll: true }); }, [step]);

  if (!active || !step) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[70]" data-guide-overlay>
      {/* Étape centrée : voile léger sans découpe. Le fond reste cliquable. */}
      {!step.target && <div className="absolute inset-0 bg-night/50" aria-hidden />}
      {/* Projecteur : la découpe est une ombre géante autour de la cible. */}
      <div ref={spot} aria-hidden className="absolute left-0 top-0 rounded-xl opacity-0 shadow-[0_0_0_9999px_rgba(19,25,33,0.58)]">
        <span className="absolute inset-0 rounded-xl border-2 border-action" />
        <span ref={ring} className="absolute inset-0 rounded-xl border-2 border-action" />
      </div>

      <section
        ref={bubble}
        role="dialog"
        aria-modal="false"
        aria-labelledby="guide-title"
        aria-describedby={step.details?.length ? "guide-text guide-details" : "guide-text"}
        tabIndex={-1}
        style={{ outline: "none", maxHeight: "calc(100dvh - 16px)" }}
        className="pointer-events-auto absolute left-0 top-0 overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-4 shadow-2xl outline-none sm:p-5"
      >
        <div className="mb-3 flex items-center gap-3" data-step-content>
          <div role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label={`Étape ${index + 1} sur ${total}`} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate/15">
            <div className="h-full rounded-full bg-action transition-[width] duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} />
          </div>
          <span className="text-xs tabular-nums text-slate">{index + 1} / {total}</span>
          <button type="button" onClick={stop} aria-label="Quitter la visite" className="-mr-1 rounded-lg p-1 text-slate transition hover:bg-page hover:text-night"><X className="h-4 w-4" /></button>
        </div>
        {step.scene && (
          <Suspense fallback={<div className="mb-3 h-[13.5rem] rounded-lg border border-line bg-page [@media(max-height:560px)]:hidden" aria-hidden />}>
            <SceneCanvas id={step.scene} animate={animate} />
          </Suspense>
        )}
        <div aria-live="polite">
          <h2 id="guide-title" data-step-content className="text-base font-semibold text-night">{step.title}</h2>
          <p id="guide-text" data-step-content className="mt-1.5 text-sm leading-relaxed text-slate">{step.text}</p>
          {!!step.details?.length && (
            <ul id="guide-details" data-step-content className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate">
              {step.details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between gap-2" data-step-content>
          <button type="button" onClick={() => { setEnabled(false); }} className="text-xs text-slate underline-offset-2 hover:text-night hover:underline">Ne plus afficher</button>
          <div className="flex gap-2">
            <button type="button" onClick={prev} disabled={index === 0} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-night transition hover:bg-page disabled:cursor-not-allowed disabled:opacity-40">Précédent</button>
            <button type="button" onClick={isLast ? stop : next} className="rounded-md bg-action px-3.5 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-action-dark">{isLast ? "Terminer" : "Suivant"}</button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
