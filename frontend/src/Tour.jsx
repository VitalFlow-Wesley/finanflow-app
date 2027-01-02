import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bot, CreditCard, Eye, FileUp, House, Mic, PencilLine, Plus, ReceiptText, Settings, Wallet } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import Mascote from "./Mascote.jsx";
import { BankMark } from "./BankPicker.jsx";
import "./tour.css";

// Tour de boas-vindas: 5 telas com a coruja do app. Os desenhos imitam as telas de verdade, só com valores de
// exemplo (aria-hidden); o anel dourado mostra onde olhar.

const Tela = ({ children, className = "" }) => <div className={`tour-tela ${className}`} aria-hidden="true"><span className="tour-exemplo">Exemplo</span>{children}</div>;
const Linha = ({ marca, titulo, apoio, children }) => <div className="tour-linha">{marca}<span className="tour-texto"><strong>{titulo}</strong><small>{apoio}</small></span>{children}</div>;

const BoasVindas = () => <div className="tour-capa" aria-hidden="true"><Mascote size={240} /></div>;

function Inicio() {
  return (
    <Tela>
      <div className="tour-saldo tour-anel"><span>Saldo total <Eye size={16} /></span><strong>R$ 3.780,00</strong></div>
      <div className="tour-mes">
        <div className="tour-entra"><i><ArrowUpRight size={16} /></i><span className="tour-texto"><small>Receitas do mês</small><strong>R$ 2.500,00</strong></span></div>
        <div className="tour-sai"><i><ArrowDownRight size={16} /></i><span className="tour-texto"><small>Despesas do mês</small><strong>R$ 1.200,00</strong></span></div>
      </div>
    </Tela>
  );
}

function Novo() {
  return (
    <Tela className="tour-tela-novo">
      <Linha marca={<i className="tour-icone"><Mic size={20} /></i>} titulo="Falando" apoio="“Gastei 45 reais na farmácia”" />
      <Linha marca={<i className="tour-icone"><PencilLine size={20} /></i>} titulo="Na mão" apoio="Receita ou despesa" />
      <Linha marca={<i className="tour-icone"><FileUp size={20} /></i>} titulo="Importar extrato" apoio="Você confere antes de salvar" />
      <div className="tour-barra"><House size={20} /><ReceiptText size={20} /><b className="tour-anel"><Plus size={28} /></b><Wallet size={20} /><Settings size={20} /></div>
    </Tela>
  );
}

function Contas() {
  return (
    <Tela>
      <Linha marca={<BankMark code="260" name="Nubank" className="tour-bank" />} titulo="Conta" apoio="O que você tem"><b className="tour-valor">R$ 2.340,00</b></Linha>
      <Linha marca={<i className="tour-icone"><CreditCard size={20} /></i>} titulo="Fatura do cartão" apoio="O que você usa no mês"><b className="tour-valor">R$ 480,00</b></Linha>
      <div className="tour-anel tour-casal"><Linha marca={<i className="tour-dupla"><b>A</b><b>B</b></i>} titulo="Espaço do casal" apoio="2 pessoas, 2 logins" /></div>
    </Tela>
  );
}

const PERMISSOES = ["Ler", "Lançar", "Editar", "Excluir"];
function Assistente() {
  return (
    <Tela>
      <p className="tour-fala">Quanto gastei com mercado?</p>
      <p className="tour-resposta"><i className="tour-icone"><Bot size={20} /></i><span>R$ 620,00 neste mês.</span></p>
      <div className="tour-permissoes tour-anel">{PERMISSOES.map((nome, indice) => <span key={nome}>{nome}<i className={indice < 3 ? "on" : ""} /></span>)}</div>
    </Tela>
  );
}

const STEPS = [
  { title: "Bem-vindo ao FinanFlow", text: "Suas finanças em fluxo. Em um minuto eu mostro onde fica cada coisa.", Demo: BoasVindas },
  { title: "Seu dinheiro no Início", text: "O saldo total soma suas contas. Receitas e despesas contam só o mês atual.", Demo: Inicio },
  { title: "Tudo começa no Novo", text: "Toque no botão Novo para lançar falando, lançar na mão ou importar o extrato do banco.", Demo: Novo },
  { title: "Contas, cartões e casal", text: "Conta é o que você tem. Cartão é o que você usa no mês. No casal, cada um entra com o próprio login, sem compartilhar senha.", Demo: Contas },
  { title: "Um assistente do seu jeito", text: "Use o assistente do app ou conecte o seu. Você escolhe se ele pode ler, lançar, editar ou excluir, e desliga quando quiser.", Demo: Assistente },
];

// `primeira`: primeira entrada, sem conta criada. Ao fim, o app segue para o card "Crie sua primeira conta".
export default function Tour({ primeira, onClose, onFinish }) {
  const [step, setStep] = useState(0);
  const cardRef = useRef(null);
  const last = step === STEPS.length - 1;
  const { title, text, Demo } = STEPS[step];
  const principal = last ? (primeira ? "Criar minha primeira conta" : "Concluir") : step === 0 ? "Começar" : "Próximo";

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
          {step === 0 ? <LogoOficial /> : <Mascote size={56} />}
          <button type="button" className="tour-pular" onClick={onClose}>Pular</button>
        </header>
        <div className={`tour-corpo${step === 0 ? " tour-corpo-capa" : ""}`} key={step}>
          <h2>{title}</h2>
          <p>{text}</p>
          <Demo />
        </div>
        <div className="tour-progress" role="progressbar" aria-label="Progresso do tour" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          {STEPS.map((item, index) => <i key={item.title} className={index === step ? "on" : ""} />)}
        </div>
        <div className={`tour-actions${step === 0 ? " tour-so-um" : ""}`}>
          {step > 0 && <button type="button" className="tour-voltar" onClick={() => setStep(step - 1)}>Voltar</button>}
          <button type="button" className="tour-main" data-autofocus onClick={() => (last ? onFinish() : setStep(step + 1))}>{principal} <ArrowRight size={20} aria-hidden="true" /></button>
        </div>
      </section>
    </div>
  );
}
