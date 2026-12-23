import test from "node:test";
import assert from "node:assert/strict";
import { changeForm, createTransactionForm, formSummary } from "./form-state.js";

test("atalho de receita abre o tipo e a categoria corretos", () => {
  assert.deepEqual(createTransactionForm("receita", "2026-06-20"), {
    type: "receita",
    description: "",
    amount: "",
    date: "2026-06-20",
    time: "",
    category: "Salário",
    paymentMethod: "Não informado",
    notes: "",
    status: "pendente",
    fundingSource: "cash",
    accountId: "",
    recurrence: "none",
    installmentCount: "1",
    origin: "manual",
  });
});

test("novo lançamento continua iniciando como despesa", () => {
  const form = createTransactionForm("despesa", "2026-06-20");
  assert.equal(form.type, "despesa");
  assert.equal(form.category, "");
});

test("despesa de hoje ou passada nasce paga; futura, dívida e receita nascem pendentes", () => {
  const status = (type, date) => createTransactionForm(type, date, "2026-12-22").status;
  assert.equal(status("despesa", "2026-12-22"), "pago");
  assert.equal(status("despesa", "2026-12-10"), "pago");
  assert.equal(status("despesa", "2026-12-23"), "pendente");
  assert.equal(status("divida", "2026-12-22"), "pendente");
  assert.equal(status("receita", "2026-12-22"), "pendente");
});

test("mudar data ou tipo refaz o status automático, mas respeita o que a pessoa escolheu", () => {
  const hoje = "2026-12-22";
  const form = createTransactionForm("despesa", hoje, hoje);
  assert.equal(changeForm(form, { date: "2027-01-10" }, hoje).status, "pendente");
  assert.equal(changeForm(changeForm(form, { date: "2027-01-10" }, hoje), { date: hoje }, hoje).status, "pago");
  assert.equal(changeForm(form, { type: "receita" }, hoje).status, "pendente");
  assert.equal(changeForm({ ...form, status: "pendente" }, { date: "2026-12-20" }, hoje).status, "pendente");
});

test("o resumo do Mais conta o que está escondido", () => {
  const hoje = "2026-12-22";
  const form = createTransactionForm("despesa", hoje, hoje);
  assert.equal(formSummary(form, hoje), "Despesa · hoje · paga");
  assert.equal(formSummary({ ...form, type: "receita", status: "pago" }, hoje), "Receita · hoje · recebida");
  assert.equal(formSummary({ ...form, date: "2027-01-10", status: "pendente", paymentMethod: "Pix", recurrence: "monthly" }, hoje), "Despesa · 10/01/2027 · pendente · Pix · todo mês");
  assert.equal(formSummary({ ...form, date: "", type: "divida", installmentCount: "3" }, hoje), "Dívida · sem data · paga · 3 parcelas");
});
