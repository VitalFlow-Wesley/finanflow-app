import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { money } from "./app-shared.js";
import "./agente.css";

// Importar extrato (OFX e CSV), lido pelas regras do servidor. Mostra tudo antes de salvar; duplicados vêm desmarcados.
const dataBr = (iso) => String(iso).split("-").reverse().join("/");
// Muito banco salva o arquivo em Windows-1252, não em UTF-8: sem isto o acento vira "�" e o cabeçalho não é reconhecido.
const lerTexto = (bytes) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); } };
export default function Extrato({ api, spaceId, onChanged }) {
  const [prev, setPrev] = useState(null), [linhas, setLinhas] = useState([]), [erro, setErro] = useState(""), [busy, setBusy] = useState(false), [fim, setFim] = useState(null), [nome, setNome] = useState("");
  const input = useRef(null);
  async function escolher(event) {
    const arq = event.target.files?.[0]; event.target.value = "";
    if (!arq) return;
    setErro(""); setFim(null); setPrev(null); setNome(arq.name);
    if (/\.pdf$/i.test(arq.name)) { setErro("PDF ainda não: vem numa próxima versão. Peça ao seu banco o arquivo OFX ou CSV."); return; }
    if (arq.size > 150_000) { setErro("O arquivo é grande demais. Envie um mês por vez."); return; }
    setBusy(true);
    try {
      const conteudo = lerTexto(await arq.arrayBuffer());
      const r = await api(`/api/spaces/${spaceId}/import/preview`, { method: "POST", body: JSON.stringify({ nome: arq.name, conteudo }) });
      setPrev(r); setLinhas(r.linhas.map((l) => ({ ...l, marcado: !l.duplicado })));
    } catch (e) { setErro(e.message); } finally { setBusy(false); }
  }
  const mudar = (id, campo, valor) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, [campo]: valor } : l)));
  const marcadas = linhas.filter((l) => l.marcado);
  const faltam = marcadas.filter((l) => !l.categoria).length;
  const liquido = marcadas.reduce((s, l) => s + l.valor, 0);
  async function salvar() {
    setBusy(true); setErro("");
    try {
      const r = await api(`/api/spaces/${spaceId}/import/confirm`, { method: "POST", body: JSON.stringify({ confirmado: true, linhas: marcadas.map(({ id, data, descricao, valor, categoria }) => ({ id, data, descricao, valor, categoria })) }) });
      setFim(r); setPrev(null); setLinhas([]); onChanged?.();
    } catch (e) { setErro(e.message); } finally { setBusy(false); }
  }
  return <section className="agt agt-extrato" aria-label="Importar extrato">
    <header className="agt-head"><div><h1>Importar <b>extrato</b></h1><p>Traga o extrato do banco (OFX ou CSV). Você confere tudo antes de salvar.</p></div></header>
    <div className="agt-card">
      <input ref={input} type="file" accept=".ofx,.qfx,.csv,.pdf,text/csv" hidden onChange={escolher} aria-label="Arquivo do extrato" />
      <div className="agt-botoes"><button type="button" className="agt-ok" disabled={busy} onClick={() => input.current?.click()}><FileUp size={18} aria-hidden="true" /> Escolher arquivo</button></div>
      <small>Formatos: OFX e CSV. PDF: em breve. Um mês por vez, até 300 lançamentos.</small>
      {busy && !prev && <span className="cg-mini cg-tarde" role="status" aria-label="Lendo o arquivo" />}
      {erro && <p className="agt-erro" role="alert">{erro}</p>}
      {fim && <p className="agt-ok-msg" role="status">✓ {fim.criados} lançamento(s) importado(s){fim.ignorados ? `; ${fim.ignorados} já existia(m)` : ""}.</p>}
    </div>
    {prev && <div className="agt-card">
      <h2>{nome}: {linhas.length} lançamentos</h2>
      {prev.cortado && <p className="agt-erro">O arquivo tem mais de {prev.limite} lançamentos; li só os primeiros. Envie um período menor para o resto.</p>}
      <ul className="agt-linhas">{linhas.map((l) => <li key={l.id} className={l.duplicado ? "dup" : ""}>
        <label className="agt-check"><input type="checkbox" checked={l.marcado} onChange={(e) => mudar(l.id, "marcado", e.target.checked)} aria-label={`Importar ${l.descricao}`} />
          <span className="agt-l-txt"><b>{l.descricao}</b><small>{dataBr(l.data)} · {l.tipo === "receita" ? "Receita" : "Despesa"}</small></span>
          <strong className={l.valor < 0 ? "neg" : "pos"}>{money(Math.abs(l.valor))}</strong></label>
        {l.duplicado && <small className="agt-dup">⚠ Duplicado? {l.duplicado}. Fica de fora; marque se quiser importar.</small>}
        {l.marcado && <label className="agt-cat">Categoria{!l.categoria && <em> (não reconheci, escolha)</em>}
          <select value={l.categoria || ""} onChange={(e) => mudar(l.id, "categoria", e.target.value || null)}>
            <option value="">Escolher…</option>
            {(l.tipo === "receita" ? prev.categorias.receita : prev.categorias.despesa).map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>}
      </li>)}</ul>
      <dl className="agt-saldo"><div><dt>Saldo antes</dt><dd>{money(prev.saldoAntes)}</dd></div><div><dt>Entra / sai</dt><dd>{liquido >= 0 ? "+" : "−"} {money(Math.abs(liquido))}</dd></div><div><dt>Saldo depois</dt><dd>{money(prev.saldoAntes + liquido)}</dd></div></dl>
      <div className="agt-botoes"><button type="button" className="agt-ok" disabled={busy || !marcadas.length || faltam > 0} data-acao={busy ? "working" : undefined} onClick={salvar}>{busy ? "Salvando..." : `Confirmar e importar ${marcadas.length}`}</button></div>
      {faltam > 0 && <small>Escolha a categoria de {faltam} lançamento(s) para continuar.</small>}
    </div>}
  </section>;
}
