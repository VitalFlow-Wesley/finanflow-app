import { Sparkles } from "lucide-react";
import { EDUCACAO } from "./mentor-educacao.js";
import "./mentor.css";

// A parte aberta do mentor, para quem ainda não tem o plano: ensina, sem calcular nem dar veredito. Dívidas só para quem está no vermelho.
export default function MentorEducacao({ vermelho }) {
  return <section className="mentor-aulas" aria-label="Aprenda com o mentor">
    <h2>Aprenda com o mentor</h2>
    <p>Isto é aberto para todos. A conta com os seus números, que diz se dá ou não dá e monta o plano, faz parte do Plus e do Premium.</p>
    <div className="mentor-aulas-grade">{Object.entries(EDUCACAO).filter(([parte]) => parte !== "dividas" || vermelho).map(([parte, { titulo, pontos }]) => <article key={parte} className="mentor">
      <p className="mentor-selo"><Sparkles size={16} aria-hidden="true" />MENTOR · APRENDA</p>
      <h3>{titulo}</h3>
      <ul>{pontos.map((ponto) => <li key={ponto}>{ponto}</li>)}</ul>
    </article>)}</div>
  </section>;
}
