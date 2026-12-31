import { ArrowLeft, Eye, PenLine, PlusCircle, Trash2 } from "lucide-react";
import AssistantAccess from "./AssistantAccess.jsx";
import "./agente.css";
import "./ajustes.css";

// "Conectar meu assistente": explica em palavras simples e reaproveita o gerador de chave (permissões, validade, revogar, registro).
export default function Conectar({ api, hasCouple, onVoltar }) {
  return <section className="agt agt-conectar aj" aria-label="Conectar meu assistente">
    <header className="agt-head agt-voltar"><button type="button" className="aj-back" onClick={onVoltar} aria-label="Voltar"><ArrowLeft size={22} aria-hidden="true" /></button><div><h1>Conectar meu <b>assistente</b></h1><p>Deixe um assistente seu, como o Javis, ajudar com suas finanças.</p></div></header>
    <div className="agt-card agt-explica">
      <h2>Como funciona</h2>
      <p>Você gera uma <strong>chave</strong>: uma senha só para o assistente. Ela aparece uma única vez; guarde no cofre dele. Com a chave, ele fala com o FinanFlow e faz só o que você permitir.</p>
      <ul>
        <li><Eye size={18} aria-hidden="true" /><span><b>Ler</b>: ver saldo, contas e lançamentos.</span></li>
        <li><PlusCircle size={18} aria-hidden="true" /><span><b>Lançar</b>: criar despesas e receitas.</span></li>
        <li><PenLine size={18} aria-hidden="true" /><span><b>Editar</b>: corrigir qualquer lançamento, inclusive os seus.</span></li>
        <li><Trash2 size={18} aria-hidden="true" /><span><b>Excluir</b>: mandar qualquer lançamento para a lixeira (dá para restaurar).</span></li>
      </ul>
      <p>Você escolhe a <strong>validade</strong>, pode <strong>revogar</strong> a qualquer momento e vê abaixo o <strong>registro de quem fez o quê</strong>.</p>
    </div>
    <AssistantAccess api={api} hasCouple={hasCouple} indisponivel={<div className="agt-card"><p>A conexão com assistentes ainda não está liberada para a sua conta. Quando for liberada, ela aparece aqui.</p></div>} />
  </section>;
}
