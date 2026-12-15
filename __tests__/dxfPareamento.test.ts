/**
 * O PAREADOR DE CAMADAS E BLOCOS (15/12/2026): o que vem lembrado da organização por cima do palpite, e o que se
 * grava ao aplicar (só o mexido; Automático apaga; nomes que casam viram uma linha só).
 */
import { describe, expect, it } from 'vitest';
import {
  chaveDaEntrada,
  chaveDoPareamento,
  avisosDeModeloAusente,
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
    const destinos = destinosIniciais([{ tipo: 'CAMADA', nome: 'PAR 15' }], [lembrado('Par-15', { papel: 'PAREDE', modeloId: 'm1' })]);
    expect(destinos.get(chaveDaEntrada('CAMADA', 'PAR 15'))).toEqual({ papel: 'PAREDE', modeloId: 'm1' });
  });

  it('sem lembrado o nome não entra (fica para o palpite de hoje)', () => {
    expect(destinosIniciais([{ tipo: 'CAMADA', nome: 'ESQ-PA' }], [lembrado('ESQ-PC', correr)]).size).toBe(0);
  });

  it('um lembrado de BLOCO não vale para a CAMADA de mesmo nome', () => {
    expect(destinosIniciais([{ tipo: 'CAMADA', nome: 'ESQ-PC' }], [lembrado('ESQ-PC', { papel: 'FUNDO', modeloId: null }, 'BLOCO')]).size).toBe(0);
  });

  // REVISÃO (15/12/2026): o catálogo pode chegar DEPOIS do arquivo — derrubar o modelo na leitura o perdia para sempre.
  it('o modelo lembrado é mantido mesmo que o cadastro ainda não o tenha', () => {
    const destinos = destinosIniciais([{ tipo: 'CAMADA', nome: 'ESQ-PC' }], [lembrado('ESQ-PC', { papel: 'CORRER', modeloId: 'ainda-nao-chegou' })]);
    expect(destinos.get(chaveDaEntrada('CAMADA', 'ESQ-PC'))).toEqual({ papel: 'CORRER', modeloId: 'ainda-nao-chegou' });
  });

  it('duas camadas que casam com o mesmo lembrado recebem as duas o destino', () => {
    const destinos = destinosIniciais(
      [
        { tipo: 'CAMADA', nome: 'PAR 15' },
        { tipo: 'CAMADA', nome: 'Par-15' },
      ],
      [lembrado('par 15', { papel: 'FUNDO', modeloId: null })],
    );
    expect([...destinos.values()]).toEqual([
      { papel: 'FUNDO', modeloId: null },
      { papel: 'FUNDO', modeloId: null },
    ]);
  });
});

describe('avisosDeModeloAusente — calculado com o cadastro de AGORA', () => {
  const destinos = new Map<string, Destino>([
    [chaveDaEntrada('CAMADA', 'ESQ-PC'), { papel: 'CORRER', modeloId: 'pc70' }],
    [chaveDaEntrada('CAMADA', 'PAR 15'), { papel: 'PAREDE', modeloId: null }],
  ]);

  it('modelo pareado fora do cadastro avisa, com o nome do arquivo', () => {
    expect(avisosDeModeloAusente(destinos, new Set(['outro']))).toEqual(['o modelo lembrado para "ESQ-PC" não está entre os modelos carregados da organização do estudo']);
  });

  it('o modelo chegou: sem aviso; sem modelo pareado: nunca avisa', () => {
    expect(avisosDeModeloAusente(destinos, new Set(['pc70']))).toEqual([]);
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
