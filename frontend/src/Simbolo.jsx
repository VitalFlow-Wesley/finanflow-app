import { Fragment } from "react";
import { ArrowLeftRight, Briefcase, Car, Coins, CreditCard, Fuel, Gamepad2, Gift, GraduationCap, HandCoins, HeartPulse, House, Landmark, PawPrint, PiggyBank, RotateCcw, Shapes, ShoppingBag, ShoppingCart, TrendingUp, Tv, Users, Utensils, Wallet, Zap } from "lucide-react";
import { isAnyTransfer } from "./app-shared.js";
import { lojaDe, normalizar } from "./lojas.js";
import "./simbolo.css";

// Símbolo do lançamento: primeiro a loja citada na descrição, depois a categoria.
const tom = (Icone, fg, bg) => ({ Icone, fg, bg });
const CATEGORIAS = {
  salario: tom(Briefcase, "#15803D", "#DCFCE7"), "renda extra": tom(HandCoins, "#0F766E", "#CCFBF1"), beneficios: tom(Gift, "#0369A1", "#E0F2FE"),
  investimentos: tom(TrendingUp, "#6D28D9", "#EDE9FE"), reembolso: tom(RotateCcw, "#0E7490", "#CFFAFE"), presente: tom(Gift, "#BE185D", "#FCE7F3"),
  alimentacao: tom(Utensils, "#C2410C", "#FFEDD5"), mercado: tom(ShoppingCart, "#15803D", "#DCFCE7"), restaurante: tom(Utensils, "#B91C1C", "#FEE2E2"),
  moradia: tom(House, "#1D4ED8", "#DBEAFE"), aluguel: tom(House, "#1D4ED8", "#DBEAFE"),
  transporte: tom(Car, "#0F766E", "#CCFBF1"), combustivel: tom(Fuel, "#B45309", "#FEF3C7"), veiculo: tom(Car, "#0F766E", "#CCFBF1"),
  saude: tom(HeartPulse, "#BE123C", "#FFE4E6"), educacao: tom(GraduationCap, "#6D28D9", "#EDE9FE"), lazer: tom(Gamepad2, "#A21CAF", "#FAE8FF"),
  assinaturas: tom(Tv, "#7E22CE", "#F3E8FF"), compras: tom(ShoppingBag, "#B45309", "#FEF3C7"),
  servicos: tom(Zap, "#A16207", "#FEF9C3"), contas: tom(Zap, "#A16207", "#FEF9C3"), impostos: tom(Landmark, "#9F1239", "#FFE4E6"),
  pets: tom(PawPrint, "#92400E", "#FDE68A"), familia: tom(Users, "#0D9488", "#CCFBF1"),
  "cartao de credito": tom(CreditCard, "#4338CA", "#E0E7FF"), emprestimo: tom(HandCoins, "#B45309", "#FEF3C7"), financiamento: tom(Landmark, "#0369A1", "#E0F2FE"),
};
// "Outras despesas", "Outro" e categoria criada pela pessoa: colorido também, nunca a notinha cinza.
const TIPOS = { receita: tom(Wallet, "#15803D", "#DCFCE7"), despesa: tom(Shapes, "#7C3AED", "#EDE9FE"), divida: tom(Coins, "#B91C1C", "#FEE2E2"), meta: tom(PiggyBank, "#8A6414", "#F5EFE0") };
const TRANSFERENCIA = tom(ArrowLeftRight, "#1B2A6B", "#E0E7FF");

