import test from "node:test";
import assert from "node:assert/strict";
import { criaAbertura, MINIMO_MS, DEMORA_MS } from "./abertura.js";

function cenario(t, opcoes = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const eventos = [];
  const abertura = criaAbertura({ passados: () => 0, aoSair: () => eventos.push("sair"), aoDemorar: () => eventos.push("demora"), ...opcoes });
  return { abertura, eventos, passa: (ms) => { for (let i = 0; i < ms; i += 1) t.mock.timers.tick(1); } };
}

test("resposta rápida: a abertura ainda cumpre o tempo mínimo", (t) => {
  const { abertura, eventos, passa } = cenario(t);
  abertura.iniciar();
  passa(MINIMO_MS - 1);
  assert.deepEqual(eventos, []);
  passa(100);
  assert.deepEqual(eventos, ["sair"]);
});

test("resposta lenta: só sai quando a última espera termina", (t) => {
  const { abertura, eventos, passa } = cenario(t);
  const sessao = abertura.segurar();
  abertura.iniciar();
  passa(MINIMO_MS + 500);
  const dados = abertura.segurar();
  sessao();
  passa(1000);
  assert.deepEqual(eventos, []);
  dados();
  passa(100);
  assert.deepEqual(eventos, ["sair"]);
});

test("troca de espera (sessão → dados) não solta a abertura no meio", (t) => {
  const { abertura, eventos, passa } = cenario(t);
  const sessao = abertura.segurar();
  abertura.iniciar();
  passa(MINIMO_MS);
  sessao();
  const dados = abertura.segurar();
  passa(1000);
  assert.deepEqual(eventos, []);
  dados();
  dados(); // soltar duas vezes não conta em dobro
  passa(100);
  assert.deepEqual(eventos, ["sair"]);
});

test("passou de 6 s: avisa a demora uma vez; se saiu antes, não avisa", (t) => {
  const { abertura, eventos, passa } = cenario(t);
  const solta = abertura.segurar();
  abertura.iniciar();
  passa(DEMORA_MS - 1);
  assert.deepEqual(eventos, []);
  passa(1);
  assert.deepEqual(eventos, ["demora"]);
  solta();
  passa(DEMORA_MS * 2);
  assert.deepEqual(eventos, ["demora", "sair"]);
});

test("o tempo já passado antes do código carregar conta para o mínimo", (t) => {
  const { abertura, eventos, passa } = cenario(t, { passados: () => MINIMO_MS });
  abertura.iniciar();
  passa(100);
  assert.deepEqual(eventos, ["sair"]);
});

test("app pronto antes do mínimo: uma espera nova (troca de modo) já não é da abertura", (t) => {
  const { abertura, eventos, passa } = cenario(t);
  const dados = abertura.segurar();
  abertura.iniciar();
  passa(200);
  assert.equal(abertura.ativa(), true);
  dados();
  passa(100);
  assert.equal(abertura.ativa(), false);
  abertura.segurar(); // nunca solta: não pode prender a abertura
  passa(MINIMO_MS);
  assert.deepEqual(eventos, ["sair"]);
});
