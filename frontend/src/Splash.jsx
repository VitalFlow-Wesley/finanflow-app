import { useEffect, useState } from "react";
import FinanFlowMark from "./FinanFlowMark.jsx";

// Abertura animada: aparece só uma vez por carregamento do app, no máximo 1,2 s.
// Não bloqueia toque nem login (pointer-events: none) e sai assim que a sessão estiver pronta.
const READY_EVENT = "finanflow:ready";
const MIN_VISIBLE_MS = 600;
const MAX_VISIBLE_MS = 1000;
const FADE_MS = 200;

export function signalAppReady() {
  window.__finanflowReady = true;
  window.dispatchEvent(new Event(READY_EVENT));
}

function prefersReducedMotion() {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

export default function Splash() {
  const [phase, setPhase] = useState(() => (prefersReducedMotion() ? "gone" : "show"));

  useEffect(() => {
    if (phase === "gone") return undefined;
    const started = performance.now();
    const timers = [];
    let leaving = false;
    const leave = () => {
      if (leaving) return;
      leaving = true;
      setPhase("out");
      timers.push(setTimeout(() => setPhase("gone"), FADE_MS));
    };
    const onReady = () => {
      const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - started));
      timers.push(setTimeout(leave, wait));
    };
    timers.push(setTimeout(leave, MAX_VISIBLE_MS));
    if (window.__finanflowReady) onReady(); else window.addEventListener(READY_EVENT, onReady, { once: true });
    return () => { timers.forEach(clearTimeout); window.removeEventListener(READY_EVENT, onReady); };
  }, []);

  if (phase === "gone") return null;
  return (
    <div className={`ff-splash${phase === "out" ? " out" : ""}`} aria-hidden="true">
      <div className="ff-splash-mark"><FinanFlowMark size={112} /><span className="ff-splash-word">Finan<b>Flow</b><small>Suas finanças em fluxo</small></span></div>
    </div>
  );
}
