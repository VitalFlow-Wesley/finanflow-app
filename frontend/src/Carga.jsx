import { lazy, Suspense } from "react";
import { useCarregamento } from "./carregamento.js";
// Porta de entrada: só carrega o código dos esqueletos/spinner se a espera passar do atraso.
const Pecas = lazy(() => import("./Carregando.jsx"));
export function Carga({ ativo = true, tipo = "spinner", rotulo }) {
  const ver = useCarregamento(ativo);
  return ver ? <Suspense fallback={null}><Pecas tipo={tipo} rotulo={rotulo} /></Suspense> : null;
}
export { useCarregamento };
