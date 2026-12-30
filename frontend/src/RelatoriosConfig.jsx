import { useCallback, useEffect, useState } from "react";
import { BellRing, CalendarDays, Check, FileText } from "lucide-react";
import { acao, flashSaved, useSaved } from "./saved-flash.js";
import { desligarAparelho, enviarTeste, estadoPush, ligarAparelho, pedirPermissao } from "./relatorio-push.js";
import { DIAS_SEMANA, FREQUENCIAS, HORAS, MINUTOS, fusoDoAparelho, resumoAgenda, trocarHora } from "./relatorio-texto.js";
import "./relatorio.css";

const AVISO = {
  servidor: "Por enquanto o relatório chega só aqui no app, no sininho. O aviso fora do app ainda não foi ligado; quando for, vai precisar do FinanFlow instalado na tela inicial e da sua permissão para notificações.",
  instalar: "Para receber o aviso fora do app, instale o FinanFlow na tela inicial, abra por lá e permita as notificações. Sem instalar, o relatório chega normalmente no sininho.",
  "sem-suporte": "Este aparelho não recebe avisos fora do app. O relatório chega normalmente no sininho.",
  negado: "As notificações estão bloqueadas neste aparelho. Para receber, libere o FinanFlow nas configurações do aparelho. O relatório continua chegando no sininho.",
  desligado: "Receba o resumo curto (entrou, saiu, saldo e o que vence) direto na notificação, sem precisar abrir o app. Tocou, abre o relatório.",
  ligado: "Este aparelho recebe o aviso com o resumo curto (entrou, saiu, saldo e o que vence) direto na notificação, sem precisar abrir o app.",
};

const Parte = ({ id, rotulo, valor, opcoes, onChange }) => <div><label htmlFor={id}>{rotulo}</label><select id={id} value={valor} onChange={(event) => onChange(event.target.value)}>{opcoes.map((opcao) => <option key={opcao}>{opcao}</option>)}</select></div>;

