// Ajuda quando o microfone é negado. O site NÃO consegue abrir as configurações do navegador:
// só explicamos o caminho, passo a passo, conforme o aparelho.

// "inapp" = navegador embutido de outro app (WhatsApp, Instagram, Facebook...), onde o microfone costuma ser bloqueado.
export function detectDevice(ua = "") {
  const text = String(ua);
  if (/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Messenger|musical_ly|TikTok|Snapchat|LinkedInApp|Twitter/i.test(text)) return "inapp";
  if (/iPhone|iPad|iPod/i.test(text)) return "ios";
  if (/Android/i.test(text)) return "android";
  return "outro";
}

export const DEVICES = [
  { id: "android", label: "Android (Chrome)" },
  { id: "ios", label: "iPhone (Safari)" },
];

export const HELP_STEPS = {
  android: [
    "Toque no cadeado ao lado do endereço do site, no alto da tela.",
    "Toque em Permissões.",
    "Toque em Microfone.",
    "Escolha Permitir.",
    "Volte para o FinanFlow e toque em “Já liberei, tentar de novo”.",
  ],
  ios: [
    "Toque em “aA” na barra de endereço, no Safari.",
    "Toque em Ajustes do site.",
    "Toque em Microfone.",
    "Escolha Permitir.",
    "Volte para o FinanFlow e toque em “Já liberei, tentar de novo”.",
  ],
};

// "No aplicativo": FinanFlow instalado na tela inicial (sem barra de endereço, logo sem cadeado). Passos pelos Ajustes do celular.
export const APP_STEPS = [
  "Abra os Ajustes do celular.",
  "Toque em Aplicativos.",
  "Toque em Chrome (ou em FinanFlow, se ele aparecer na lista).",
  "Toque em Permissões.",
  "Toque em Microfone.",
  "Escolha Permitir.",
  "Volte para o FinanFlow e toque em “Já liberei, tentar de novo”.",
];

export const MODES = [
  { id: "browser", label: "No navegador" },
  { id: "app", label: "No aplicativo" },
];

// Aberto como app instalado (tela inicial)? Então abre direto na aba "No aplicativo".
export function isInstalledApp(win = typeof window === "undefined" ? null : window) {
  try {
    if (!win) return false;
    if (win.navigator?.standalone === true) return true;
    return Boolean(win.matchMedia?.("(display-mode: standalone)")?.matches || win.matchMedia?.("(display-mode: fullscreen)")?.matches);
  } catch { return false; }
}

export function defaultMode(win) {
  return isInstalledApp(win) ? "app" : "browser";
}

export const IN_APP_WARNING = "Você parece estar dentro de outro app (como WhatsApp ou Instagram). Esses apps bloqueiam o microfone. Abra o FinanFlow no Chrome (Android) ou no Safari (iPhone) e tente de novo lá.";

// Qual guia mostrar primeiro: o do aparelho; em outro app ou desconhecido, Android por padrão.
export function defaultGuide(device) {
  return device === "ios" ? "ios" : "android";
}

// Estado do microfone segundo o navegador: "granted" | "denied" | "prompt" | null (sem suporte, ex.: Safari antigo).
export async function readMicPermission(nav = typeof navigator === "undefined" ? null : navigator) {
  try {
    if (!nav?.permissions?.query) return null;
    const status = await nav.permissions.query({ name: "microphone" });
    return status.state;
  } catch { return null; }
}
