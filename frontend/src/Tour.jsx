import { useEffect, useRef, useState } from "react";
import { Mic, Sparkles, Users, Rocket, X } from "lucide-react";
import "./tour.css";

const STEPS = [
  { icon: Sparkles, title: "Bem-vindo ao FinanFlow", subtitle: "Seu dinheiro sob controle, sem planilha", text: "O FinanFlow organiza suas contas, gastos e metas num lugar só, pra você saber exatamente pra onde seu dinheiro vai, sem digitar tabela nenhuma." },
  { icon: Mic, title: "Lance em segundos", subtitle: "Fale ou toque, você escolhe", text: "No botão + Novo você lança um gasto em segundos pelo lançamento rápido. Nada salva sem você tocar em Salvar, então pode testar sem medo de bagunçar." },
  { icon: Users, title: "Suas contas num lugar só", subtitle: "Pessoal e casal, sem misturar", text: "Logo depois do tour você cria sua primeira conta, com o nome do seu banco (Nubank, Inter, Caixa...). Ela nasce como a principal; se tiver mais de uma, escolha a principal depois em Contas. Em Contas, arraste a alça ⋮⋮ de um card para mudar a ordem das contas. Se quiser, compartilhe o espaço do casal pra organizar a casa a dois." },
  { icon: Rocket, title: "Comece agora", subtitle: "O primeiro passo leva um minuto", text: "Crie sua primeira conta (ela será a principal) e lance o primeiro gasto de hoje. Com dois meses de uso, o Planejamento já mostra pra onde seu dinheiro está indo." },
];

export default function Tour({ hasAccount, onClose, onFinish }) {
  const [step, setStep] = useState(0);
  const cardRef = useRef(null);
  const last = step === STEPS.length - 1;
  const { icon: Icon, title, subtitle, text } = STEPS[step];

  useEffect(() => {
    cardRef.current?.querySelector("button[data-autofocus]")?.focus();
  }, [step]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="tour-overlay" role="presentation">
      <section className="tour-card" role="dialog" aria-modal="true" aria-label="Tour do FinanFlow" ref={cardRef}>
        <div className="tour-progress" role="progressbar" aria-label="Progresso do tour" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          {STEPS.map((item, index) => <i key={item.title} className={index <= step ? "on" : ""} />)}
        </div>
        <button type="button" className="tour-x" aria-label="Fechar tour" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        <span className="tour-icon"><Icon size={30} aria-hidden="true" /></span>
        <h2>{title}</h2>
        <strong className="tour-sub">{subtitle}</strong>
        <p>{text}</p>
        {last
          ? <button type="button" className="tour-main tour-final" data-autofocus onClick={() => onFinish(hasAccount ? "launch" : "account")}>{hasAccount ? "Lançar meu primeiro gasto" : "Criar minha primeira conta"}</button>
          : <div className="tour-actions">
              <button type="button" className="tour-skip" onClick={onClose}>Pular tour</button>
              <button type="button" className="tour-main" data-autofocus onClick={() => setStep(step + 1)}>Próximo</button>
            </div>}
      </section>
    </div>
  );
}