// Configurações → Relatórios inteligentes.
export default function RelatoriosConfig({ api, admin, isInstalled, onInstalar, abrirRelatorio }) {
  const [form, setForm] = useState(null);
  const [chave, setChave] = useState(null);
  const [push, setPush] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [teste, setTeste] = useState("");
  const [tipo, setTipo] = useState("diario");
  const salvo = useSaved("relatorios");
  const verPush = useCallback((pushKey) => estadoPush({ chave: pushKey, instalado: isInstalled }).then(setPush).catch(() => setPush("sem-suporte")), [isInstalled]);
  useEffect(() => {
    let vivo = true;
    api("/api/reports/settings").then(({ config, novo, pushKey }) => {
      if (!vivo) return;
      // Primeira vez: já vem com o diário escolhido, falta só ligar.
      setForm(novo ? { ...config, frequencias: { diario: true, semanal: false, mensal: false } } : config);
      setTipo(FREQUENCIAS.find(([nome]) => config.frequencias[nome])?.[0] || "diario");
      setChave(pushKey); verPush(pushKey);
    }).catch((error) => { if (vivo) setMensagem(error.message); });
    return () => { vivo = false; };
  }, [api, verPush]);
  if (!form) return <section className="aj-card"><p role="status">{mensagem || "Carregando..."}</p></section>;

  const mudar = (parte) => { setMensagem(""); setForm({ ...form, ...parte }); };
  const algumaFrequencia = FREQUENCIAS.some(([nome]) => form.frequencias[nome]);
  async function fazer(nome, acao) {
    setOcupado(nome); setMensagem(""); setTeste("");
    try { await acao(); } catch (error) { setMensagem(error.message); } finally { setOcupado(""); }
  }
  const gravar = async (dados) => setForm((await api("/api/reports/settings", { method: "PUT", body: JSON.stringify({ ...dados, fuso: fusoDoAparelho() }) })).config);
  const alternar = () => fazer("ligar", async () => {
    if (form.ativo) {
      await desligarAparelho(api).catch(() => undefined);
      setForm({ ...form, ...(await api("/api/reports/settings", { method: "PUT", body: JSON.stringify({ ativo: false }) })).config });
      setMensagem("Relatórios desligados. Os que já chegaram continuam no sininho.");
    } else {
      // O pedido de permissão vem primeiro, ainda dentro do toque da pessoa.
      const permissao = await pedirPermissao({ chave, instalado: isInstalled });
      await gravar({ ...form, frequencias: algumaFrequencia ? form.frequencias : { diario: true }, ativo: true });
      if (permissao === "granted") await ligarAparelho(api, chave).catch(() => false);
      setMensagem("Relatórios ligados.");
    }
    await verPush(chave);
  });
  const ligarAviso = () => fazer("push", async () => {
    if (await pedirPermissao({ chave, instalado: isInstalled }) === "granted" && !(await ligarAparelho(api, chave).catch(() => false))) setMensagem("Não foi possível ligar o aviso neste aparelho. O relatório continua chegando no sininho.");
    await verPush(chave);
  });
  // A resposta aparece ao lado do botão, não no topo da tela.
  const testarAviso = () => fazer("teste", async () => setTeste(await enviarTeste(api, fusoDoAparelho()).catch((error) => error.message)));

  return <>
    <section className="aj-card">
      <button type="button" role="switch" aria-checked={form.ativo} aria-label="Receber relatórios" className="rel-liga" disabled={Boolean(ocupado)} onClick={alternar}>
        <span><strong>Receber relatórios</strong><small>{ocupado === "ligar" ? "Salvando..." : form.ativo ? "Ligado" : "Desligado"}</small></span><span className={`aj-switch${form.ativo ? " is-on" : ""}`} aria-hidden="true"><i /></span>
      </button>
      <p>O FinanFlow fecha as contas sozinho e deixa o resumo no sininho: o que entrou, o que saiu, o que vem por aí. Tudo calculado com os seus lançamentos.</p>
      {mensagem && <small className="aj-note" role="status">{mensagem}</small>}
    </section>
    {form.ativo && <section className="aj-card">
      <h2 className="aj-card-title"><CalendarDays size={20} aria-hidden="true" />Quando chega</h2>
      <div className="rel-freq" role="group" aria-label="Frequência">{FREQUENCIAS.map(([nome, rotulo]) => <button type="button" key={nome} aria-pressed={form.frequencias[nome]} onClick={() => mudar({ frequencias: { ...form.frequencias, [nome]: !form.frequencias[nome] } })}>{rotulo}</button>)}</div>
      <div className="rel-campos">
        <div className="rel-hora" role="group" aria-label="Horário">
          <Parte id="rel-hora" rotulo="Hora" valor={form.hora.split(":")[0]} opcoes={HORAS} onChange={(hora) => mudar({ hora: trocarHora(form.hora, { hora }) })} />
          <span aria-hidden="true">:</span>
          <Parte id="rel-minuto" rotulo="Minuto" valor={form.hora.split(":")[1]} opcoes={MINUTOS} onChange={(minuto) => mudar({ hora: trocarHora(form.hora, { minuto }) })} />
        </div>
        {form.frequencias.semanal && <label className="aj-field">Dia da semana<select value={form.diaSemana} onChange={(event) => mudar({ diaSemana: Number(event.target.value) })}>{DIAS_SEMANA.map((dia, i) => <option key={dia} value={i}>{dia}</option>)}</select></label>}
        {form.frequencias.mensal && <label className="aj-field">Dia do mês<select value={form.diaMes} onChange={(event) => mudar({ diaMes: Number(event.target.value) })}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>}
      </div>
      <p>{form.hora ? resumoAgenda(form) : "Escolha um horário."}</p>
      <button type="button" className="aj-main" data-acao={acao(salvo, ocupado === "salvar")} disabled={Boolean(ocupado) || !algumaFrequencia || !form.hora} onClick={() => fazer("salvar", async () => { await gravar(form); flashSaved("relatorios"); })}>{salvo ? "✓ Pronto" : ocupado === "salvar" ? "Salvando..." : "Salvar"}</button>
    </section>}
    {form.ativo && push && <section className="aj-card">
      <h2 className="aj-card-title"><BellRing size={20} aria-hidden="true" />Aviso fora do app</h2>
      <p>{AVISO[push]}</p>
      {push === "instalar" && <button type="button" className="aj-outline" onClick={onInstalar}>Ver como instalar</button>}
      {push === "desligado" && <button type="button" className="aj-outline rel-ligar" disabled={Boolean(ocupado)} onClick={ligarAviso}>{ocupado === "push" ? "Ligando..." : "Ligar aviso neste aparelho"}</button>}
      {push === "ligado" && <p className="rel-ligado"><Check size={18} aria-hidden="true" />Ligado neste aparelho</p>}
      {admin && push === "ligado" && <button type="button" className="aj-outline" disabled={Boolean(ocupado)} onClick={testarAviso}>{ocupado === "teste" ? "Enviando..." : "Enviar aviso de teste"}</button>}
      {admin && push === "ligado" && teste && <small className="aj-note" role="status">{teste}</small>}
      {push === "ligado" && <button type="button" className="aj-outline rel-desligar" disabled={Boolean(ocupado)} onClick={() => fazer("push", async () => { await desligarAparelho(api); await verPush(chave); setMensagem("Aviso desligado neste aparelho."); })}>{ocupado === "push" ? "Desligando..." : "Desligar aviso neste aparelho"}</button>}
    </section>}
    <section className="aj-card">
      <h2 className="aj-card-title"><FileText size={20} aria-hidden="true" />Ver como fica</h2>
      <p>Gere um relatório agora, sem esperar o horário.</p>
      <label className="aj-field">Tipo de relatório<select value={tipo} onChange={(event) => setTipo(event.target.value)}><option value="diario">Diário (ontem)</option><option value="semanal">Semanal (última semana completa)</option><option value="mensal">Mensal (mês passado)</option></select></label>
      <button type="button" className="aj-outline" disabled={Boolean(ocupado)} onClick={() => fazer("gerar", async () => abrirRelatorio((await api("/api/reports/generate", { method: "POST", body: JSON.stringify({ tipo, fuso: fusoDoAparelho() }) })).relatorio.id))}>{ocupado === "gerar" ? "Gerando..." : "Gerar agora"}</button>
    </section>
  </>;
}
