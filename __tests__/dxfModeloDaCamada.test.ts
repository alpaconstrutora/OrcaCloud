/**
 * PAREAR CAMADA × MODELO NA IMPORTAÇÃO (Modelos de componentes, 09/12/2026). Pedido: "… estar disponíveis na
 * importação e podermos parear camadas e modelos". Decisão do usuário: um seletor "Modelo" por camada, com PALPITE
 * pelo nome, sem memória entre importações. O palpite: o nome igual; um nome contido no outro (palavra a palavra); a
 * largura escrita na camada igual à do modelo do mesmo tipo. Nada disso = sem modelo.
 */
import { describe, expect, it } from 'vitest';
import { camposDaAberturaPeloModelo, palpiteDeModelo, type ModeloDeEsquadriaDaImportacao, type ModeloParaParear } from '../utils/dxfModeloDaCamada';

const MODELOS: ModeloParaParear[] = [
  { id: 'p80', nome: 'Porta 80 × 210', categoria: 'PORTA', larguraMm: 800 },
  { id: 'p90', nome: 'Porta 90 × 210', categoria: 'PORTA', larguraMm: 900 },
  { id: 'j1', nome: 'J1', categoria: 'JANELA', larguraMm: 1200 },
  { id: 'j80', nome: 'Janela 80 × 100', categoria: 'JANELA', larguraMm: 800 },
  { id: 'gc', nome: 'Guarda-corpo de vidro 1,10 m', categoria: 'GUARDA_CORPO' },
];

describe('palpiteDeModelo', () => {
  it('a largura escrita na camada acha o modelo da mesma largura: "Porta 80cm" ↔ "Porta 80 × 210"', () => {
    expect(palpiteDeModelo('Porta 80cm', 'PORTA', MODELOS)).toBe('p80');
    expect(palpiteDeModelo('PORTA DE ABRIR 90 cm', 'PORTA', MODELOS)).toBe('p90');
  });

  it('o nome igual (sem caixa e sem acento) ou contido palavra a palavra', () => {
    expect(palpiteDeModelo('j1', 'JANELA', MODELOS)).toBe('j1');
    expect(palpiteDeModelo('Porta 80', 'PORTA', MODELOS)).toBe('p80');
    expect(palpiteDeModelo('GUARDA-CORPO DE VIDRO 1,10 M', 'GUARDA_CORPO', MODELOS)).toBe('gc');
    // "Porta 8" não é "Porta 80": palavra inteira.
    expect(palpiteDeModelo('Porta 8', 'PORTA', MODELOS)).toBeNull();
  });

  it('sem nada parecido: sem modelo', () => {
    expect(palpiteDeModelo('ESQUADRIAS', 'JANELA', MODELOS)).toBeNull();
    expect(palpiteDeModelo('Muro', 'MURO', MODELOS)).toBeNull();
  });

  it('a mesma largura de OUTRO tipo não pareia: camada de janela de 80 cm não pega porta de 80', () => {
    expect(palpiteDeModelo('Janela 80cm', 'JANELA', MODELOS)).toBe('j80');
    expect(palpiteDeModelo('Janela 80cm', 'JANELA', MODELOS.filter((m) => m.id !== 'j80'))).toBeNull();
  });
});

describe('camposDaAberturaPeloModelo', () => {
  const FOLHAS = { folhas: [{ tipo: 'CORRER' as const }, { tipo: 'CORRER' as const }] };
  const modelo = (e: Partial<ModeloDeEsquadriaDaImportacao['esquadria']>): ModeloDeEsquadriaDaImportacao => ({
    id: 'm', nome: 'PC1', categoria: 'PORTA', larguraMm: 2000,
    esquadria: { kind: 'sliding', widthMm: 2000, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'PC-1', descricao: 'Correr', vidro: null, configuracao: FOLHAS, ...e },
  });

  it('o modelo entra inteiro — tipo, folhas, nome e item —, sem a largura (é a do vão)', () => {
    const c = camposDaAberturaPeloModelo(modelo({}), 2800);
    expect(c).toEqual({ kind: 'sliding', embutida: false, esquadria: { nome: 'PC1', itemCode: 'PC-1', descricao: 'Correr' }, heightMm: 2100, sillMm: 0, configuracao: FOLHAS });
    expect('widthMm' in c).toBe(false);
  });

  it('o vidro vai junto; altura e peitoril cabem na parede', () => {
    const vidro = { fatorSolar: 0.87, uWm2K: 5.7, protecao: 'SEM' as const, fatorSombreamento: null };
    const c = camposDaAberturaPeloModelo(modelo({ kind: 'window', heightMm: 2000, sillMm: 1100, configuracao: null, vidro }), 2800);
    expect(c).toMatchObject({ kind: 'window', heightMm: 1700, sillMm: 1100, vidro });
    expect('configuracao' in c).toBe(false);
  });

  it('embutida não leva folhas (o kernel recusa as duas juntas)', () => {
    expect('configuracao' in camposDaAberturaPeloModelo(modelo({ embutida: true }), 2800)).toBe(false);
  });
});

describe('camposDaAberturaPeloModelo — material por parte (frente 3a)', () => {
  it('os materiais do modelo vão para a esquadria; sem materiais, a chave não aparece', () => {
    const base = { id: 'm', nome: 'J1', categoria: 'JANELA' as const, larguraMm: 1200 };
    const e = { kind: 'window' as const, widthMm: 1200, heightMm: 1200, sillMm: 1000, embutida: false, itemCode: 'J-1', descricao: 'Janela', vidro: null, configuracao: null };
    expect(camposDaAberturaPeloModelo({ ...base, esquadria: { ...e, materiais: { VIDRO: 'VID-6' } } }, 2800).esquadria).toEqual({ nome: 'J1', itemCode: 'J-1', descricao: 'Janela', materiais: { VIDRO: 'VID-6' } });
    expect('materiais' in camposDaAberturaPeloModelo({ ...base, esquadria: { ...e, materiais: {} } }, 2800).esquadria).toBe(false);
  });
});
