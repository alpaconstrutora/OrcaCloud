/**
 * O PAREADOR DE CAMADAS E BLOCOS (15/12/2026): o que vem lembrado da organização por cima do palpite, e o que se
 * grava ao aplicar (só o mexido; Automático apaga; nomes que casam viram uma linha só).
 */
import { describe, expect, it } from 'vitest';
import {
  chaveDaEntrada,
  chaveDoPareamento,
  destinosIniciais,
  oQueGravar,
  type Destino,
  type Lembrado,
} from '../utils/dxfPareamento';

const correr: Destino = { papel: 'CORRER', modeloId: null };
const lembrado = (nomeOriginal: string, destino: Destino, tipo: 'CAMADA' | 'BLOCO' = 'CAMADA'): Lembrado => ({
  tipo,
  nome: chaveDoPareamento(tipo, nomeOriginal).slice(tipo.length + 1),
  nomeOriginal,
  destino,
});

describe('chaves do pareamento', () => {
  it('a chave do lembrar ignora caixa, acento e pontuação; a da entrada é o nome do arquivo', () => {
    expect(chaveDoPareamento('CAMADA', 'Par-15')).toBe(chaveDoPareamento('CAMADA', 'PAR 15'));
    expect(chaveDaEntrada('CAMADA', 'Par-15')).not.toBe(chaveDaEntrada('CAMADA', 'PAR 15'));
  });

  it('camada e bloco de mesmo nome são chaves diferentes', () => {
    expect(chaveDoPareamento('CAMADA', 'ESQ-PC')).not.toBe(chaveDoPareamento('BLOCO', 'ESQ-PC'));
    expect(chaveDaEntrada('CAMADA', 'ESQ-PC')).not.toBe(chaveDaEntrada('BLOCO', 'ESQ-PC'));
  });
});

describe('destinosIniciais — o lembrado por cima do palpite', () => {
  it('o lembrado de "Par-15" vale para a camada "PAR 15" do arquivo', () => {
    const { destinos, avisos } = destinosIniciais(
      [{ tipo: 'CAMADA', nome: 'PAR 15' }],
      [lembrado('Par-15', { papel: 'PAREDE', modeloId: 'm1' })],
      new Set(['m1']),
    );
    expect(destinos.get(chaveDaEntrada('CAMADA', 'PAR 15'))).toEqual({ papel: 'PAREDE', modeloId: 'm1' });
    expect(avisos).toEqual([]);
  });

  it('sem lembrado o nome não entra (fica para o palpite de hoje)', () => {
    const { destinos } = destinosIniciais([{ tipo: 'CAMADA', nome: 'ESQ-PA' }], [lembrado('ESQ-PC', correr)], new Set());
    expect(destinos.size).toBe(0);
  });

  it('um lembrado de BLOCO não vale para a CAMADA de mesmo nome', () => {
    const { destinos } = destinosIniciais(
      [{ tipo: 'CAMADA', nome: 'ESQ-PC' }],
      [lembrado('ESQ-PC', { papel: 'FUNDO', modeloId: null }, 'BLOCO')],
      new Set(),
    );
    expect(destinos.size).toBe(0);
  });

  it('modelo lembrado fora do cadastro cai para "sem modelo" e avisa', () => {
    const { destinos, avisos } = destinosIniciais(
      [{ tipo: 'CAMADA', nome: 'ESQ-PC' }],
      [lembrado('ESQ-PC', { papel: 'CORRER', modeloId: 'apagado' })],
      new Set(['outro']),
    );
    expect(destinos.get(chaveDaEntrada('CAMADA', 'ESQ-PC'))).toEqual({ papel: 'CORRER', modeloId: null });
    expect(avisos).toEqual(['o modelo lembrado para "ESQ-PC" não está no cadastro']);
  });

  it('duas camadas que casam com o mesmo lembrado recebem as duas o destino', () => {
    const { destinos } = destinosIniciais(
      [
        { tipo: 'CAMADA', nome: 'PAR 15' },
        { tipo: 'CAMADA', nome: 'Par-15' },
      ],
      [lembrado('par 15', { papel: 'FUNDO', modeloId: null })],
      new Set(),
    );
    expect([...destinos.values()]).toEqual([
      { papel: 'FUNDO', modeloId: null },
      { papel: 'FUNDO', modeloId: null },
    ]);
  });
});

describe('oQueGravar — só o mexido', () => {
  const entradas = [
    { tipo: 'CAMADA' as const, nome: 'PAR 15' },
    { tipo: 'CAMADA' as const, nome: 'Par-15' },
    { tipo: 'CAMADA' as const, nome: 'ESQ-PC' },
    { tipo: 'BLOCO' as const, nome: 'ESQ-PC' },
  ];

  it('Automático vira apagar', () => {
    const r = oQueGravar(new Map([[chaveDaEntrada('CAMADA', 'ESQ-PC'), 'AUTOMATICO' as const]]), entradas);
    expect(r.gravar).toEqual([]);
    expect(r.apagar).toEqual([{ tipo: 'CAMADA', nome: 'esq pc' }]);
  });

  it('duas camadas com a mesma chave geram UMA linha (sem chave duplicada no upsert)', () => {
    const r = oQueGravar(
      new Map<string, Destino>([
        [chaveDaEntrada('CAMADA', 'PAR 15'), { papel: 'PAREDE', modeloId: 'm1' }],
        [chaveDaEntrada('CAMADA', 'Par-15'), { papel: 'PAREDE', modeloId: 'm2' }],
      ]),
      entradas,
    );
    expect(r.gravar).toEqual([
      { tipo: 'CAMADA', nome: 'par 15', nomeOriginal: 'Par-15', destino: { papel: 'PAREDE', modeloId: 'm2' } },
    ]);
    expect(r.apagar).toEqual([]);
  });

  it('a mesma chave pareada e depois posta no Automático só apaga', () => {
    const r = oQueGravar(
      new Map<string, Destino | 'AUTOMATICO'>([
        [chaveDaEntrada('CAMADA', 'PAR 15'), { papel: 'PAREDE', modeloId: null }],
        [chaveDaEntrada('CAMADA', 'Par-15'), 'AUTOMATICO'],
      ]),
      entradas,
    );
    expect(r.gravar).toEqual([]);
    expect(r.apagar).toEqual([{ tipo: 'CAMADA', nome: 'par 15' }]);
  });

  it('camada e bloco de mesmo nome gravam duas linhas', () => {
    const r = oQueGravar(
      new Map<string, Destino>([
        [chaveDaEntrada('CAMADA', 'ESQ-PC'), correr],
        [chaveDaEntrada('BLOCO', 'ESQ-PC'), { papel: 'FUNDO', modeloId: null }],
      ]),
      entradas,
    );
    expect(r.gravar.map((g) => `${g.tipo}:${g.nome}:${g.destino.papel}`)).toEqual([
      'CAMADA:esq pc:CORRER',
      'BLOCO:esq pc:FUNDO',
    ]);
  });

  it('nome que fica vazio ao comparar ("--") não é gravado (o banco recusa nome vazio)', () => {
    const r = oQueGravar(
      new Map<string, Destino>([[chaveDaEntrada('CAMADA', '--'), correr]]),
      [{ tipo: 'CAMADA', nome: '--' }],
    );
    expect(r).toEqual({ gravar: [], apagar: [] });
  });
});
