import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { abertura } from "./abertura.js";
import "./styles.css";
import "./layout-fix.css";
import "./product-fix.css";
import "./green-wallet-theme.css";
import "./premium-redesign.css";
import "./accounts.css";
import "./assistant.css";
import "./feedback.css";
import "./repaginacao.css";
import "./identidade.css";
import "./vidro.css";
import "./contraste.css";
import "./escuro.css";
import "./inicio-modelo.css";
import { resolveBrand } from "./orion-tokens.js";

// ORION fica desligado por padrão. Prévia: abrir /?brand=orion (volta ao normal com /?brand=finanflow).
const BRAND_KEY = "finanflow_brand_preview";
function readStoredBrand() {
  try { return localStorage.getItem(BRAND_KEY); } catch { return null; }
}
import("./inicio-claro.css").then(() => import("./telas-claro.css")).then(() => import("./cartao-saldo.css")).then(() => import("./inicio-aprovado.css")); // Início claro: carrega em paralelo, não pesa no bundle inicial
const brand = resolveBrand({ envFlag: import.meta.env.VITE_ORION_BRAND, search: window.location.search, stored: readStoredBrand() });
try {
  const requested = new URLSearchParams(window.location.search).get("brand");
  if (requested === "orion") localStorage.setItem(BRAND_KEY, "orion");
  if (requested === "finanflow") localStorage.removeItem(BRAND_KEY);
} catch { /* armazenamento indisponível: a prévia vale só para esta página */ }
document.documentElement.dataset.brand = brand;
if (brand === "orion") {
  import("./orion-theme.css"); // só a prévia ORION carrega esta camada (tira peso do início)
  document.title = "ORION - Seu Assistente Pessoal";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#0B1F3A");
}

// Depois do App, para as telas de espera dele já terem segurado a abertura.
function Abertura() {
  useEffect(() => { abertura.iniciar(); }, []);
  return null;
}

function startApp() {
  createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
      <Abertura />
    </React.StrictMode>
  );
}

// O CSS do computador (≥1024px) vem num arquivo à parte: no celular ele nem é baixado e o orçamento de carga inicial não cresce.
// No computador ele carrega antes de desenhar a tela, para não piscar o layout antigo.
const desktopQuery = window.matchMedia("(min-width: 1024px)");
const loadDesktopStyle = () => import("./desktop-style.js").catch(() => undefined);
if (desktopQuery.matches) {
  loadDesktopStyle().then(startApp);
} else {
  startApp();
  desktopQuery.addEventListener("change", (event) => { if (event.matches) loadDesktopStyle(); });
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => undefined);
    import("./animacoes.js").catch(() => undefined);
  });
}
