// Com o olho fechado, os valores do relatório também somem (o texto já vem pronto do servidor).
export const mascarar = (texto, esconder) => (esconder ? String(texto).replace(/R\$\s?-?[\d.]*\d(,\d+)?/g, "R$ ••••") : String(texto));
// Separa os valores negativos para pintar só eles: ["Saldo total: ", "R$ -10,00", "."]
export const separarNegativos = (texto) => String(texto).split(/(R\$\s?-[\d.]*\d(?:,\d+)?)/);
export const DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
export const FREQUENCIAS = [["diario", "Diário"], ["semanal", "Semanal"], ["mensal", "Mensal"]];
// Uma frase com o que vai acontecer, igual à regra do servidor: sempre o último período fechado.
export function resumoAgenda({ frequencias = {}, hora, diaSemana, diaMes }) {
  const partes = [];
  if (frequencias.diario) partes.push(`todo dia às ${hora}, sobre o dia anterior`);
  if (frequencias.semanal) partes.push(`${diaSemana === 0 || diaSemana === 6 ? "todo" : "toda"} ${DIAS_SEMANA[diaSemana].toLowerCase()} às ${hora}, sobre a última semana completa (segunda a domingo)`);
  if (frequencias.mensal) partes.push(`todo dia ${diaMes} às ${hora}, sobre o mês passado`);
  return partes.length ? `Chega ${partes.join("; ")}.` : "Escolha pelo menos uma frequência.";
}
export const fusoDoAparelho = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; } };
