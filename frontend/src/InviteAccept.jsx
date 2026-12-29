import "./convite-teste.css";

// Convite do casal: diz, antes do aceite, o que passa a ser compartilhado de verdade.
// Conferido com o servidor (spaceViewIds): no modo casal os dois espaços individuais aparecem inteiros para os dois.
export default function InviteAccept({ invite, loading, message, acceptInvite }) {
  const unavailable = invite?.used || invite?.expired || Number(invite?.memberCount || 0) >= 2;
  const dono = invite?.ownerName || "a outra pessoa";
  return (
    <main className="finanflow-app invite-shell">
      <section className="main-content">
        <section className="panel invite-accept-card">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Convite recebido</span>
              <h2>Entrar no FinanFlow Casal</h2>
            </div>
          </div>
          <p>{invite ? `${invite.ownerName} convidou você para o espaço ${invite.spaceName}.` : "Carregando dados do convite..."}</p>
          {invite && unavailable && <div className="invite-warning">Este convite não está disponível. Ele pode ter expirado, já ter sido usado ou o casal já estar completo.</div>}
          {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
          {invite && !unavailable && <section className="convite-aviso" aria-labelledby="convite-aviso-titulo">
            <h3 id="convite-aviso-titulo">O que será compartilhado</h3>
            <p>Se você aceitar, {dono} passa a ver:</p>
            <ul>
              <li>todos os seus lançamentos individuais, inclusive os antigos: descrição, valor, data, categoria e observação;</li>
              <li>suas contas e saldos;</li>
              <li>suas metas, planos de compra, limites por categoria e o histórico de alterações.</li>
            </ul>
            <p>Você também passa a ver tudo isso de {dono}. Hoje não dá para esconder um lançamento.</p>
            <p>Só quem criou um lançamento pode editar, confirmar o pagamento ou excluir. Se um dos dois sair do espaço do casal, o compartilhamento termina para os dois.</p>
          </section>}
          <div className="invite-actions">
            <button type="button" data-acao={loading && invite ? "working" : undefined} disabled={!invite || unavailable || loading} onClick={acceptInvite}>{loading ? "Aceitando..." : "Aceitar convite"}</button>
            <button type="button" className="ghost-button" onClick={() => { window.history.replaceState({}, "", "/"); window.location.reload(); }}>Voltar ao FinanFlow</button>
          </div>
        </section>
      </section>
    </main>
  );
}
