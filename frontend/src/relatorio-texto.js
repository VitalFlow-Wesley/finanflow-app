// Com o olho fechado, os valores do relatório também somem (o texto já vem pronto do servidor).
export const mascarar = (texto, esconder) => (esconder ? String(texto).replace(/R\$\s?-?[\d.]*\d(,\d+)?/g, "R$ ••••") : String(texto));
// Separa os valores negativos para pintar só eles: ["Saldo total: ", "R$ -10,00", "."]
export const separarNegativos = (texto) => String(texto).split(/(R\$\s?-[\d.]*\d(?:,\d+)?)/);
export const DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
export const FREQUENCIAS = [["diario", "Diário"], ["semanal", "Semanal"], ["mensal", "Mensal"]];
const doisDigitos = (total) => Array.from({ length: total }, (_, i) => String(i).padStart(2, "0"));
export const HORAS = doisDigitos(24), MINUTOS = doisDigitos(60);
export function trocarHora(atual, { hora, minuto }) {
  const [h, m] = String(atual || "00:00").split(":");
  return `${hora ?? h}:${minuto ?? m}`;
}
// Uma frase com o que vai acontecer, igual à regra do servidor: sempre o último período fechado.
export function resumoAgenda({ frequencias = {}, hora, diaSemana, diaMes }) {
  const partes = [];
  if (frequencias.diario) partes.push(`todo dia às ${hora}, sobre o dia anterior`);
  if (frequencias.semanal) partes.push(`${diaSemana === 0 || diaSemana === 6 ? "todo" : "toda"} ${DIAS_SEMANA[diaSemana].toLowerCase()} às ${hora}, sobre a última semana completa (segunda a domingo)`);
  if (frequencias.mensal) partes.push(`todo dia ${diaMes} às ${hora}, sobre o mês passado`);
  return partes.length ? `Chega ${partes.join("; ")}.` : "Escolha pelo menos uma frequência.";
}
export const fusoDoAparelho = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; } };
export const dataCurta = (iso) => String(iso).slice(0, 10).split("-").reverse().slice(0, 2).join("/");
export const dataHora = (valor) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(valor)).replace(",", " às");
// Relatório curto (sininho): só escolhe o que mostrar do relatório já guardado; nenhum valor é calculado aqui.
export function resumoCurto({ vazio, entrou, saiu, saldoPeriodo, saldoTotal, vencimentos, alertas }) {
  const saldo = saldoTotal !== null ? [["Saldo total", saldoTotal]] : vazio ? [] : [["Saldo do período", saldoPeriodo]];
  const vence = vencimentos.itens.find((v) => !v.receber) || vencimentos.itens[0] || null;
  const alerta = alertas.some((a) => a.tipo === "saldo") ? "O saldo não cobre as contas a pagar." : alertas.find((a) => a.tipo === "atraso")?.texto || "";
  return { linhas: [...(vazio ? [] : [["Entrou", entrou], ["Saiu", saiu]]), ...saldo], vence, outros: vence ? vencimentos.total - 1 : 0, alerta };
}
