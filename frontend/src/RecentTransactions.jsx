import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { Empty } from "./app-parts.jsx";
import { isAnyTransfer, money, moneyNegative } from "./app-shared.js";
import { comOlho } from "./brl.js";
import Simbolo from "./Simbolo.jsx";
import "./recentes.css";

export default function RecentTransactions({ transactions, setActiveMenu, selectedMonthKey, activeMode, hideValues }) {
  const recent = transactions
    .filter((item) => item.type !== "meta" && !isAnyTransfer(item) && String(item.date || "").slice(0, 7) === selectedMonthKey)
    .sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")) || String(right.date || "").localeCompare(String(left.date || "")))
    .slice(0, 5);
  return (
    <section className={`panel recent-panel ${recent.length <= 1 ? "is-sparse" : ""}`}>
      <div className="panel-head dashboard-panel-head">
        <h2>Lançamentos recentes</h2>
        {recent.length > 0 && <button type="button" className="text-action" onClick={() => setActiveMenu("Lançamentos")}>Ver tudo<ChevronRight size={15} aria-hidden="true" /></button>}
      </div>
      {recent.length ? (
        <div className="recent-list">
          {recent.map((item) => {
            const income = item.type === "receita";
            return (
              <article className={`recent-item ${item.type}`} key={item._id}>
                <Simbolo item={item} className="recent-icon" />
                <span className="recent-copy"><strong>{item.description}</strong><small>{activeMode === "couple" && <b>{item.responsibleName || "Casal"} • </b>}{item.category} • {item.status !== "pago" && "pendente • "}<span className="nw">{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(`${item.date}T12:00:00`)).replace(".", "")}</span></small></span>
                <span className="recent-amount"><span className={`recent-arrow ${income ? "in" : "out"}`} aria-hidden="true">{income ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}</span><strong className="recent-value">{comOlho(hideValues, income ? money : moneyNegative)(item.amount)}</strong></span>
              </article>
            );
          })}
        </div>
      ) : <Empty title="Nenhum lançamento recente" text="Suas receitas e despesas mais recentes aparecerão nesta lista." />}
    </section>
  );
}
