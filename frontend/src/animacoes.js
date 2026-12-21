import "./animacoes.css";
import "./transicoes.css";
import "./topo-encolhe.css";

// Animações leves, só com IntersectionObserver e um ouvinte de rolagem passivo. Nada muda na lógica do app.
// Se a pessoa pediu "reduzir movimento" (ou o navegador não tem IntersectionObserver), nada é ligado.
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!reduced && "IntersectionObserver" in window) {
  const SELECTOR = ".main-content :is(.panel, .settings-card, .report-kpi, .transaction-group, .purchase-plan-card, .multi-account-card, .data-row)";
  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("ff-in");
      io.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

  const tag = () => {
    const vh = window.innerHeight;
    let index = 0;
    for (const el of document.querySelectorAll(SELECTOR)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.getBoundingClientRect().top < vh) continue; // já aparece: não anima, não pisca
      el.classList.add("ff-reveal");
      el.dataset.ffD = String((index++ % 3) + 1);
      io.observe(el);
    }
  };

  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; tag(); }); };
  new MutationObserver(schedule).observe(document.getElementById("root"), { childList: true, subtree: true });
  schedule();

  // menu preso: marca a página como rolada para o cabeçalho ganhar sombra
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; document.documentElement.classList.toggle("ff-stuck", window.scrollY > 8); });
  }, { passive: true });
}

// Topo do celular: encolhe e fica transparente ao rolar, volta ao normal no início da tela. Histerese (48/12 px) evita tremida na borda.
// Vale também com "reduzir movimento": só a transição é desligada (no CSS), o estado do topo continua.
{
  let mini = false, tick = false;
  const atualizar = () => {
    tick = false;
    const y = window.scrollY;
    const proximo = mini ? y > 12 : y > 48;
    if (proximo !== mini) { mini = proximo; document.documentElement.classList.toggle("ff-topo-mini", mini); }
  };
  window.addEventListener("scroll", () => { if (tick) return; tick = true; requestAnimationFrame(atualizar); }, { passive: true });
  atualizar();
}
