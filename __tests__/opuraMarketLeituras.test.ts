/**
 * Leituras do Painel do mercado no estudo de viabilidade e lugar do estudo no Market
 * (plano docs/planos/2026-12-14-imovib-mercado-do-painel.md).
 */
import { describe, it, expect } from 'vitest';
import { calcularPainel, porBairro, TODOS, type DadosDoPainel } from '../utils/opuraMarketPainel';
import { cruzar } from '../utils/opuraMarketCruzamento';
import {
  montarLeitura, posicaoDoEstudo, leituraDaPosicao, descreverRecorte, releituraDa, foiAtualizada, CATALOGO_DE_LEITURAS, type RecorteDaLeitura,
} from '../utils/opuraMarketLeituras';
import { lugarDoMercado, normalizarNome } from '../utils/imovibLugarDoMercado';
import { secoesDoRelatorio } from '../utils/imovibRelatorio';
import type { OpuraMarketListing, ImovibStudy, ImovibLeituraDoMercado } from '../types';

let seq = 0;
const anuncio = (o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
  id: String(++seq), cityId: 'c1', neighborhoodId: 'b1', source: 'Sul Minas', sourceUrl: null,
  propertyType: 'Apartamento', address: null, zipCode: null, areaPrivate: 100, areaTotal: 120, bedrooms: 2, suites: 0,
  bathrooms: 1, parkingSpaces: 1, price: 600000, pricePerM2: 6000, condoFee: null, iptu: null, latitude: null,
  longitude: null, description: null, constructionStandard: null, listingStatus: 'active',
  capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', ...o,
});
const varios = (n: number, o: Partial<OpuraMarketListing> = {}) => Array.from({ length: n }, () => anuncio(o));
const AGORA = new Date('2026-12-13T12:00:00Z');
/** O Intl põe espaço inseparável depois de "R$"; o teste compara o texto que se lê. */
const sp = <T,>(v: T): T => JSON.parse(JSON.stringify(v).replace(/ /g, ' '));
const NOMES = new Map([['b1', 'Centro'], ['b2', 'Jardim']]);

// Régua padrão do sistema (sem Regras da Praça): Médio 3.200–4.300, Médio-Alto 4.300–5.500, Alto Padrão 5.500–7.500, Luxo acima.
const LISTINGS = [
  ...varios(5, { pricePerM2: 4000, price: 400000 }), // Centro, Médio
  ...varios(5, { pricePerM2: 6000, bedrooms: 3 }), // Centro, Alto Padrão
  ...varios(6, { neighborhoodId: 'b2', pricePerM2: 5000, price: 500000 }), // Jardim, Médio-Alto
  ...varios(5, { propertyType: 'Terreno', pricePerM2: 500, price: 180000, areaPrivate: 360, areaTotal: 360, bedrooms: 0 }),
];
const dados = (o: Partial<DadosDoPainel> = {}): DadosDoPainel => ({
  listings: LISTINGS, nomes: NOMES, cityConfig: null, saidas: [], fotos: [], cubs: {}, agora: AGORA, ...o,
});
const CIDADE: RecorteDaLeitura = { praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', padrao: TODOS };

describe('leituras do Painel', () => {
  it('R$/m² por bairro: a mesma conta do Painel, formatada', () => {
    const r = montarLeitura('m2_por_bairro', dados(), CIDADE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const doPainel = porBairro(calcularPainel(dados(), { tipo: 'Apartamento', padrao: TODOS, bairroId: TODOS }).recorte, NOMES).linhas;
    expect(r.leitura.tabela.colunas).toEqual(['Bairro', 'R$/m² mediano', 'Metade entre', 'Anúncios']);
    expect(r.leitura.tabela.linhas.map(l => l[0])).toEqual(doPainel.map(b => b.nome));
    expect(sp(r.leitura.tabela.linhas.find(l => l[0] === 'Jardim'))).toEqual(['Jardim', 'R$ 5.000', 'R$ 5.000 e R$ 5.000', '6']);
    expect(r.leitura.nAnuncios).toBe(16);
  });

  it('cruzamento congelado igual ao cruzar() do card, com total e amostra pequena como "— (n)"', () => {
    const recorte = { ...CIDADE, cruzamento: { linha: 'bairro' as const, coluna: 'padrao' as const, medida: 'm2' as const } };
    const r = montarLeitura('cruzamento', dados(), recorte);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const calc = calcularPainel(dados(), { tipo: 'Apartamento', padrao: TODOS, bairroId: TODOS });
    const c = cruzar(calc.recorte, 'bairro', 'padrao', 'm2', { reguas: calc.reguas, nomes: NOMES, agora: AGORA });
    expect(r.leitura.tabela.colunas).toEqual(['Bairro', ...c.colunas.map(x => x.rotulo), 'Total']);
    const centro = sp(r.leitura.tabela.linhas.find(l => l[0] === 'Centro')!);
    expect(centro).toContain('R$ 4.000 (5)');
    expect(centro).toContain('R$ 6.000 (5)');
    expect(r.leitura.tabela.linhas.at(-1)![0]).toBe('Total');
    expect(r.leitura.titulo).toBe('Cruzamento: R$/m² (mediana) por bairro × padrão');
  });

  it('"Todos os tipos" com R$/m² não vira leitura: diz por quê', () => {
    const r = montarLeitura('m2_por_bairro', dados(), { ...CIDADE, tipo: TODOS });
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining('Escolha um tipo de imóvel') });
    const ok = montarLeitura('cruzamento', dados(), { ...CIDADE, tipo: TODOS, cruzamento: { linha: 'bairro', coluna: 'tipo', medida: 'm2' } });
    expect(ok.ok).toBe(true); // com o tipo como coluna, cada célula é de um tipo só
  });

  it('todas as leituras do catálogo montam ou dão um motivo, sem quebrar', () => {
    for (const c of CATALOGO_DE_LEITURAS) {
      const r = montarLeitura(c.id, dados(), { ...CIDADE, cruzamento: { linha: 'dormitorios', coluna: 'padrao', medida: 'preco' } });
      if (r.ok) expect(r.leitura.tabela.linhas.every(l => l.length === r.leitura.tabela.colunas.length)).toBe(true);
      else expect(r.motivo.length).toBeGreaterThan(0);
    }
  });

  it('descreve o recorte com os nomes', () => {
    expect(descreverRecorte({ ...CIDADE, bairro: { id: 'b1', nome: 'Centro' } })).toBe('Cambuí › Centro · Apartamento · todos os padrões');
    expect(descreverRecorte(CIDADE)).toBe('Cambuí (cidade toda) · Apartamento · todos os padrões');
  });
});

