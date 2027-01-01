import { lazy, Suspense, useRef, useState } from "react";
import { Carga } from "./Carga.jsx";
import ResumoContas from "./ResumoContas.jsx";
import "./contas-abas.css";

const Cartoes = lazy(() => import("./Cartoes.jsx"));
const ABAS = [["resumo", "Resumo"], ["conta", "Conta"], ["cartoes", "Cartões"]];
const CHAVE = "finanflow_contas_aba";
const lembrada = () => { try { const id = localStorage.getItem(CHAVE); return ABAS.some(([aba]) => aba === id) ? id : "conta"; } catch { return "conta"; } };

// Contas em três abas: Resumo | Conta | Cartões. Desliza com o dedo, toque ou setas do teclado; a última aba fica guardada neste aparelho.
// Só a aba atual existe na tela: a altura é a dela e nada escondido recebe foco.
export default function ContasAbas({ alvo, children, ...dados }) {
  const [aba, setAba] = useState(() => alvo?.aba || (alvo ? "cartoes" : lembrada()));
  const [lado, setLado] = useState("");
  const [pedido, setPedido] = useState(alvo?.aba ? null : alvo);
  const palco = useRef(null), toque = useRef(null), botoes = useRef({});
  const indice = ABAS.findIndex(([id]) => id === aba);
  function ir(id, novoPedido = null) {
    const destino = ABAS.findIndex(([outra]) => outra === id);
    if (destino < 0) return;
    setPedido(novoPedido);
    if (id === aba) return;
    setLado(destino > indice ? "direita" : "esquerda");
    setAba(id);
    try { localStorage.setItem(CHAVE, id); } catch { /* sem armazenamento: vale só agora */ }
  }
  const mover = (dx) => { if (palco.current) palco.current.style.transform = dx ? `translateX(${dx}px)` : ""; };
  function comeca(event) {
    toque.current = event.touches.length === 1 && !event.target.closest("[data-sem-swipe],input,select,textarea,.multi-drag-handle") ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }
  function anda(event) {
    const t = toque.current;
    if (!t) return;
    const dx = event.touches[0].clientX - t.x, dy = event.touches[0].clientY - t.y;
    if (t.eixo === undefined && Math.hypot(dx, dy) > 8) t.eixo = Math.abs(dx) > Math.abs(dy) * 1.4 ? "x" : "y";
    if (t.eixo !== "x") return;
    t.dx = dx;
    const naPonta = (dx > 0 && indice === 0) || (dx < 0 && indice === ABAS.length - 1);
    mover(naPonta ? dx / 5 : dx);
  }
  function solta() {
    const dx = toque.current?.dx || 0;
    toque.current = null;
    mover(0);
    if (Math.abs(dx) > 56) ir(ABAS[indice + (dx < 0 ? 1 : -1)]?.[0]);
  }
  function teclar(event) {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[event.key], proxima = passo && ABAS[indice + passo]?.[0];
    if (proxima) { event.preventDefault(); ir(proxima); botoes.current[proxima]?.focus(); }
  }
  return <section className="ca">
    <div className="ca-abas" role="tablist" aria-label="Contas e cartões" onKeyDown={teclar}>
      <i aria-hidden="true" style={{ transform: `translateX(${indice * 100}%)` }} />
      {ABAS.map(([id, nome]) => <button type="button" role="tab" key={id} id={`aba-${id}`} ref={(no) => { botoes.current[id] = no; }} aria-selected={aba === id} aria-controls="aba-painel" tabIndex={aba === id ? 0 : -1} onClick={() => ir(id)}>{nome}</button>)}
    </div>
    {/* O gesto é ouvido na janela, que não se mexe: a aba que entra ainda está deslocada e o dedo pode cair ao lado dela. */}
    <div className="ca-janela" onTouchStart={comeca} onTouchMove={anda} onTouchEnd={solta} onTouchCancel={() => { toque.current = null; mover(0); }}>
      <div className="ca-palco" ref={palco} key={aba} data-lado={lado} role="tabpanel" id="aba-painel" aria-labelledby={`aba-${aba}`}>
        {aba === "resumo" && <ResumoContas {...dados} ir={ir} />}
        {aba === "conta" && children}
        {aba === "cartoes" && <Suspense fallback={<Carga tipo="contas" rotulo="Carregando cartões…" />}><Cartoes {...dados} pedido={pedido} /></Suspense>}
      </div>
    </div>
  </section>;
}
