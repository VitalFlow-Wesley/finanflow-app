import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { api, money } from "./app-shared.js";
import { ConfirmationModal } from "./app-parts.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import { flashSaved, pause } from "./saved-flash.js";
import { perguntaDoLote, textoDoResultado } from "./lote.js";
import "./lote.css";

// Barra do modo de seleção de Lançamentos. Quem decide o que pode é o servidor; aqui só se mostra o que ele respondeu.
export default function Lote({ spaceId, reload, itens, marcados, setMarcados }) {
  const escolhidos = itens.filter((item) => marcados.includes(item._id));
  const [pergunta, setPergunta] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const correndo = useRef(false), trava = [ocupado, setOcupado];
  const ids = escolhidos.map((item) => item._id);
  const pedir = async (body) => {
    try { return await api(`/api/spaces/${spaceId}/transactions/batch`, { method: "POST", body: JSON.stringify(body) }); }
    catch (error) { if (error.retryable) reload().catch(() => undefined); throw error; } // sem resposta: a lista mostra o que de fato aconteceu
  };
  async function aplicar(body, desfazer = false) {
    const r = await pedir(body);
    const lista = await reload().then(() => "", () => " Não deu para atualizar a lista agora.");
    setResultado({ texto: (desfazer ? "Desfeito. " : "") + textoDoResultado(r) + lista, falhou: Boolean(r.refused.length || lista), volta: desfazer || !r.changed?.length ? null : { action: r.action === "pagar" ? "pendente" : "pagar", ids: r.changed } });
    setMarcados([]);
  }
  const comErro = (texto) => { setResultado(null); setErro(texto); };
  const limpar = () => { setErro(""); setResultado(null); };

  async function contar() {
    limpar();
    const preview = await pedir({ action: "excluir", ids });
    if (!preview.total) { setResultado({ texto: textoDoResultado({ ...preview, done: 0 }), falhou: true }); return false; }
    setPergunta({ body: { action: "excluir", ids, confirmTotal: preview.total }, ...perguntaDoLote("excluir", { preview }, money) });
    return false;
  }
  async function confirmar() {
    if (correndo.current) return;
    correndo.current = true; setOcupado(true);
    try {
      await aplicar(pergunta.body);
      flashSaved("confirm", 900); await pause();
      setPergunta(null);
    } catch (error) {
      if (error.code === "batch_changed") { setPergunta(null); comErro(error.message); reload().catch(() => undefined); }
      else setPergunta((atual) => ({ ...atual, error: error.message }));
    } finally { correndo.current = false; setOcupado(false); }
  }

  const pendentes = escolhidos.filter((item) => item.status !== "pago");
  const total = ids.length;
  // A barra é fixa na tela; a pergunta abre em .main-content, como as outras confirmações (é dali que vêm as cores dela).
  return <>
    {createPortal(<section className="lote-barra" aria-label="Lançamentos marcados">
      <div className="lote-topo">
        <strong role="status">{total ? `${total} ${total === 1 ? "marcado" : "marcados"}` : "Toque para marcar"}</strong>
        <button type="button" className="lote-todos" disabled={ocupado} onClick={() => { limpar(); setMarcados(total === itens.length ? [] : itens.map((item) => item._id)); }}>{total === itens.length && total ? "Desmarcar todos" : "Marcar todos"}</button>
        <button type="button" className="lote-sair" aria-label="Sair da seleção" disabled={ocupado} onClick={() => setMarcados(null)}><X size={20} aria-hidden="true" /></button>
      </div>
      {erro && <p className="lote-aviso erro" role="alert">{erro}</p>}
      {resultado && !total && <p className={`lote-aviso${resultado.falhou ? " parcial" : ""}`} role="status"><span>{resultado.texto}</span>{resultado.volta && <BotaoAcao className="lote-desfazer" fazendo="Desfazendo..." trava={trava} onErro={comErro} fazer={() => aplicar(resultado.volta, true)}>Desfazer</BotaoAcao>}</p>}
      <div className="lote-acoes">
        <button type="button" className="lote-pagar" disabled={ocupado || !pendentes.length} onClick={() => { limpar(); setPergunta({ body: { action: "pagar", ids }, ...perguntaDoLote("pagar", { itens: escolhidos }, money) }); }}>{pendentes.length && pendentes.every((item) => item.type === "receita") ? "Marcar recebido" : "Marcar pago"}</button>
        <BotaoAcao className="lote-voltar" fazendo="Voltando..." trava={trava} disabled={pendentes.length === total} onErro={comErro} fazer={() => { limpar(); return aplicar({ action: "pendente", ids }); }}>Voltar para pendente</BotaoAcao>
        <BotaoAcao className="lote-excluir" fazendo="Contando..." trava={trava} disabled={!total} onErro={comErro} fazer={contar}>Excluir</BotaoAcao>
      </div>
    </section>, document.querySelector("main.finanflow-app"))}
    {pergunta && createPortal(<ConfirmationModal confirmation={pergunta} loading={ocupado} close={() => setPergunta(null)} confirm={confirmar} />, document.querySelector(".main-content"))}
  </>;
}
