// Travas por plano: quem decide é o servidor (user.recursos, vindo de backend/src/planos.js); a tela só mostra o que está travado.
export const travado = (user, recurso) => user?.recursos?.[recurso] === false;
// Telas inteiras que dependem do plano. Relatórios fica de fora: o básico do mês é de todos.
export const TELAS = { Planejamento: "planejamento", Assistente: "assistente", "Importar extrato": "extrato", "Conectar assistente": "assistente" };
