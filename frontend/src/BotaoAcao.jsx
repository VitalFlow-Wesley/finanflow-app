import { useRef, useState } from "react";
import { acao, pause } from "./saved-flash.js";

// Botão que faz algo no servidor: mostra o progresso, o "✓ Pronto" e o erro, e ignora o segundo toque.
// `trava` ([travado, setTravado] da lista) trava os botões vizinhos enquanto este trabalha: se a tela se mexer, o segundo toque não aciona outro.
// `fazer` devolve false quando a pessoa desiste (nada a confirmar) e lança o erro quando falha.
export default function BotaoAcao({ fazer, fazendo = "Salvando...", pronto = "✓ Pronto", onErro, trava, disabled = false, children, ...resto }) {
  const [estado, setEstado] = useState("");
  const ocupado = useRef(false);
  async function tocar(event) {
    event.stopPropagation();
    if (ocupado.current) return;
    ocupado.current = true;
    setEstado("fazendo");
    trava?.[1](true);
    try {
      if (await fazer() === false) return;
      setEstado("pronto");
      await pause();
    } catch (error) {
      onErro?.(error.message || "Não foi possível concluir. Tente novamente.");
    } finally {
      ocupado.current = false;
      setEstado("");
      trava?.[1](false);
    }
  }
  return <button type="button" {...resto} data-acao={acao(estado === "pronto", estado === "fazendo")} disabled={disabled || Boolean(trava?.[0]) || estado !== ""} onClick={tocar}>{estado === "pronto" ? pronto : estado === "fazendo" ? fazendo : children}</button>;
}
