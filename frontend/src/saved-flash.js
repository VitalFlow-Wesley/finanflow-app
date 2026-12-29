import { useSyncExternalStore } from "react";

// Confirmação de "✓ Salvo" por cerca de 1 segundo. Chave por botão ("transaction", "reserve"...), sem passar props.
const listeners = new Set();
let current = "";
let timer = 0;

export function flashSaved(key, ms = 1000) {
  current = key;
  listeners.forEach((listener) => listener());
  clearTimeout(timer);
  timer = setTimeout(() => { current = ""; listeners.forEach((listener) => listener()); }, ms);
}

export function useSaved(key) {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => current === key,
    () => false,
  );
}

// Estado do botão que salva: progresso enquanto trabalha, verde "Pronto" ao concluir (transicoes.css).
export const acao = (done, busy) => (done ? "done" : busy ? "working" : undefined);

// Espera curta para a pessoa ver o botão verde "Pronto" antes de a janela/formulário fechar.
export const pause = (ms = 900) => new Promise((resolve) => setTimeout(resolve, ms));