describe('posição do preço do estudo', () => {
  it('faixa da régua, mediana do bairro, diferença e concorrência na mesma faixa', () => {
    const p = posicaoDoEstudo(dados(), 'Apartamento', 'b1', 6500);
    expect(p.padrao).toBe('Alto Padrão');
    expect(p.bairro?.m2Mediano).toBe(5000);
    expect(p.diferencaContra).toBe('bairro');
    expect(p.diferenca).toBeCloseTo(0.3);
    expect(p.bairro?.percentil).toBe(1); // todos os 10 do Centro pedem até R$ 6.500
    expect(p.concorrencia).toMatchObject({ noBairro: 5, naCidade: 5, produtoDe: 'bairro' });
    expect(p.concorrencia!.produto.map(l => l.rotulo)).toEqual(['3 dormitórios']);
  });

  it('sem amostra no bairro, compara com a cidade', () => {
    const p = posicaoDoEstudo(dados({ listings: LISTINGS.filter(l => l.neighborhoodId !== 'b1' || l.pricePerM2 !== 4000).slice(0, 3).concat(LISTINGS.filter(l => l.neighborhoodId === 'b2')) }), 'Apartamento', 'b1', 5000);
    expect(p.bairro?.m2Mediano).toBeNull();
    expect(p.diferencaContra).toBe('cidade');
  });

  it('vira uma leitura congelada com o nome do estudo', () => {
    const p = posicaoDoEstudo(dados(), 'Apartamento', 'b1', 6500);
    const l = leituraDaPosicao(p, { ...CIDADE, bairro: { id: 'b1', nome: 'Centro' } }, 'Garden');
    expect(l.leitura).toBe('posicao_do_estudo');
    expect(sp(l.tabela.linhas[0])).toEqual(['Preço do estudo (Garden)', 'R$ 6.500/m²']);
    expect(sp(l.tabela.linhas)).toContainEqual(['Contra a mediana do bairro', '+30,0%']);
  });
});

