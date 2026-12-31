import { lazy, Suspense, useEffect, useState } from "react";
import { Check, LockKeyhole } from "lucide-react";
import BotaoAcao from "./BotaoAcao.jsx";
import { money } from "./app-shared.js";
import "./bloqueio.css";

const AssistantAccess = lazy(() => import("./AssistantAccess.jsx"));

const TEXTOS = {
  relatorios: { titulo: "Relatórios completos e exportação", texto: "Compare períodos, veja a evolução das suas contas, receba o fechamento automático e baixe em planilha ou PDF.", guardado: "O relatório básico do mês continua liberado para você." },
  planejamento: { titulo: "Planejamento", texto: "Metas e reservas, “Posso comprar?”, planos de compra, limites por categoria e plano de dívidas.", guardado: "Nada foi apagado: o que você já planejou volta inteiro quando o plano for liberado." },
  assistente: { titulo: "Assistente", texto: "Lance e consulte conversando, e conecte um assistente seu com uma chave.", guardado: "Você continua lançando normalmente em Lançamentos." },
  extrato: { titulo: "Importar extrato", texto: "Traga o extrato do banco (OFX ou CSV) e lance tudo de uma vez, com categoria sugerida.", guardado: "Você continua lançando normalmente em Lançamentos." },
  cartoes: { titulo: "Vários cartões", texto: "Tenha mais de um cartão de crédito, cada um com a própria fatura, limite e vencimento.", guardado: "O plano Gratuito tem 1 cartão ativo. Os cartões que você já tem continuam funcionando: ver, comprar, pagar, arquivar e excluir nunca travam." },
  multiconta: { titulo: "Mais de uma conta", texto: "Separe seu dinheiro por banco e veja o saldo de cada conta.", guardado: "O plano Gratuito cria 1 conta. As contas que você já tem continuam funcionando, com todos os lançamentos." },
};
const NOMES = { FREE: "Gratuito", PLUS: "Plus", PREMIUM: "Premium" };

// Tela (ou cartão) de recurso travado: diz o que é, em quais planos está e o que fazer agora. Os preços vêm da Administração; se não vierem, ficam de fora.
export default function Bloqueio({ api, user, recurso, onPedir, onUser, onInicio, metas = [], onDevolver, titulo: Titulo = "h2" }) {
  const [precos, setPrecos] = useState({});
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    let vivo = true;
    api("/api/plans").then((data) => { if (vivo) setPrecos(Object.fromEntries((data.plans || []).map((plano) => [plano.code, Number(plano.price)]))); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);
  const { titulo, texto, guardado } = TEXTOS[recurso];
  async function conferir() {
    setAviso("");
    const { user: atual } = await api("/api/me");
    if (atual?.recursos?.[recurso]) { window.setTimeout(() => onUser(atual), 900); return true; }
    setAviso(`Seu plano atual é o ${NOMES[atual?.planCode] || "Gratuito"}, e ele ainda não inclui este recurso. Se você já pediu a mudança, aguarde a nossa equipe liberar.`);
    return false;
  }
  return <section className="bloqueio" aria-label={`${titulo}: recurso dos planos Plus e Premium`}>
    <span className="bloqueio-cadeado" aria-hidden="true"><LockKeyhole size={24} /></span>
    <Titulo className="bloqueio-titulo">{titulo}</Titulo>
    <p className="bloqueio-selo">Disponível nos planos Plus e Premium</p>
    <p>{texto}</p>
    <p className="bloqueio-guardado"><Check size={16} aria-hidden="true" /><span>{guardado}</span></p>
    <div className="bloqueio-planos">
      {["PLUS", "PREMIUM"].map((code) => <button type="button" key={code} className={code === "PLUS" ? "bloqueio-principal" : "bloqueio-outro"} onClick={() => onPedir(NOMES[code])}>
        <strong>Quero o {NOMES[code]}</strong>{precos[code] > 0 && <small>{money(precos[code])}/mês</small>}
      </button>)}
    </div>
    <p className="bloqueio-nota">O botão abre um pedido para a nossa equipe, que libera o plano na sua conta. O aplicativo não cobra nada automaticamente.</p>
    <BotaoAcao className="bloqueio-link" fazendo="Conferindo..." pronto="✓ Liberado" fazer={conferir} onErro={setAviso}>Já tenho o plano: atualizar</BotaoAcao>
    {aviso && <p className="bloqueio-aviso" role="status">{aviso}</p>}
    {onInicio && <button type="button" className="bloqueio-link" onClick={onInicio}>Voltar ao Início</button>}
    {metas.length > 0 && <div className="bloqueio-metas">
      <h3>Dinheiro separado em metas</h3>
      <p>Continua sendo seu. Se precisar dele, devolva ao saldo.</p>
      <ul>{metas.map((meta) => <li key={meta._id}><span><strong>{meta.description || "Objetivo"}</strong><small>{money(meta.amount)}</small></span><button type="button" onClick={() => onDevolver(meta)}>Devolver ao saldo</button></li>)}</ul>
    </div>}
    {recurso === "assistente" && user && <Suspense fallback={null}><AssistantAccess api={api} soRevogar /></Suspense>}
  </section>;
}
