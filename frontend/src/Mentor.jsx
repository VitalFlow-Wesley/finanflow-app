import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import BotaoAcao from "./BotaoAcao.jsx";
import MoneyInput from "./MoneyInput.jsx";
import { comOlho } from "./brl.js";
import { EDUCACAO } from "./mentor-educacao.js";
import { avisosDeLimite, ehReserva, lerPlano, planoDaMeta, planoDaReserva, planoDasDividas, proximoPasso, reais, somaMeses, valorParaQuitar } from "./mentor.js";
import "./mentor.css";

// Telas do mentor dentro do Planejamento. As contas ficam em mentor.js; aqui só se mostra e se confirma. Nada é salvo sem o toque em Confirmar.
const emReais = (esconder) => { const formato = comOlho(esconder); return (centavos) => formato(reais(centavos)); };
const mesAno = (chave) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(`${chave}-01T12:00:00`));
const meses = (n) => `${n} ${n === 1 ? "mês" : "meses"}`;
const decimal = (centavos) => (centavos > 0 ? (centavos / 100).toFixed(2) : "");
const centavos = (texto) => Math.round(Number(texto || 0) * 100);

export function Bloco({ selo, parte, escuro, children }) {
  return <section className={`mentor${escuro ? " mentor-escuro" : ""}`} aria-label={`Mentor: ${selo}`}>
    <p className="mentor-selo"><Sparkles size={16} aria-hidden="true" />MENTOR · {selo}</p>
    {children}
    <details className="mentor-licao"><summary>Entenda como pensar nisso</summary><ul>{EDUCACAO[parte].pontos.map((ponto) => <li key={ponto}>{ponto}</li>)}</ul></details>
  </section>;
}
const Conta = ({ linhas }) => <dl className="mentor-conta">{linhas.filter(Boolean).map(([rotulo, valor, forte]) => <div key={rotulo} className={forte ? "forte" : undefined}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}</dl>;
const Cortes = ({ cortes, m, titulo = "Onde cortar" }) => (cortes.length > 0 && <><p className="mentor-sub">{titulo}</p><ul className="mentor-cortes">{cortes.map((corte) => <li key={corte.nome}>{corte.nome}: de {m(corte.hoje)} para {m(corte.sugerido)} <b>(libera {m(corte.libera)})</b></li>)}</ul></>);
const SemDados = ({ r }) => <p>{r.falta.length === 2 ? "Lance suas receitas e despesas do mês para o mentor calcular." : `Faltam as ${r.falta[0]} deste mês. Lance para o mentor calcular.`}</p>;
const PrimeiroDividas = ({ r }) => <p>{r.ativas.length ? "Primeiro as dívidas: a sua sobra está reservada para o plano lá embaixo. Aceite o plano das dívidas, e o que restar volta para cá." : "Primeiro o saldo: ele está negativo, e a sua sobra vai para tirá-lo do vermelho. Depois ela volta para cá."}</p>;

// Mostra o que vai acontecer e só grava no segundo toque. `itens` e `fazer` ficam congelados na hora em que a pessoa abre a confirmação.
// `aoAbrir` avisa a tela enquanto a confirmação está aberta: ela não troca de lugar antes de a pessoa ver o "✓ Pronto" ou o erro.
function Aceitar({ rotulo = "Aceitar plano", itens, fazer, disabled, aoAbrir, children }) {
  const [pedido, setPedido] = useState(null), [erro, setErro] = useState("");
  const trava = useState(false); // salvando: o "Voltar" não pode receber o segundo toque de um toque duplo
  const caixa = useRef(null);
  useEffect(() => { if (pedido) caixa.current?.scrollIntoView({ block: "nearest" }); }, [pedido]);
  const fechar = () => { setPedido(null); aoAbrir?.(false); };
  if (!pedido) return <div className="mentor-botoes"><button type="button" className="mentor-sim" disabled={disabled} onClick={() => { setErro(""); setPedido({ itens, fazer }); aoAbrir?.(true); }}>{rotulo}</button>{children}</div>;
  return <div className="mentor-confirma" role="group" aria-label="Confirmar com o mentor" ref={caixa}>
    <strong>Confirme o que vai mudar</strong>
    <ul>{pedido.itens.map((item) => <li key={item}>{item}</li>)}</ul>
    {erro && <p className="form-error" role="alert">{erro}</p>}
    <div className="mentor-botoes">
      <BotaoAcao className="mentor-sim" trava={trava} onErro={setErro} fazer={async () => { setErro(""); await pedido.fazer(); window.setTimeout(fechar, 900); }}>Confirmar</BotaoAcao>
      <button type="button" disabled={trava[0]} onClick={fechar}>Voltar</button>
    </div>
  </div>;
}
const textoDosCortes = (cortes, m) => cortes.map((corte) => `Limite de ${corte.nome} passa a ${m(corte.sugerido)} por mês.`);
const Barra = ({ pct, rotulo }) => <div className="goal-bar" role="img" aria-label={`${pct}% ${rotulo}`}><i style={{ width: `${pct}%` }} /></div>;

// ===== 1. Metas e reservas =====
export function MentorMetas({ r, hideValues, currentUserId, onAceitar, onNovaMeta }) {
  const minhas = r.metas.filter((meta) => String(meta.createdBy || "") === String(currentUserId || ""));
  const metas = minhas.filter((meta) => !ehReserva(meta));
  const [aba, setAba] = useState(() => (metas.some((meta) => Number(meta.goalTarget) > Number(meta.amount)) ? "meta" : "reserva"));
  return <div className="mentor-metas">
    <div className="mentor-abas" role="group" aria-label="O que planejar">{[["meta", "Meta"], ["reserva", "Reserva"]].map(([id, nome]) => <button type="button" key={id} aria-pressed={aba === id} onClick={() => setAba(id)}>{nome}</button>)}</div>
    {aba === "meta" ? <PlanoMeta r={r} metas={metas} hideValues={hideValues} onAceitar={onAceitar} onNovaMeta={onNovaMeta} /> : <PlanoReserva r={r} minha={(meta) => minhas.includes(meta)} hideValues={hideValues} onAceitar={onAceitar} />}
  </div>;
}

function PlanoMeta({ r, metas, hideValues, onAceitar, onNovaMeta }) {
  const m = emReais(hideValues);
  const [escolhida, setEscolhida] = useState(""), [ajustando, setAjustando] = useState(false), [ate, setAte] = useState(""), [alvo, setAlvo] = useState(null), [confirmando, setConfirmando] = useState(false);
  const meta = metas.find((item) => String(item._id) === escolhida) || metas.find((item) => Number(item.goalTarget) > Number(item.amount)) || metas[0];
  const trocar = (id) => { setEscolhida(id); setAjustando(false); setAte(""); setAlvo(null); };
  if (!meta) return <Bloco selo="PLANO DA META" parte="meta"><p>Crie uma meta com nome e valor, e o mentor diz quanto guardar por mês e se cabe na sua sobra.</p><div className="mentor-botoes"><button type="button" className="mentor-sim" onClick={onNovaMeta}>Criar meta</button></div></Bloco>;
  const aceito = lerPlano(meta.notes), data = ate || (aceito && aceito.ate > r.hoje ? aceito.ate : somaMeses(r.hoje, 12));
  const valor = alvo === null ? centavos(meta.goalTarget) : centavos(alvo), guardado = centavos(meta.amount);
  const p = planoDaMeta(r, { id: meta._id, alvo: valor, guardado, ate: data });
  const mostraPlano = aceito && !ajustando && !confirmando && !["pronta", "sem-valor"].includes(p.estado);
  const campos = <div className="mentor-campos">
    <label>Valor da meta<MoneyInput value={alvo ?? decimal(valor)} onValue={setAlvo} /></label>
    <label>Até quando<select value={data} onChange={(event) => setAte(event.target.value)}>{Array.from({ length: 60 }, (_, i) => somaMeses(r.hoje, i + 1)).concat(data > somaMeses(r.hoje, 60) ? [data] : []).map((chave) => <option key={chave} value={chave}>{mesAno(chave)}</option>)}</select></label>
  </div>;
  const calculado = ["cabe", "aperta", "nao-chega", "sem-sobra"].includes(p.estado);
  return <Bloco selo="PLANO DA META" parte="meta">
    {metas.length > 1 && <label className="mentor-qual">Meta<select value={String(meta._id)} onChange={(event) => trocar(event.target.value)}>{metas.map((item) => <option key={item._id} value={String(item._id)}>{item.description}</option>)}</select></label>}
    {p.estado === "pronta" ? <p><strong>{meta.description}</strong> já está completa. Parabéns!</p>
      : p.estado === "sem-valor" ? <><p>Diga quanto custa <strong>{meta.description}</strong> para o mentor montar o plano.</p>{campos}</>
      : p.estado === "sem-dados" ? <SemDados r={r} />
      : p.estado === "dividas" ? <PrimeiroDividas r={r} />
      : mostraPlano ? <>
        <p className="mentor-frase"><strong>Plano aceito:</strong> guardar {m(aceito.porMes)} por mês em {meta.description}, até {mesAno(aceito.ate)}.</p>
        <Conta linhas={[["Falta guardar", m(p.falta)], p.precisa > aceito.porMes && ["Para chegar na data, agora seria por mês", m(p.precisa)]]} />
        <p>Quando guardar, toque em Editar na meta e some o valor separado.</p>
        <div className="mentor-botoes"><button type="button" onClick={() => setAjustando(true)}>Ajustar</button></div>
      </> : null}
    {calculado && !mostraPlano && <>
      <p className="mentor-frase">{p.estado === "cabe" ? <>Dá para ter <strong>{meta.description}</strong> em {mesAno(data)} guardando <strong>{m(p.porMes)} por mês</strong>.</>
        : p.estado === "aperta" ? <>Dá para ter <strong>{meta.description}</strong> em {mesAno(data)}, mas aperta <strong>{m(p.aperta)} por mês</strong>. Com estes cortes, cabe.</>
        : p.estado === "nao-chega" ? <>Até {mesAno(data)} não dá, nem com cortes. No ritmo possível, <strong>{meta.description}</strong> fica pronta em <strong>{mesAno(p.ate)}</strong>.</>
        : <>Hoje não há sobra livre para <strong>{meta.description}</strong>, nem com cortes. Primeiro é preciso aumentar a sobra do mês.</>}</p>
      <Conta linhas={[["Falta guardar", m(p.falta)], [`Por mês até ${mesAno(data)}`, m(p.precisa)], ["Sua sobra segura livre", m(p.livre)], p.aceitos > 0 && ["Cortes que você já aceitou", m(p.aceitos)], p.aperta > 0 && ["Aperta", m(p.aperta)], p.estado === "nao-chega" && ["Guardar por mês no plano possível", m(p.porMes), true], p.estado === "cabe" && ["Ainda fica livre", m(p.resta)]]} />
      <Cortes cortes={p.cortes} m={m} />
      {p.estado !== "cabe" && p.estado !== "sem-sobra" && <p>{p.semCortar ? `Sem cortar nada, fica pronta em ${mesAno(p.semCortar)}.` : "Sem cortar nada, não há sobra livre para esta meta."}</p>}
      {ajustando && campos}
      {p.estado === "sem-sobra" ? !ajustando && <div className="mentor-botoes"><button type="button" onClick={() => setAjustando(true)}>Ajustar</button></div>
        : <Aceitar key={String(meta._id)} aoAbrir={setConfirmando} itens={[`${meta.description}: guardar ${m(p.porMes)} por mês até ${mesAno(p.ate)}.`, ...textoDosCortes(p.cortes, m), "Nenhum dinheiro sai da conta agora."]} fazer={async () => { await onAceitar({ meta, alvo: valor, porMes: p.porMes, ate: p.ate, cortes: p.cortes }); setAjustando(false); setAte(""); setAlvo(null); }}>{!ajustando && <button type="button" onClick={() => setAjustando(true)}>Ajustar</button>}</Aceitar>}
    </>}
    {p.estado === "sem-valor" && valor > 0 && <SemDados r={r} />}
  </Bloco>;
}

function PlanoReserva({ r, minha, hideValues, onAceitar }) {
  const m = emReais(hideValues);
  const [alvo, setAlvo] = useState(null), [mensal, setMensal] = useState(null), [ajustando, setAjustando] = useState(false), [confirmando, setConfirmando] = useState(false);
  const campo = useRef(null);
  useEffect(() => { if (ajustando) campo.current?.querySelector("input")?.focus(); }, [ajustando]);
  const gravado = planoDaReserva(r), aceito = lerPlano(gravado.meta?.notes), alvoGravado = centavos(gravado.meta?.goalTarget);
  const p = planoDaReserva(r, { alvo: alvo === null ? alvoGravado : centavos(alvo), porMes: mensal === null ? aceito?.porMes : centavos(mensal) });
  const separar = Math.max(0, Math.min(p.porMes || 0, r.saldoLivre)); // só na primeira vez: a meta nasce com o primeiro valor guardado
  const mostraPlano = aceito && !ajustando && !confirmando && p.estado === "plano";
  const dele = p.meta && !minha(p.meta);
  return <Bloco selo="RESERVA DE EMERGÊNCIA" parte="reserva">
    {p.estado === "sem-essenciais" ? <p>Lance suas despesas essenciais do mês (moradia, mercado, transporte, saúde) para o mentor calcular a reserva.</p> : <>
      <p className="mentor-frase">{p.estado === "pronta" ? <>Sua reserva está <strong>completa</strong>. Parabéns!</> : mostraPlano ? <><strong>Plano aceito:</strong> guardar {m(aceito.porMes)} por mês, até {mesAno(aceito.ate)}.</> : <>Sugestão: <strong>{m(p.sugerido)}</strong>, que são 6 meses das suas despesas essenciais (referência para renda estável).</>}</p>
      <Conta linhas={[["Essenciais por mês", m(p.essenciais)], ["Já separado", m(p.guardado)], p.falta > 0 && ["Falta guardar", m(p.falta), true]]} />
      <p className="mentor-sub">Uma etapa de cada vez</p>
      <ul className="mentor-etapas">{p.etapas.map((etapa) => <li key={etapa.meses} className={p.etapa === etapa ? "atual" : undefined}><span>{meses(etapa.meses)}</span><span>{m(etapa.valor)}</span><Barra pct={etapa.pct} rotulo={`da etapa de ${meses(etapa.meses)}`} /><b>{etapa.pct}%</b></li>)}</ul>
      {p.estado === "sem-dados" && <SemDados r={r} />}
      {p.estado === "dividas" && <PrimeiroDividas r={r} />}
      {p.estado === "sem-sobra" && <p>Hoje não há sobra livre para a reserva, nem com cortes.{r.livrePara(p.meta?._id).prometido > 0 ? " Ela já está prometida a outros planos." : ""}</p>}
      {p.estado === "plano" && <>
        {!mostraPlano && <p>{p.mesesSemCorte ? <>Guardando a sobra de {m(p.disponivel)} por mês, chega em <strong>{meses(p.mesesSemCorte)}</strong>.</> : "Sem cortar nada, não há sobra livre para a reserva."}{p.mesesComCorte && p.mesesComCorte !== p.mesesSemCorte ? <> Com os cortes sugeridos (mais {m(p.liberavel)}), em <strong>{meses(p.mesesComCorte)}</strong>.</> : null}</p>}
        {(ajustando || (!hideValues && !mostraPlano)) && <div className="mentor-campos" ref={campo}>
          <label>Valor da reserva<MoneyInput value={alvo ?? decimal(p.alvo)} onValue={setAlvo} /></label>
          <label>Guardar por mês<MoneyInput value={mensal ?? decimal(p.porMes)} onValue={setMensal} /></label>
        </div>}
        {!mostraPlano && <>
          <p>Com {m(p.porMes)} por mês, fica pronta em <strong>{mesAno(p.ate)}</strong>.</p>
          <Cortes cortes={p.cortes} m={m} titulo="Para isso, corte aqui" />
          {p.excede > 0 && <p className="mentor-alerta">Esse valor passa em {m(p.excede)} do que a sua sobra e os cortes alcançam. Diminua o valor por mês.</p>}
          {dele ? <p>Esta reserva é da outra pessoa do casal: só quem criou pode mudar.</p> : !p.meta && !separar ? <p>Para começar, é preciso ter saldo livre agora. Assim que houver, aceite a sugestão aqui.</p> : null}
        </>}
        {mostraPlano || dele ? !dele && <div className="mentor-botoes"><button type="button" onClick={() => setAjustando(true)}>Ajustar</button></div>
          : <Aceitar aoAbrir={setConfirmando} rotulo={alvo === null && mensal === null ? "Aceitar sugestão" : "Aceitar plano"} disabled={p.excede > 0 || (!p.meta && !separar)} itens={[`Reserva de ${m(p.alvo)}: guardar ${m(p.porMes)} por mês até ${mesAno(p.ate)}.`, p.meta ? "Nenhum dinheiro sai da conta agora." : `Separar ${m(separar)} do seu saldo agora, para começar.`, ...textoDosCortes(p.cortes, m)]} fazer={async () => { await onAceitar({ meta: p.meta, nome: "Reserva de emergência", alvo: p.alvo, porMes: p.porMes, ate: p.ate, cortes: p.cortes, separar }); setAjustando(false); setAlvo(null); setMensal(null); }}>{!ajustando && <button type="button" onClick={() => setAjustando(true)}>Ajustar</button>}</Aceitar>}
      </>}
    </>}
  </Bloco>;
}

// ===== 2. Posso comprar? =====
export const VEREDITOS = { da: "Dá", aperta: "Dá, mas aperta", nao: "Agora não" };
export function MentorCompra({ r, v, parcelas, hideValues, onGuardar, onComprar, onFechar }) {
  const m = emReais(hideValues);
  if (!v.veredito) return <Bloco selo="POSSO COMPRAR?" parte="comprar" escuro><SemDados r={r} /><div className="mentor-botoes"><button type="button" onClick={onFechar}>Agora não</button></div></Bloco>;
  const porque = {
    folga: `A parcela de ${m(v.parcela)} cabe na sua sobra livre, com folga.`,
    metade: `A parcela de ${m(v.parcela)} cabe, mas leva mais da metade da sua sobra livre.`,
    meses: `A parcela de ${m(v.parcela)} cabe neste mês, mas aperta nos próximos pelo que já está lançado.`,
    saldo: "À vista não cabe na sobra de um mês, mas cabe no dinheiro livre que você já tem no saldo.",
    sobra: `A parcela de ${m(v.parcela)} passa ${m(v.passa)} da sua sobra livre.`,
    caixa: `Faltariam ${m(v.faltaCaixa)} no saldo para pagar as contas do mês e a primeira parcela.`,
    dividas: r.ativas.length ? "Você tem dívida ativa, e a sua sobra vai para ela primeiro." : "Seu saldo está negativo, e a sua sobra vai para ele primeiro.",
  }[v.motivo];
  return <Bloco selo={VEREDITOS[v.veredito].toUpperCase()} parte="comprar" escuro>
    <p className="mentor-frase">{porque}</p>
    <Conta linhas={[[parcelas > 1 ? "Parcela por mês" : "Valor à vista", m(v.parcela)], ["Sobra segura livre", m(v.livre)], v.motivo !== "dividas" && ["Para a reserva e as metas iria", `de ${m(v.livre)} para ${m(v.depois)}`, true]]} />
    {v.guardar ? <p>Para comprar sem dívida nova: guarde <strong>{m(v.guardar.porMes)} por mês</strong> e pague à vista em <strong>{meses(v.guardar.meses)}</strong> ({mesAno(v.guardar.ate)}). Ainda ficam {m(v.guardar.reserva)} por mês para a reserva.</p> : <p>Hoje não há sobra livre para guardar para esta compra.</p>}
    <div className="mentor-botoes">
      {v.guardar && <button type="button" className="mentor-sim" onClick={onGuardar}>Guardar pra comprar</button>}
      <button type="button" onClick={onComprar}>Comprar mesmo assim</button>
      <button type="button" onClick={onFechar}>Agora não</button>
    </div>
  </Bloco>;
}

// ===== 3. Limites por categoria =====
export function MentorLimites({ r, hideValues, onLimites, onAjustar }) {
  const m = emReais(hideValues), avisos = avisosDeLimite(r), [congelados, setCongelados] = useState(null), cortes = congelados || r.cortes, total = cortes.reduce((valor, corte) => valor + corte.libera, 0);
  return <>
    {avisos.map((aviso) => <section key={aviso.nome} className={`mentor mentor-aviso${aviso.passou ? " passou" : ""}`} aria-label={`Mentor: aviso de ${aviso.nome}`}>
      <p className="mentor-selo"><Sparkles size={16} aria-hidden="true" />MENTOR · {aviso.passou ? "PASSOU DO LIMITE" : "PERTO DO LIMITE"}</p>
      <p className="mentor-frase">{aviso.passou ? <><strong>{aviso.nome}</strong> passou {m(aviso.passou)} do limite. Para a reserva do mês ficar inteira, segure {m(aviso.passou)} em outros gastos até {aviso.ultimoDia}.</>
        : aviso.resta ? <><strong>{aviso.nome}</strong> já usou {aviso.pct}% do limite. Gaste no máximo {m(aviso.resta)} até {aviso.ultimoDia} para a reserva do mês ficar inteira.</>
        : <><strong>{aviso.nome}</strong> chegou no limite. Segure novos gastos até {aviso.ultimoDia} para a reserva do mês ficar inteira.</>}</p>
      <div className="mentor-botoes"><button type="button" onClick={() => onAjustar(aviso)}>Ajustar limite</button></div>
    </section>)}
    <Bloco selo="LIMITES SUGERIDOS" parte="limites">
      {cortes.length ? <>
        <p>Pelo que você gasta por mês em categorias não essenciais{r.mesesUsados ? ` (média de ${meses(r.mesesUsados)})` : " (neste mês)"}:</p>
        <ul className="mentor-limites">{cortes.map((corte) => <li key={corte.nome}><strong>{corte.nome}</strong><span>hoje {m(corte.hoje)}/mês, limite sugerido {m(corte.sugerido)}</span><Barra pct={Math.round((corte.sugerido / corte.hoje) * 100)} rotulo="do gasto de hoje" /><b>libera {m(corte.libera)}</b></li>)}</ul>
        <Conta linhas={[["Total liberado por mês", m(total), true]]} />
        <p>É daqui que saem os cortes dos outros planos: o mesmo valor, contado uma vez só.</p>
        <Aceitar rotulo="Aceitar limites" aoAbrir={(aberta) => setCongelados(aberta ? r.cortes : null)} itens={textoDosCortes(cortes, m)} fazer={() => onLimites(cortes)}><button type="button" onClick={() => onAjustar({ nome: cortes[0].nome, limite: cortes[0].sugerido })}>Ajustar valor</button></Aceitar>
      </> : <p>{r.aceitos > 0 ? "Seus limites já cobrem os cortes que o mentor sugeriria." : r.suficiente ? "Nenhum gasto não essencial grande o bastante para cortar agora." : "Lance suas despesas do mês por categoria para o mentor sugerir limites."}</p>}
    </Bloco>
  </>;
}

// ===== 4. Resumo do mês =====
export function MentorResumo({ r, hideValues, irPara }) {
  const m = emReais(hideValues), passo = proximoPasso(r);
  const frase = {
    "sem-dados": null,
    dividas: passo.aceito ? <>Próximo passo: pagar <strong>{m(passo.valor)}</strong> do seu plano das dívidas neste mês.</> : passo.valor ? <>Próximo passo: usar a sobra de <strong>{m(passo.valor)}</strong> nas dívidas. Reserva e metas vêm depois.</> : <>Próximo passo: olhar as dívidas. Neste mês ainda não há sobra para elas.</>,
    saldo: passo.valor ? <>Próximo passo: usar a sobra de <strong>{m(passo.valor)}</strong> para tirar o saldo do negativo.</> : <>Seu saldo está negativo e não há sobra neste mês. Comece pelos cortes em Limites por categoria.</>,
    "sem-sobra": <>As despesas passam <strong>{m(passo.valor)}</strong> das receitas. Comece pelos cortes em Limites por categoria.</>,
    reserva: passo.aceito ? <>Próximo passo: separar <strong>{m(passo.valor)}</strong> na reserva, como no seu plano.</> : <>Próximo passo: levar a sobra de <strong>{m(passo.valor)}</strong> para a reserva de emergência.</>,
    prometida: <>A sobra de <strong>{m(passo.valor)}</strong> já está toda nos planos que você aceitou.</>,
    metas: <>Reserva completa. Próximo passo: levar a sobra livre de <strong>{m(passo.valor)}</strong> para as suas metas.</>,
  }[passo.passo];
  const destino = passo.passo === "dividas" ? ["#plano-dividas", "Ver o plano das dívidas"] : ["reserva", "metas"].includes(passo.passo) ? ["#metas-reservas", "Ver o plano"] : ["saldo", "sem-sobra"].includes(passo.passo) ? [".category-limits", "Ver os cortes"] : null;
  return <Bloco selo="RESUMO DO MÊS" parte="resumo">
    {!r.suficiente ? <SemDados r={r} /> : <>
      <Conta linhas={[["Receitas", m(r.atual.receitas)], ["Essenciais", m(r.atual.essenciais)], ["Outros gastos", m(r.atual.outros)], ["Sobra segura", m(r.segura), true]]} />
      <p className="mentor-nota">{r.mesesUsados ? `A sobra segura é a menor entre a deste mês e a média de ${meses(r.mesesUsados)} anterior${r.mesesUsados > 1 ? "es" : ""}.` : "A sobra segura é a deste mês, pelo que já está lançado."}{r.ativas.length ? " Parcelas de dívida ficam fora desta conta." : ""}</p>
      <p className="mentor-frase">{frase}</p>
      {destino && <div className="mentor-botoes"><button type="button" onClick={() => irPara(destino[0])}>{destino[1]}</button></div>}
    </>}
  </Bloco>;
}

// ===== 5. Sair das dívidas (só no vermelho; quem decide é o Planejamento) =====
export function MentorDividas({ r, hideValues, busy, adicionar, onAceitar }) {
  const m = emReais(hideValues);
  const [valor, setValor] = useState(null), [prazo, setPrazo] = useState(null), [ajustando, setAjustando] = useState(false), [confirmando, setConfirmando] = useState(false);
  const campo = useRef(null);
  useEffect(() => { if (ajustando) campo.current?.querySelector("input")?.focus(); }, [ajustando]);
  const aceito = r.aceitoDividas, p = planoDasDividas(r, valor === null ? aceito || 0 : centavos(valor)), temDivida = p.fila.length > 0;
  const mostraPlano = aceito !== null && !ajustando && !confirmando;
  const mudarPrazo = (texto) => { setPrazo(texto); const n = Math.floor(Number(texto)); if (n >= 1 && n <= 600) setValor(decimal(valorParaQuitar(p.fila, n))); };
  return <Bloco selo="SAIR DO VERMELHO" parte="dividas">
    {r.saldo < 0 && <p className="mentor-frase">Seu saldo está em <strong>{m(r.saldo)}</strong>.</p>}
    {temDivida && <Conta linhas={[["Total em dívidas", m(p.total), true], ["Dívidas ativas", p.fila.length], ["Em atraso", p.atrasadas]]} />}
    {!r.suficiente ? <SemDados r={r} /> : !p.valor ? <p>Hoje não há sobra nem corte possível para montar o plano. Negociar juros e parcelas é o melhor primeiro passo.</p> : <>
      <p className="mentor-frase">{mostraPlano ? <strong>Plano aceito: </strong> : null}{temDivida ? <>Pagando <strong>{m(p.valor)} por mês</strong>, {p.meses ? <>você quita tudo em <strong>{meses(p.meses)}</strong> ({mesAno(p.ate)}).</> : "os juros crescem mais que o pagamento: sem previsão de quitação."}</> : <>Com <strong>{m(p.valor)} por mês</strong>, o saldo volta para o azul em <strong>{meses(p.meses)}</strong>.</>}</p>
      {!mostraPlano && <><Conta linhas={[["Sobra do mês antes das dívidas", m(p.sobra)], p.liberado > 0 && ["Cortes sugeridos", m(p.liberado)]]} /><Cortes cortes={p.cortes} m={m} /></>}
      {p.semJuros > 0 && <p className="mentor-nota">Previsão provisória: {p.semJuros === 1 ? "há 1 dívida" : `há ${p.semJuros} dívidas`} sem juros informados.</p>}
    </>}
    {temDivida && <><p className="mentor-sub">Ordem de ataque, da mais cara para a menor</p><ol className="mentor-fila">{p.fila.map((divida) => <li key={divida.id}><strong>{divida.name}</strong><span>{divida.interestRateMonthly == null ? "juros não informados" : `${String(divida.interestRateMonthly).replace(".", ",")}% ao mês`}{divida.isOverdue ? " · em atraso" : ""}</span><b>{m(divida.currentBalance)}</b></li>)}</ol></>}
    {temDivida && r.suficiente && (ajustando || (!hideValues && !mostraPlano)) && <div className="mentor-campos" ref={campo}>
      <label>Valor por mês<MoneyInput value={valor ?? decimal(p.valor)} onValue={(texto) => { setValor(texto); setPrazo(null); }} /></label>
      <label>Quitar em (meses)<input type="number" inputMode="numeric" min="1" max="600" value={prazo ?? p.meses ?? ""} onChange={(event) => mudarPrazo(event.target.value)} /></label>
    </div>}
    {p.excede > 0 && !mostraPlano && <p className="mentor-alerta">Esse valor passa em {m(p.excede)} do que a sua sobra e os cortes alcançam. Você pode aceitar, mas confira se consegue pagar.</p>}
    {p.abaixoDosMinimos && <p className="mentor-alerta">O valor não cobre as parcelas mínimas, que somam {m(p.minimos)} por mês.</p>}
    {temDivida && r.suficiente && !mostraPlano && p.valor > 0 ? <Aceitar disabled={busy} aoAbrir={setConfirmando} itens={[`Pagar ${m(p.valor)} por mês nas dívidas${p.ate ? `, com previsão de quitar em ${mesAno(p.ate)}` : ""}.`, ...textoDosCortes(p.cortes, m), "Nenhum pagamento é feito agora: ele continua sendo lançado por você."]} fazer={async () => { await onAceitar(p); setAjustando(false); setValor(null); setPrazo(null); }}>{!ajustando && <button type="button" onClick={() => setAjustando(true)}>Ajustar valor</button>}</Aceitar>
      : mostraPlano && <div className="mentor-botoes"><button type="button" onClick={() => setAjustando(true)}>Ajustar valor</button></div>}
    <div className="mentor-botoes"><button type="button" disabled={busy} onClick={adicionar}>+ Adicionar dívida que falta</button></div>
  </Bloco>;
}