describe('atualizar leituras (F4): refaz com o recorte gravado', () => {
  const gravada = (leitura: string, recorte: RecorteDaLeitura) => ({ leitura, recorte: recorte as unknown as Record<string, unknown> });
  const ESTUDO = { nome: 'Torres', precoM2: 8000 };
  const NO_CENTRO: RecorteDaLeitura = { ...CIDADE, bairro: { id: 'b1', nome: 'Centro' } };

  it('a mesma conta de montarLeitura com o recorte gravado e os dados de hoje', () => {
    const hoje = dados({ listings: [...LISTINGS, ...varios(5, { pricePerM2: 7000 })] });
    const r = releituraDa(gravada('indicadores', NO_CENTRO), hoje, ESTUDO);
    expect(r).toEqual(montarLeitura('indicadores', hoje, NO_CENTRO));
    expect(r.ok && r.leitura.nAnuncios).toBe(15);
  });

  it('o cruzamento volta com a mesma linha × coluna × medida', () => {
    const recorte = { ...CIDADE, cruzamento: { linha: 'bairro' as const, coluna: 'padrao' as const, medida: 'm2' as const } };
    const r = releituraDa(gravada('cruzamento', recorte), dados(), ESTUDO);
    expect(r).toEqual(montarLeitura('cruzamento', dados(), recorte));
  });

  it('bairro renomeado: leva o nome novo; bairro apagado: falha com o motivo (nunca grava vazio)', () => {
    const renomeado = releituraDa(gravada('indicadores', NO_CENTRO), dados({ nomes: new Map([['b1', 'Centro Histórico'], ['b2', 'Jardim']]) }), ESTUDO);
    expect(renomeado.ok && renomeado.leitura.recorte.bairro).toEqual({ id: 'b1', nome: 'Centro Histórico' });
    const apagado = releituraDa(gravada('indicadores', NO_CENTRO), dados({ nomes: new Map([['b2', 'Jardim']]) }), ESTUDO);
    expect(apagado).toEqual({ ok: false, motivo: 'O bairro Centro não existe mais no Market.' });
  });

  it('recortada por fonte: só os anúncios dela; fonte que sumiu falha', () => {
    const outra = varios(5, { source: 'Site Arbo', pricePerM2: 9000 });
    const daFonte = releituraDa(gravada('indicadores', { ...CIDADE, fonte: 'Site Arbo' }), dados({ listings: [...LISTINGS, ...outra] }), ESTUDO);
    expect(daFonte.ok && daFonte.leitura.nAnuncios).toBe(5);
    const sumiu = releituraDa(gravada('indicadores', { ...CIDADE, fonte: 'Site Arbo' }), dados(), ESTUDO);
    expect(sumiu).toEqual({ ok: false, motivo: 'A fonte Arbo não tem mais anúncios ativos nesta praça.' });
  });

  it('recorte que hoje dá vazio falha com o motivo de montarLeitura', () => {
    const r = releituraDa(gravada('indicadores', { ...CIDADE, tipo: 'Casa' }), dados(), ESTUDO);
    expect(r.ok).toBe(false);
  });

  it('posição do estudo: refeita com o preço de hoje; sem preço, falha', () => {
    const r = releituraDa(gravada('posicao_do_estudo', NO_CENTRO), dados(), ESTUDO);
    expect(r).toEqual({ ok: true, leitura: leituraDaPosicao(posicaoDoEstudo(dados(), 'Apartamento', 'b1', 8000), NO_CENTRO, 'Torres') });
    expect(releituraDa(gravada('posicao_do_estudo', NO_CENTRO), dados(), { nome: 'Torres', precoM2: null }).ok).toBe(false);
  });

  it('leitura fora do catálogo falha; "atualizada" só quando lida_em anda depois de gravada', () => {
    expect(releituraDa(gravada('nao_existe', CIDADE), dados(), ESTUDO)).toEqual({ ok: false, motivo: 'Esta leitura não existe mais no Painel do mercado.' });
    expect(foiAtualizada({ created_at: '2026-12-14T10:00:00Z', lida_em: '2026-12-14T10:00:00.5Z' })).toBe(false);
    expect(foiAtualizada({ created_at: '2026-12-14T10:00:00Z', lida_em: '2026-12-20T09:00:00Z' })).toBe(true);
  });
});

