import { ArrowDownLeft, ArrowUpRight, Briefcase, Car, CircleDollarSign, CreditCard, Fuel, Gamepad2, GraduationCap, Gift, HandCoins, HeartPulse, House, Landmark, PawPrint, ReceiptText, RotateCcw, ShoppingBag, ShoppingCart, TrendingUp, Tv, Users, Utensils, Wallet, Zap } from "lucide-react";
import { Empty } from "./app-parts.jsx";
import { isAnyTransfer, money, moneyNegative } from "./app-shared.js";
import "./recentes.css";

// Ícone e cor por categoria: cores reais, e só cai no genérico quando a categoria não tem ícone próprio.
const norm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const tone = (icon, fg, bg) => ({ icon, fg, bg });
const BY_CATEGORY = {
  salario: tone(Briefcase, "#15803D", "#DCFCE7"), "renda extra": tone(HandCoins, "#0F766E", "#CCFBF1"), beneficios: tone(Gift, "#0369A1", "#E0F2FE"),
  investimentos: tone(TrendingUp, "#6D28D9", "#EDE9FE"), reembolso: tone(RotateCcw, "#0E7490", "#CFFAFE"), presente: tone(Gift, "#BE185D", "#FCE7F3"),
  alimentacao: tone(ShoppingCart, "#C2410C", "#FFEDD5"), mercado: tone(ShoppingCart, "#C2410C", "#FFEDD5"), restaurante: tone(Utensils, "#B91C1C", "#FEE2E2"),
  moradia: tone(House, "#1D4ED8", "#DBEAFE"), aluguel: tone(House, "#1D4ED8", "#DBEAFE"),
  transporte: tone(Car, "#0F766E", "#CCFBF1"), combustivel: tone(Fuel, "#B45309", "#FEF3C7"), veiculo: tone(Car, "#0F766E", "#CCFBF1"),
  saude: tone(HeartPulse, "#BE123C", "#FFE4E6"), educacao: tone(GraduationCap, "#6D28D9", "#EDE9FE"), lazer: tone(Gamepad2, "#A21CAF", "#FAE8FF"),
  assinaturas: tone(Tv, "#7E22CE", "#F3E8FF"), compras: tone(ShoppingBag, "#B45309", "#FEF3C7"),
  servicos: tone(Zap, "#A16207", "#FEF9C3"), contas: tone(Zap, "#A16207", "#FEF9C3"), impostos: tone(Landmark, "#475569", "#E2E8F0"),
  pets: tone(PawPrint, "#92400E", "#FDE68A"), familia: tone(Users, "#0D9488", "#CCFBF1"),
  "cartao de credito": tone(CreditCard, "#4338CA", "#E0E7FF"), emprestimo: tone(HandCoins, "#475569", "#E2E8F0"), financiamento: tone(Landmark, "#475569", "#E2E8F0"),
};
const BY_TYPE = { receita: tone(Wallet, "#15803D", "#DCFCE7"), despesa: tone(ReceiptText, "#475569", "#E2E8F0"), divida: tone(ReceiptText, "#475569", "#E2E8F0") };
const GENERIC = tone(CircleDollarSign, "#475569", "#E2E8F0");
const toneOf = (item) => BY_CATEGORY[norm(item.category)] || BY_TYPE[item.type] || GENERIC;

export default function RecentTransactions({ transactions, setActiveMenu, selectedMonthKey, activeMode }) {
  const recent = transactions
    .filter((item) => item.type !== "meta" && !isAnyTransfer(item) && String(item.date || "").slice(0, 7) === selectedMonthKey)
    .sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")) || String(right.date || "").localeCompare(String(left.date || "")))
    .slice(0, 5);
  return (
    <section className={`panel recent-panel ${recent.length <= 1 ? "is-sparse" : ""}`}>
      <div className="panel-head dashboard-panel-head">
        <div><span className="eyebrow">Movimentações</span><h2>Lançamentos recentes</h2></div>
        {recent.length > 0 && <button type="button" className="text-action" onClick={() => setActiveMenu("Lançamentos")}>Ver todos</button>}
      </div>
      {recent.length ? (
        <div className="recent-list">
          {recent.map((item) => {
            const { icon: Icon, fg, bg } = toneOf(item);
            const income = item.type === "receita";
            return (
              <article className={`recent-item ${item.type}`} key={item._id}>
                <span className="recent-icon" style={{ "--ri-fg": fg, "--ri-bg": bg }}><Icon size={22} aria-hidden="true" /></span>
                <span className="recent-copy"><strong>{item.description}</strong><small>{activeMode === "couple" && <b>{item.responsibleName || "Casal"} · </b>}{item.category} · {item.status === "pago" ? income ? "recebido" : "pago" : "pendente"} · <span className="nw">{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(`${item.date}T12:00:00`)).replace(".", "")}</span></small></span>
                <span className="recent-amount"><span className={`recent-arrow ${income ? "in" : "out"}`} aria-hidden="true">{income ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}</span><strong className="recent-value">{income ? `+${money(item.amount)}` : moneyNegative(item.amount)}</strong></span>
              </article>
            );
          })}
          <div className="recent-summary"><span>{recent.length} {recent.length === 1 ? "movimentação" : "movimentações"} no período</span><strong>{money(recent.reduce((total, item) => total + (item.type === "receita" ? Number(item.amount || 0) : -Number(item.amount || 0)), 0))}</strong></div>
        </div>
      ) : <Empty title="Nenhum lançamento recente" text="Suas receitas e despesas mais recentes aparecerão nesta lista." />}
    </section>
  );
}
