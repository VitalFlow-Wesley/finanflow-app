import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChartPie, FileUp, HeartHandshake, KeyRound, ReceiptText, Sparkles, TrendingUp } from "lucide-react";
import { lequeState } from "./leque-state.js";
import "./leque.css";

// Menu em leque do botão Novo (só no celular: a barra inferior não existe no PC). Animação em CSS, sem biblioteca.
const ITENS = [
  { key: "lancamento", label: "Lançamento", icon: ReceiptText },
  { key: "transferir", label: "Transferir", icon: ArrowLeftRight },
  { key: "planejamento", label: "Planejamento", icon: TrendingUp },
  { key: "relatorios", label: "Relatórios", icon: ChartPie },
  { key: "assistente", label: "Assistente", icon: Sparkles },
  { key: "casal", label: "Espaço do casal", icon: HeartHandshake },
  { key: "extrato", label: "Importar extrato", icon: FileUp },
  { key: "conectar", label: "Conectar meu assistente", icon: KeyRound },
];
const reduzir = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function Leque({ open, onClose, onPick, disponiveis }) {
  const [montado, setMontado] = useState(false);
  const [visivel, setVisivel] = useState(false);
  const [ancora, setAncora] = useState({ x: 0, y: 0 });
  const raiz = useRef(null);
  const itens = ITENS.filter((item) => disponiveis[item.key] !== false);

  useLayoutEffect(() => {
    if (!open) return;
    const botao = document.querySelector(".bb-new > span");
    if (!botao) return;
    const caixa = botao.getBoundingClientRect();
    setAncora({ x: caixa.left + caixa.width / 2, y: window.innerHeight - (caixa.top + caixa.height / 2) });
  }, [open]);

  useEffect(() => {
    if (open) {
      setMontado(true);
      const t = setTimeout(() => setVisivel(true), 20);
      return () => clearTimeout(t);
    }
    setVisivel(false);
    const t = setTimeout(() => setMontado(false), reduzir() ? 0 : 220);
    return () => clearTimeout(t);
  }, [open]);

  // Voltar do aparelho/navegador fecha o leque e fica na mesma tela.
  useEffect(() => {
    if (!open) return undefined;
    lequeState.open = true;
    window.history.pushState({ leque: true }, "");
    const aoVoltar = () => { lequeState.open = false; onClose(); };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      if (lequeState.open) { lequeState.open = false; lequeState.popPending = true; window.history.back(); }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const aoTeclar = (event) => { if (event.key === "Escape") { onClose(); document.querySelector(".bb-new")?.focus(); } };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [open]);

  useEffect(() => { if (visivel && open) raiz.current?.querySelector("button")?.focus({ preventScroll: true }); }, [visivel, open]);

  if (!montado) return null;
  const dois = itens.length > 6; // com mais de 6 opções, o arco ganha dois anéis (alternados) para nada encostar
  const passo = dois ? 19 : 23.2; // graus entre uma opção e outra; o arco fica centrado em cima do botão
  return <div className="leque" data-aberto={visivel ? "sim" : "nao"} ref={raiz}>
    <div className="leque-fundo" aria-hidden="true" onClick={() => onClose()} />
    <div className="leque-arco" role="menu" aria-label="Atalhos do botão Novo" style={{ left: ancora.x, bottom: ancora.y }}>
      {itens.map((item, i) => {
        const angulo = ((90 + ((itens.length - 1) / 2 - i) * passo) * Math.PI) / 180;
        const Icone = item.icon;
        return <div className="leque-pos" key={item.key} style={{ "--cx": Math.cos(angulo).toFixed(4), "--cy": Math.sin(angulo).toFixed(4), "--i": i, ...(dois ? { "--f": i % 2 ? 0.74 : 1 } : {}) }}>
          <button type="button" role="menuitem" className="leque-item" onClick={() => onPick(item.key)}>
            <span className="leque-ico"><Icone size={24} strokeWidth={2.2} aria-hidden="true" /></span>
            <span className="leque-nome">{item.label}</span>
          </button>
        </div>;
      })}
    </div>
  </div>;
}
