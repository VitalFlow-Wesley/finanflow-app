// Abertura (Versão A). O desenho e o CSS ficam no index.html, para aparecer antes do código do app;
// aqui só se decide quando ela sai: depois do tempo mínimo e quando nenhuma tela de espera a segura.
export const MINIMO_MS = 1600; // não pisca quando tudo responde rápido
export const MINIMO_PARADO_MS = 600; // versão estática (prefers-reduced-motion)
export const DEMORA_MS = 6000; // servidor acordando: troca o texto
const FOLGA_MS = 50; // troca de uma espera por outra não solta a abertura
const SAIDA_MS = 350;

export function criaAbertura({ minimo = MINIMO_MS, passados, aoSair, aoDemorar }) {
  // ativa = o app ainda não teve nada para mostrar; depois disso só falta cumprir o tempo mínimo
  let esperas = 0, ativa = true, iniciada = false, minimoOk = false, folga = null, demora = null;
  const sai = () => { if (!ativa && minimoOk) { clearTimeout(demora); aoSair(); } };
  const avalia = () => {
    clearTimeout(folga);
    if (ativa && iniciada && !esperas) folga = setTimeout(() => { ativa = false; sai(); }, FOLGA_MS);
  };
  return {
    ativa: () => ativa,
    segurar() {
      let presa = true;
      esperas += 1;
      avalia();
      return () => { if (presa) { presa = false; esperas -= 1; avalia(); } };
    },
    iniciar() {
      const ja = passados();
      iniciada = true;
      avalia();
      setTimeout(() => { minimoOk = true; sai(); }, Math.max(0, minimo - ja));
      demora = setTimeout(aoDemorar, Math.max(0, DEMORA_MS - ja));
    },
  };
}

const parado = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const elemento = () => document.getElementById("abertura");

export const abertura = criaAbertura({
  minimo: typeof window !== "undefined" && parado() ? MINIMO_PARADO_MS : MINIMO_MS,
  // conta a partir do momento em que a abertura apareceu na tela, não do início do download
  passados: () => {
    const pintou = performance.getEntriesByName("first-contentful-paint")[0];
    return pintou ? performance.now() - pintou.startTime : 0;
  },
  aoDemorar: () => {
    const texto = elemento()?.querySelector(".ab-texto");
    if (!texto) return;
    const novo = texto.cloneNode(); // elemento novo refaz a entrada suave
    novo.style.animationDelay = "0s";
    novo.textContent = "Quase lá, acordando o servidor…";
    texto.replaceWith(novo);
  },
  aoSair: () => {
    const tela = elemento();
    if (!tela) return;
    tela.classList.add("ab-sai");
    setTimeout(() => tela.remove(), SAIDA_MS);
  },
});
