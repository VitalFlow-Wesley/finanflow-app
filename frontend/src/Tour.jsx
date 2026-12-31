import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check, Crown, Eye, GripVertical, Mic, TrendingUp, Vault, Wallet } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import { BankMark } from "./BankPicker.jsx";
import "./tour.css";

// Tour de boas-vindas: 4 telas claras, uma frase curta por tela. Os desenhos são só de exemplo (aria-hidden).

function Saldo() {
  return (
    <div className="tour-demo tour-demo-saldo" aria-hidden="true">
      <div className="tour-saldo">
        <span>Saldo total <Eye size={16} /></span>
        <strong>R$ 3.780,00</strong>
        <em><TrendingUp size={15} /> + 8% este mês</em>
        <svg viewBox="0 0 300 90" preserveAspectRatio="none"><path d="M0 80 C60 80 80 40 140 52 S230 70 300 8" fill="none" stroke="#E8C873" strokeWidth="3" strokeLinecap="round" /><path d="M0 88 C80 70 120 90 190 50 S260 30 300 22" fill="none" stroke="rgba(232,200,115,.4)" strokeWidth="1.5" /></svg>
      </div>
      <span className="tour-chip tour-chip-up"><i><ArrowUpRight size={16} /></i><b>Receitas<small>+ R$ 2.500,00</small></b></span>
      <span className="tour-chip tour-chip-down"><i><ArrowDownRight size={16} /></i><b>Despesas<small>- R$ 1.200,00</small></b></span>
    </div>
  );
}

const ACCOUNTS = [["260", "Nubank", "R$ 2.340,00", true], ["623", "Banco PAN", "R$ 560,00", false]];
const LUGARES = [[Wallet, "Carteira", "Dinheiro · R$ 70,00"], [Vault, "Cofre", "Dinheiro · R$ 700,00"]];
function Contas() {
  return (
    <div className="tour-demo tour-demo-contas" aria-hidden="true">
      {ACCOUNTS.map(([code, name, balance, main], index) => (
        <div key={code} className={`tour-conta${index === 1 ? " is-drag" : ""}`}>
          <GripVertical size={20} className="tour-grip" />
          <BankMark code={code} name={name} className="tour-bank" />
          <span><strong>{name}</strong><small>{balance}</small></span>
          {main && <em className="tour-principal"><Crown size={14} /> Principal</em>}
        </div>
      ))}
      {LUGARES.map(([Icone, name, balance]) => (
        <div key={name} className="tour-conta">
          <GripVertical size={20} className="tour-grip" />
          <span className="tour-bank tour-lugar"><Icone size={26} /></span>
          <span><strong>{name}</strong><small>{balance}</small></span>
        </div>
      ))}
    </div>
  );
}

function Voz() {
  return (
    <div className="tour-demo tour-demo-voz" aria-hidden="true">
      <div className="tour-balao"><p>Gastei cinco reais de pão no débito</p><span className="tour-onda"><i /><i /><i /><i /><i /><i /><i /></span></div>
      <span className="tour-mic"><Mic size={32} /></span>
      <div className="tour-lanc">
        <span className="tour-criado"><Check size={14} /> Montado para confirmar</span>
        <dl>
          <div><dt>Descrição</dt><dd>Pão na padaria</dd></div>
          <div><dt>Valor</dt><dd className="tour-valor">R$ 5,00</dd></div>
          <div className="tour-duas"><div><dt>Categoria</dt><dd>Alimentação</dd></div><div><dt>Pagamento</dt><dd>Débito</dd></div></div>
        </dl>
      </div>
    </div>
  );
}

function Transferir() {
  return (
    <div className="tour-demo tour-demo-transf" aria-hidden="true">
      <div className="tour-par">
        <div className="tour-conta tour-conta-a"><BankMark code="260" name="Nubank" className="tour-bank" /><span><strong>Nubank</strong><small>R$ 2.340,00</small></span></div>
        <span className="tour-valor-chip"><i>R$</i> 300,00 <ArrowRight size={16} /></span>
        <div className="tour-conta tour-conta-b"><BankMark code="623" name="Banco PAN" className="tour-bank" /><span><strong>Banco PAN</strong><small>R$ 560,00</small></span></div>
      </div>
      <span className="tour-fake-confirmar"><Check size={22} /> Confirmar</span>
    </div>
  );
}

const STEPS = [
  { title: "Bem-vindo ao FinanFlow", text: "Suas finanças organizadas, sem complicação.", Demo: Saldo },
  { title: "Suas contas num lugar só", text: "Banco, carteira ou cofre: a conta nasce pronta. Arraste pra mudar a ordem.", Demo: Contas },
  { title: "Lance falando", text: "Fale o gasto e o app monta o lançamento pra você.", Demo: Voz },
  { title: "Transfira sem complicação", text: "Entre suas contas ou para outra pessoa pelo ID, só pra controle.", Demo: Transferir },
];

export default function Tour({ onClose, onFinish }) {
  const [step, setStep] = useState(0);
  const cardRef = useRef(null);
  const last = step === STEPS.length - 1;
  const { title, text, Demo } = STEPS[step];

  useEffect(() => { cardRef.current?.querySelector("button[data-autofocus]")?.focus(); }, [step]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  return (
    <div className="tour-overlay" role="presentation">
      <section className="tour-card" role="dialog" aria-modal="true" aria-label="Tour do FinanFlow" ref={cardRef}>
        <header className="tour-top">
          {step === 0 ? <LogoOficial /> : <span />}
          <button type="button" className="tour-pular" onClick={onClose}>Pular</button>
        </header>
        <div className="tour-corpo" key={step}>
          <h2>{title}</h2>
          <p>{text}</p>
          <Demo />
        </div>
        <div className="tour-progress" role="progressbar" aria-label="Progresso do tour" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          {STEPS.map((item, index) => <i key={item.title} className={index === step ? "on" : ""} />)}
        </div>
        <div className="tour-actions">
          {step > 0 ? <button type="button" className="tour-voltar" onClick={() => setStep(step - 1)}>Voltar</button> : <span />}
          <button type="button" className="tour-main" data-autofocus onClick={() => (last ? onFinish() : setStep(step + 1))}>{last ? "Começar" : "Próximo"} <ArrowRight size={20} aria-hidden="true" /></button>
        </div>
      </section>
    </div>
  );
}
