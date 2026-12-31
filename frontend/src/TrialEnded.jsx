import { useState } from "react";
import { FileDown, LogOut, Trash2 } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import { ConfirmationModal } from "./app-parts.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import { today } from "./app-shared.js";
import "./convite-teste.css";

// Teste grátis vencido: explica a situação e deixa exportar os dados, apagar a conta e sair. O resto o servidor recusa.
export default function TrialEnded({ api, user, loading, deleteAccount, onLogout }) {
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const fim = user.trialEndsAt ? new Intl.DateTimeFormat("pt-BR").format(new Date(user.trialEndsAt)) : "";

  async function exportData() {
    setMessage("");
    const url = URL.createObjectURL(new Blob([JSON.stringify(await api("/api/me/export"), null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `finanflow-${today}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("Arquivo baixado com as suas contas e lançamentos.");
  }

  const [abrindo, setAbrindo] = useState(false);
  // onLogout devolve a mensagem quando não consegue sair.
  async function sair() { const erro = await onLogout(); if (erro) throw Error(erro); }

  async function askDelete() {
    setAbrindo(true);
    const { hasPassword } = await api("/api/me/password-status").catch(() => ({}));
    setConfirmation({ eyebrow: "Exclusão definitiva", title: "Apagar sua conta?", description: "Seus dados individuais serão removidos e você sairá dos espaços compartilhados.", note: "Esta ação não pode ser desfeita. Se quiser guardar seus dados, exporte antes.", confirmLabel: "Apagar minha conta", typeToConfirm: "APAGAR", askPassword: hasPassword !== false });
    setAbrindo(false);
  }

  async function confirmDelete(password) {
    try { await deleteAccount(confirmation.askPassword ? password : undefined); }
    catch (error) { setConfirmation({ ...confirmation, error: error.message }); }
  }

  return (
    <main className="teste-fim">
      <section className="teste-fim-card">
        <LogoOficial />
        <h1>Seu teste grátis terminou</h1>
        <p>{fim ? `O teste acabou em ${fim}. ` : ""}Por isso o app está pausado para você.</p>
        <p><strong>Nada foi apagado:</strong> suas contas e lançamentos continuam guardados. Para voltar a usar, fale com o suporte do FinanFlow.</p>
        <BotaoAcao className="teste-fim-exportar" fazendo="Preparando o arquivo..." fazer={exportData} onErro={setMessage}><FileDown size={20} aria-hidden="true" />Exportar meus dados</BotaoAcao>
        {message && <p role="status">{message}</p>}
        <BotaoAcao className="teste-fim-sair" fazendo="Saindo..." fazer={sair} onErro={setMessage}><LogOut size={18} aria-hidden="true" />Sair</BotaoAcao>
        <button type="button" className="teste-fim-apagar" disabled={abrindo} onClick={askDelete}><Trash2 size={18} aria-hidden="true" />{abrindo ? "Abrindo..." : "Apagar minha conta"}</button>
      </section>
      {confirmation && <ConfirmationModal confirmation={confirmation} loading={loading} close={() => setConfirmation(null)} confirm={confirmDelete} />}
    </main>
  );
}