// Desenhos nossos, simples, nas cores de cada loja: [fundo, cor do traço, desenho].
const sorriso = "M6 15.5c3.5 3 8.5 3 12 0";
const LOJAS = {
  shopee: ["#EE4D2D", "#fff", <><path d="M4 8h16l-1.2 12.5H5.2z" fill="#fff" /><path d="M8.5 8c0-6.5 7-6.5 7 0" /><path d="M14.3 11.7c-1.3-1.2-4.4-1-4.4.8 0 2 4.5 1.4 4.5 3.6 0 2-3.3 2.2-4.8.8" stroke="#EE4D2D" /></>],
  mercadolivre: ["#FFE600", "#2D3277", <><ellipse cx="12" cy="12" rx="10.5" ry="7.5" fill="#fff" /><path d="M2.5 9.5c3 1.2 5 .8 7-.3 1.7-.9 3-.6 4.5.6l4 3.6M21.5 9.5c-2.5 1-4.5.8-6.5 0M10 10.5c1 1.5 2.5 1.3 3.7.3M7 14l2 1.7 2 1 2 .3 2.5-1 2.3-2" /></>],
  amazon: ["#131A22", "#fff", <><path d="M8.5 6.5c1.5-2 6.5-2 6.5 1.5v6.5M15 9.5c-4 0-7 .6-7 3 0 3 5.5 2.7 7-.5" /><path d="M4 17.5c5 3.5 11 3.5 15.5.3M17 17l3 .3-.8 2.9" stroke="#FF9900" /></>],
  magalu: ["#0086FF", "#fff", <><path d="M5.5 14V5.5l6.5 6 6.5-6V14" /><path d="M5 18.5h4.5" stroke="#FFD500" /><path d="M9.8 18.5h4.4" stroke="#FF4F9A" /><path d="M14.5 18.5H19" stroke="#3DDC84" /></>],
  aliexpress: ["#E62E04", "#fff", <><path d="M4 7h16v13H4z" fill="#fff" /><path d="M4 7l2-3h12l2 3" /><path d="M8 11c.5 5 7.5 5 8 0" stroke="#E62E04" /></>],
  ifood: ["#EA1D2C", "#fff", <><path d="M8.5 6v4.5M15.5 6v4.5" strokeWidth="3.2" /><path d={sorriso} strokeWidth="2.6" /></>],
  uber: ["#000", "#fff", <path d="M6.5 5v8c0 7 11 7 11 0V5" strokeWidth="3" />],
  99: ["#FFDD00", "#111", <><circle cx="7" cy="9.5" r="3.5" /><path d="M10.5 9.5c0 4-1.5 6.5-4.5 7.5" /><circle cx="17" cy="9.5" r="3.5" /><path d="M20.5 9.5c0 4-1.5 6.5-4.5 7.5" /></>],
  rappi: ["#FF441F", "#fff", <path d="M3 10c1 6 7 6 9 1 2 5 8 5 9-1-2 2.5-6 2-9-1-3 3-7 3.5-9 1z" fill="#fff" />],
  shein: ["#111", "#fff", <path d="M17 7c-2-3-9.5-2.7-9.5 1.2 0 4.8 9.5 2.6 9.5 7.5 0 4.3-8 4.3-10 .8" strokeWidth="2.6" />],
  temu: ["#FB7701", "#fff", <path d="M5.5 6.5h13M12 6.5V19" strokeWidth="3.2" />],
  americanas: ["#E60014", "#fff", <><circle cx="11" cy="13" r="4.8" strokeWidth="2.8" /><path d="M16.5 7.5V18.5" strokeWidth="2.8" /></>],
  netflix: ["#111", "#E50914", <path d="M7.5 20V4l9 16V4" strokeWidth="3.2" />],
  spotify: ["#1DB954", "#fff", <path d="M4.5 8.5c5-1.7 10.5-1.2 15 1.3M5.5 12.7c4.3-1.3 8.7-.9 12.5 1.2M6.5 16.6c3.5-1 6.7-.7 9.7 1" strokeWidth="2.3" />],
};

export default function Simbolo({ item, className = "" }) {
  const fatura = item.type === "pagamento_fatura" || item.type === "fatura";
  const transferencia = !fatura && isAnyTransfer(item);
  const loja = transferencia || fatura ? "" : lojaDe(item.description);
  const categoria = fatura ? "cartao de credito" : normalizar(item.category);
  const { Icone, fg, bg } = transferencia ? TRANSFERENCIA : CATEGORIAS[categoria] || TIPOS[item.type] || TIPOS.despesa;
  const [fundo, traco, desenho] = LOJAS[loja] || [bg, fg];
  return <span className={`simbolo ${className}`} aria-hidden="true" data-simbolo={loja || (transferencia ? "transferencia" : categoria)} style={{ "--ri-fg": traco, "--ri-bg": fundo }}>
    {desenho ? <svg className="loja" viewBox="0 0 24 24" fill="none"><g stroke={traco} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{desenho}</g></svg> : <Icone />}
  </span>;
}

// Título com o símbolo ao lado, para as listas que não têm coluna própria de ícone.
export function TituloComSimbolo({ item, children }) {
  return <strong className="com-simbolo"><Simbolo item={item} /><span>{String(item.description || "").split("*").map((parte, i) => <Fragment key={i}>{i > 0 && <>*<wbr /></>}{parte}</Fragment>)}{children}</span></strong>;
}
