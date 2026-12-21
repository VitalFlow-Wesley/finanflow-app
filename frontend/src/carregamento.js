// Regra de carregamento do FinanFlow: nada quando carrega rápido; depois do atraso, esqueleto (formato conhecido) ou spinner (resultado só depois).
import { useEffect, useRef, useState } from "react";

export const ATRASO_MS = 1000; // antes disso, nenhum carregamento aparece
export const MINIMO_MS = 500; // depois de aparecer, fica pelo menos isto (não pisca de volta)

// Controle puro (testável sem tela): set(true/false) diz se ainda está carregando; visivel() diz se já pode mostrar.
export function criaControle({ atraso = ATRASO_MS, minimo = MINIMO_MS, agora = () => Date.now(), onChange = () => {} } = {}) {
  let visivel = false, desde = 0, timer = null;
  const limpa = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const muda = (valor) => { if (visivel !== valor) { visivel = valor; onChange(valor); } };
  return {
    visivel: () => visivel,
    set(ativo) {
      limpa();
      if (ativo) {
        if (!visivel) timer = setTimeout(() => { timer = null; desde = agora(); muda(true); }, atraso);
      } else if (visivel) {
        const resta = minimo - (agora() - desde);
        if (resta <= 0) muda(false); else timer = setTimeout(() => { timer = null; muda(false); }, resta);
      }
    },
    fim: limpa,
  };
}

export function useCarregamento(ativo, opcoes) {
  const [visivel, setVisivel] = useState(false);
  const ref = useRef(null);
  if (!ref.current) ref.current = criaControle({ ...opcoes, onChange: setVisivel });
  useEffect(() => { ref.current.set(Boolean(ativo)); }, [ativo]);
  useEffect(() => () => ref.current.fim(), []);
  return visivel;
}
