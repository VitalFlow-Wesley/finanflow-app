import { useEffect, useRef, useState } from "react";

// Segurar para confirmar: a ação só acontece depois de ~0,8 s de toque contínuo (mouse, dedo ou Espaço/Enter).
// Soltar antes cancela. A barra de preenchimento é CSS (lazy) e some com "reduzir movimento"; a trava continua valendo.
// Toque curto não faz nada sozinho: onCurto explica que é preciso segurar.
export default function SegurarBotao({ onConfirm, onCurto, ms = 800, children, className = "", ...rest }) {
  const [ativo, setAtivo] = useState(false);
  const timer = useRef(0);
  const parar = () => { clearTimeout(timer.current); setAtivo(false); };
  const iniciar = () => {
    if (rest.disabled || timer.current) return;
    setAtivo(true);
    timer.current = setTimeout(() => { timer.current = 0; setAtivo(false); onConfirm(); }, ms);
  };
  const soltar = () => { timer.current && clearTimeout(timer.current); timer.current = 0; setAtivo(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button
    type="button" {...rest} className={`${className} ff-segurar`} data-segurando={ativo ? "sim" : undefined} style={{ "--ff-segurar-ms": `${ms}ms` }}
    title="Segure para excluir"
    onPointerDown={(e) => { if (e.button === 0 || e.pointerType !== "mouse") iniciar(); }}
    onPointerUp={() => { if (timer.current) onCurto?.(); soltar(); }} onPointerLeave={soltar} onPointerCancel={soltar} onContextMenu={(e) => e.preventDefault()}
    onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) iniciar(); } }}
    onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { if (timer.current) onCurto?.(); soltar(); } }}
    onBlur={parar}
    onClick={(e) => e.preventDefault()}
  >{children}</button>;
}