describe('praça e bairro do estudo', () => {
  const CIDADES = [{ id: 'c1', name: 'Cambuí', state: 'MG' }, { id: 'c2', name: 'Pouso Alegre', state: 'MG' }];
  const BAIRROS = [{ id: 'b1', name: 'Centro' }, { id: 'b3', name: 'São Benedito' }];
  const EMP = { nome: '011 - Garden', terreno_city: 'cambui', terreno_neighborhood: 'Sao  Benedito', terreno_state: 'MG' };

  it('normaliza acento, caixa e espaço', () => {
    expect(normalizarNome('  São   Benedito ')).toBe('sao benedito');
  });

  it('com Empreendimento: praça e bairro dele, sem seletor', () => {
    expect(lugarDoMercado(EMP, {}, CIDADES, BAIRROS)).toEqual({
      cidadeId: 'c1', bairroId: 'b3', cidadeDoEmpreendimento: true, bairroDoEmpreendimento: true, aviso: null,
    });
  });

  it('sem terreno, usa o endereço da obra', () => {
    const l = lugarDoMercado({ nome: 'X', endereco_city: 'Pouso Alegre', endereco_neighborhood: 'Centro' }, {}, CIDADES, BAIRROS);
    expect(l.cidadeId).toBe('c2');
  });

  it('bairro do Empreendimento fora do Market: a praça fica, o bairro vem da escolha do estudo', () => {
    const l = lugarDoMercado({ ...EMP, terreno_neighborhood: 'Jardim Inexistente' }, { market_city_id: 'c1', market_neighborhood_id: 'b1' }, CIDADES, BAIRROS);
    expect(l).toMatchObject({ cidadeId: 'c1', bairroId: 'b1', cidadeDoEmpreendimento: true, bairroDoEmpreendimento: false });
    expect(l.aviso).toContain('Jardim Inexistente');
  });

  it('sem Empreendimento: a escolha do estudo, com aviso', () => {
    const l = lugarDoMercado(null, { market_city_id: 'c2', market_neighborhood_id: null }, CIDADES, []);
    expect(l).toMatchObject({ cidadeId: 'c2', bairroId: null, cidadeDoEmpreendimento: false });
    expect(l.aviso).toContain('sem Empreendimento');
  });

  it('cidade do Empreendimento que não é praça: seletor com aviso', () => {
    const l = lugarDoMercado({ ...EMP, terreno_city: 'Extrema' }, {}, CIDADES, null);
    expect(l.cidadeId).toBeNull();
    expect(l.aviso).toContain('Extrema');
  });
});

describe('relatório', () => {
  const study = { id: 's1', name: 'Garden', organization_id: 'o1', blocks: [] } as unknown as ImovibStudy;
  const leitura: ImovibLeituraDoMercado = {
    id: 'l1', study_id: 's1', leitura: 'm2_por_bairro', titulo: 'R$/m² por bairro',
    recorte: { ...CIDADE } as unknown as Record<string, unknown>,
    tabela: { colunas: ['Bairro', 'R$/m² mediano'], linhas: [['Centro', 'R$ 6.198']] },
    nota: null, n_anuncios: 49, lida_em: '2026-12-14T12:00:00Z', criado_por: null, ordem: 0, created_at: '2026-12-14T12:00:00Z',
  };
  const base = { study, comparaveis: [], riscos: [], cenarios: [], dueDiligence: [], socios: [], leituras: [leitura], hoje: '2026-12-14' };

  it('edição interna: a leitura entra na seção Mercado com a data e os anúncios', () => {
    const mercado = secoesDoRelatorio(base).find(s => s.id === 'mercado')!;
    expect(mercado.vazio).toBeNull();
    expect(mercado.tabelas[0].titulo).toBe('R$/m² por bairro · Cambuí (cidade toda) · Apartamento · todos os padrões · Ópura Market, lido em 14/12/2026 (49 anúncios)');
    expect(mercado.tabelas[0].linhas).toEqual([['Centro', 'R$ 6.198']]); // texto congelado: passa como foi gravado
  });

  it('edição do investidor: sem as leituras não marcadas "Mostrar ao investidor" (F5)', () => {
    const mercado = secoesDoRelatorio(base, { edicao: 'investidor' }).find(s => s.id === 'mercado')!;
    expect(mercado.tabelas).toEqual([]);
    expect(mercado.vazio).toContain('Sem comparáveis');
    const marcada = secoesDoRelatorio({ ...base, leituras: [{ ...leitura, no_portal_investidor: true }] }, { edicao: 'investidor' }).find(s => s.id === 'mercado')!;
    expect(marcada.tabelas[0].linhas).toEqual([['Centro', 'R$ 6.198']]);
  });
});
