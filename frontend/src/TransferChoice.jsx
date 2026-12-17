import { lazy, Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, ChevronLeft, ChevronRight, UserRound } from "lucide-react";
import "./transfer-requests.css";
const TransferRequests = lazy(() => import("./TransferRequests.jsx"));

// Primeira tela ao tocar em Transferir/Transferência: entre as próprias contas ou para outra pessoa (pelo ID).
function Choice({ activeCount, onClose, onOwn, onPerson }) {
  useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = previous; }; }, []);
  const ownOk = activeCount >= 2;
  return createPortal(
    <div className="transfer-screen tr-screen" role="dialog" aria-modal="true" aria-labelledby="tc-title">
      <header className="transfer-head">
        <button className="transfer-back" type="button" onClick={onClose} aria-label="Fechar"><ChevronLeft size={22} aria-hidden="true" /></button>
        <div><h2 id="tc-title">Transferir</h2><p>Para onde vai o valor?</p></div>
      </header>
      <div className="tr-choice">
        <button type="button" className="tr-choice-card" disabled={!ownOk} onClick={onOwn}>
          <span className="tr-avatar" aria-hidden="true"><ArrowLeftRight size={20} /></span>
          <span className="tr-choice-text"><strong>Entre minhas contas</strong><small>{ownOk ? "Mova valores entre as suas contas." : "Crie pelo menos duas contas para usar esta opção."}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" className="tr-choice-card" disabled={!activeCount} onClick={onPerson}>
          <span className="tr-avatar" aria-hidden="true"><UserRound size={20} /></span>
          <span className="tr-choice-text"><strong>Para outra pessoa</strong><small>{activeCount ? "Informe o ID (FF-…) da pessoa. Ela precisa aceitar." : "Crie uma conta para usar esta opção."}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body
  );
}

export default function TransferFlow({ accounts, api, setMessage, onChanged, onClose, onOwn }) {
  const [person, setPerson] = useState(false);
  if (person) return <Suspense fallback={null}><TransferRequests startCreating api={api} accounts={accounts} setMessage={setMessage} onChanged={onChanged} onClose={onClose} /></Suspense>;
  return <Choice activeCount={accounts.filter((account) => !account.archived).length} onClose={onClose} onOwn={onOwn} onPerson={() => setPerson(true)} />;
}
