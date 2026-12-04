import { describe, expect, it, vi } from 'vitest';
import {
  ANEXO4_SERVICOS,
  SUGESTAO_MATERIAIS,
  MINIMO_MATERIAIS,
  metaDoNivel,
  procedimentoConta,
  rotuloDoProcedimento,
  contarTreinados,
  rotuloDosTreinados,
  treinamentoVigente,
  motivoDoProcedimentoNaoContar,
  sugerirServico,
  contarAplicados,
  hojeLocal,
  sugerirMaterial,
  contarMateriais,
} from '../utils/qualidadeSiac';
import type {
  InspecaoAprovada, ItemControlado, MarcaAnterior, ProcedimentoResumo, RecebimentoConferido, RegistroTreinamento,
} from '../types/qualidadeSiac';

describe('listas fixas do Anexo 4', () => {
  it('traz os 27 serviços, numerados de 1 a 27 sem buraco', () => {
    expect(ANEXO4_SERVICOS.length).toBe(27);
    expect(ANEXO4_SERVICOS.map((s) => s.numero)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(ANEXO4_SERVICOS[0].chave).toBe('ANEXO4-01');
    expect(ANEXO4_SERVICOS[26].chave).toBe('ANEXO4-27');
    expect(ANEXO4_SERVICOS[5].nome).toBe('concretagem de peça estrutural');
    expect(new Set(ANEXO4_SERVICOS.map((s) => s.etapa)).size).toBe(8);
  });

  it('traz as 24 sugestões de materiais com chaves únicas', () => {
    expect(SUGESTAO_MATERIAIS.length).toBe(24);
    expect(new Set(SUGESTAO_MATERIAIS.map((m) => m.chave)).size).toBe(24);
    expect(SUGESTAO_MATERIAIS[0].chave).toBe('MAT-01');
    expect(SUGESTAO_MATERIAIS[23].chave).toBe('MAT-24');
    expect(MINIMO_MATERIAIS).toBe(20);
  });
});

describe('metaDoNivel', () => {
  it('calcula com arredondamento para cima', () => {
    expect(metaDoNivel(27, 'SERVICO', 'B')).toEqual({ comProcedimento: 11, aplicadosComRegistro: 6, emObraEmAndamento: 3 });
    expect(metaDoNivel(25, 'SERVICO', 'B')).toEqual({ comProcedimento: 10, aplicadosComRegistro: 5, emObraEmAndamento: 3 });
    expect(metaDoNivel(27, 'SERVICO', 'A')).toEqual({ comProcedimento: 27, aplicadosComRegistro: 14, emObraEmAndamento: 7 });
    expect(metaDoNivel(20, 'MATERIAL', 'B')).toEqual({ comProcedimento: 10, aplicadosComRegistro: 5, emObraEmAndamento: 3 });
    expect(metaDoNivel(20, 'MATERIAL', 'A')).toEqual({ comProcedimento: 20, aplicadosComRegistro: 10, emObraEmAndamento: 5 });
    expect(metaDoNivel(0, 'SERVICO', 'B')).toEqual({ comProcedimento: 0, aplicadosComRegistro: 0, emObraEmAndamento: 0 });
  });
});

describe('procedimento', () => {
  const base: ProcedimentoResumo = {
    id: 'p1', nome: 'PE-01', revisao: '2', status: 'ativo', approval_status: 'aprovado',
    versao_ativa_em: '2026-11-20T10:00:00Z', aprovado_em: '2026-11-21T09:00:00Z',
  };
  it('só conta aprovado com versão ativa', () => {
    expect(procedimentoConta(null)).toBe(false);
    expect(procedimentoConta({ ...base, approval_status: 'rascunho' })).toBe(false);
    expect(procedimentoConta({ ...base, versao_ativa_em: null })).toBe(false);
    expect(procedimentoConta(base)).toBe(true);
  });
  it('aprovação anterior à versão ativa não conta (revisão nova aguardando aprovação)', () => {
    // No GED a aprovação é do documento; subir versão nova troca active_version_id sem mexer em approval_status.
    expect(procedimentoConta({ ...base, aprovado_em: '2026-11-19T23:00:00Z' })).toBe(false);
    expect(procedimentoConta({ ...base, aprovado_em: null })).toBe(false);
    expect(procedimentoConta({ ...base, aprovado_em: '2026-11-20T10:00:00Z' })).toBe(true);
    expect(rotuloDoProcedimento({ ...base, aprovado_em: '2026-11-19T23:00:00Z' }))
      .toBe('PE-01 rev.2 nova revisão aguardando aprovação');
    expect(motivoDoProcedimentoNaoContar({ ...base, aprovado_em: '2026-11-19T23:00:00Z' }))
      .toBe('A revisão nova deste procedimento ainda não foi aprovada no GED; até lá, ele não conta.');
  });
  it('documento arquivado no GED não conta e o rótulo diz que está arquivado', () => {
    const arquivado = { ...base, status: 'arquivado' };
    expect(procedimentoConta(arquivado)).toBe(false);
    expect(rotuloDoProcedimento(arquivado)).toBe('PE-01 rev.2 arquivado no GED');
    expect(motivoDoProcedimentoNaoContar(arquivado)).toBe('Este procedimento está arquivado no GED e não conta.');
  });
  it('motivo de não contar: rascunho e sem versão ativa; nenhum quando conta', () => {
    expect(motivoDoProcedimentoNaoContar(base)).toBeNull();
    expect(motivoDoProcedimentoNaoContar({ ...base, approval_status: 'rascunho' }))
      .toBe('Este procedimento só conta quando aprovado no GED.');
    expect(motivoDoProcedimentoNaoContar({ ...base, approval_status: 'rascunho', versao_ativa_em: null }))
      .toBe('Este procedimento só conta quando aprovado no GED e com uma versão ativa.');
  });
  it('rotula', () => {
    expect(rotuloDoProcedimento(null)).toBe('sem procedimento');
    expect(rotuloDoProcedimento({ ...base, versao_ativa_em: null })).toBe('sem procedimento');
    expect(rotuloDoProcedimento(base)).toBe('PE-01 rev.2 aprovado');
    expect(rotuloDoProcedimento({ ...base, revisao: null })).toBe('PE-01 rev.— aprovado');
  });
});

describe('contarTreinados', () => {
  const r = (
    employee_id: string, data_realizacao: string, aprovado = true, externo = false, registrado_em: string | null = null,
  ): RegistroTreinamento => ({ employee_id, data_realizacao, aprovado, externo, registrado_em });

  it('separa vigentes, empreiteira e revisão anterior', () => {
    const registros = [
      r('A', '2026-11-21'),
      r('A', '2026-11-22'),
      r('B', '2026-11-20', true, true, '2026-11-20T12:00:00Z'), // mesmo dia da versão, registrado depois dela
      r('C', '2026-10-01'),
      r('D', '2026-10-01'),
      r('D', '2026-11-25'),
      r('E', '2026-11-25', false),
    ];
    expect(contarTreinados(registros, '2026-11-20T10:00:00Z')).toEqual({ proprios: 2, empreiteira: 1, revisaoAnterior: 1 });
  });

  it('vigência no mesmo dia da revisão nova decide pelo horário do registro', () => {
    const versao = '2026-11-20T10:00:00Z';
    // dia seguinte: vigente
    expect(treinamentoVigente(r('A', '2026-11-21'), versao)).toBe(true);
    // mesmo dia, registrado depois da versão: vigente
    expect(treinamentoVigente(r('A', '2026-11-20', true, false, '2026-11-20T15:00:00Z'), versao)).toBe(true);
    expect(treinamentoVigente(r('A', '2026-11-20', true, false, '2026-11-20T10:00:00Z'), versao)).toBe(true);
    // mesmo dia, registrado antes da versão: revisão anterior
    expect(treinamentoVigente(r('A', '2026-11-20', true, false, '2026-11-20T08:00:00Z'), versao)).toBe(false);
    // mesmo dia sem horário de registro: revisão anterior
    expect(treinamentoVigente(r('A', '2026-11-20'), versao)).toBe(false);
    // dia anterior: revisão anterior (mesmo registrado depois)
    expect(treinamentoVigente(r('A', '2026-11-19', true, false, '2026-11-20T15:00:00Z'), versao)).toBe(false);
    // sem versão ativa: nunca vigente
    expect(treinamentoVigente(r('A', '2026-11-21'), null)).toBe(false);

    expect(contarTreinados([
      r('A', '2026-11-20', true, false, '2026-11-20T15:00:00Z'),
      r('B', '2026-11-20', true, false, '2026-11-20T08:00:00Z'),
      r('C', '2026-11-20', true, true),
    ], versao)).toEqual({ proprios: 1, empreiteira: 0, revisaoAnterior: 2 });
  });

  it('sem versão ativa, todos caem em revisão anterior', () => {
    expect(contarTreinados([r('A', '2026-11-21'), r('B', '2026-11-22', true, true)], null))
      .toEqual({ proprios: 0, empreiteira: 0, revisaoAnterior: 2 });
  });

  it('rotula', () => {
    expect(rotuloDosTreinados({ proprios: 5, empreiteira: 3, revisaoAnterior: 0 })).toBe('8 (5 próprios, 3 empreit.)');
    expect(rotuloDosTreinados({ proprios: 0, empreiteira: 0, revisaoAnterior: 4 })).toBe('—');
  });
});

describe('validade do treinamento (fase 2: VENCIDO sozinho não tira; data_validade passada tira)', () => {
  const versao = '2026-11-20T10:00:00Z';
  const r = (employee_id: string, data_validade: string | null | undefined, externo = false): RegistroTreinamento => ({
    employee_id, data_realizacao: '2026-11-21', aprovado: true, externo, registrado_em: null, data_validade,
  });

  it('treinamentoVigente: sem validade ou validade a partir de hoje conta; anterior a hoje não', () => {
    const hoje = '2026-11-26';
    expect(treinamentoVigente(r('A', null), versao, hoje)).toBe(true);
    expect(treinamentoVigente(r('A', undefined), versao, hoje)).toBe(true);
    expect(treinamentoVigente(r('A', '2026-11-26'), versao, hoje)).toBe(true);
    expect(treinamentoVigente(r('A', '2027-01-01'), versao, hoje)).toBe(true);
    expect(treinamentoVigente(r('A', '2026-11-25'), versao, hoje)).toBe(false);
  });

  it('contarTreinados não conta registro vencido (nem como revisão anterior)', () => {
    expect(contarTreinados([
      r('A', '2026-11-25'),
      r('B', '2026-12-31'),
      r('C', '2026-11-01', true),
      r('D', null, true),
    ], versao, '2026-11-26')).toEqual({ proprios: 1, empreiteira: 1, revisaoAnterior: 0 });
  });

  it('a mesma pessoa com um registro vencido e outro válido continua treinada', () => {
    expect(contarTreinados([r('A', '2026-01-01'), r('A', null)], versao, '2026-11-26'))
      .toEqual({ proprios: 1, empreiteira: 0, revisaoAnterior: 0 });
  });

  it('hojeLocal usa a data LOCAL (não a de UTC)', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 26, 23, 30)); // 26/11 23:30 no fuso local
      expect(hojeLocal()).toBe('2026-11-26');
      vi.setSystemTime(new Date(2026, 10, 27, 0, 15));
      expect(hojeLocal()).toBe('2026-11-27');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sem hoje informado, usa hojeLocal (validade no passado distante nunca conta)', () => {
    expect(treinamentoVigente(r('A', '2000-01-01'), versao)).toBe(false);
    expect(treinamentoVigente(r('A', '2999-01-01'), versao)).toBe(true);
  });
});

const item = (id: string, codigos: string[], extra: Partial<ItemControlado> = {}): ItemControlado => ({
  id, organization_id: 'alpa', tipo: 'SERVICO', nome: id, etapa: null, origem: 'ANEXO4', anexo4_numero: null,
  chave_padrao: null, substitui_item_id: null, situacao: 'ATIVO', justificativa: null, procedure_document_id: null,
  training_course_id: null, ordem: 1, codigos, ...extra,
});

describe('sugerirServico — pelo código do item do orçamento ou da atividade do planejamento', () => {
  const itens = [item('forma', ['92873', '92874']), item('concreto', ['94965']), item('cimento', ['111'], { tipo: 'MATERIAL' })];

  it('acha pelo código do orçamento', () => {
    expect(sugerirServico({ orcamento: '94965' }, itens)?.id).toBe('concreto');
  });
  it('acha pelo código do planejamento', () => {
    expect(sugerirServico({ orcamento: null, planejamento: ' 92874 ' }, itens)?.id).toBe('forma');
  });
  it('o código do orçamento vem antes do planejamento', () => {
    expect(sugerirServico({ orcamento: '92873', planejamento: '94965' }, itens)?.id).toBe('forma');
    expect(sugerirServico({ orcamento: '000', planejamento: '94965' }, itens)?.id).toBe('concreto');
  });
  it('sem código (ou código sem serviço) → null; material não é sugerido como serviço', () => {
    expect(sugerirServico({}, itens)).toBeNull();
    expect(sugerirServico({ orcamento: '', planejamento: null }, itens)).toBeNull();
    expect(sugerirServico({ orcamento: '999' }, itens)).toBeNull();
    expect(sugerirServico({ orcamento: '111' }, itens)).toBeNull();
  });
});

describe('contarAplicados — inspeção aprovada com TODOS os executores treinados', () => {
  // Formato de contagem da RPC quality_inspecoes_aprovadas_do_sgq (sem nomes nem ids): o 1º
  // argumento (OE) só identifica a linha no teste.
  const insp = (
    _oe: string, controlled_item_id: string, obra_status: string | null, aprovado_em: string,
    treinados: boolean[],
  ): InspecaoAprovada => ({
    controlled_item_id, aprovado_em,
    obra_em_andamento: obra_status === 'Em andamento',
    executores_total: treinados.length,
    executores_treinados: treinados.filter(Boolean).length,
  });
  const itens = [item('forma', []), item('concreto', [])];

  it('2 inspeções do mesmo serviço (uma com não treinado, outra toda treinada em obra em andamento)', () => {
    const r = contarAplicados([
      insp('wo1', 'forma', 'Em andamento', '2026-11-10T10:00:00Z', [true, false]),
      insp('wo2', 'forma', 'Em andamento', '2026-11-20T10:00:00Z', [true, true, true]),
    ], itens);
    expect(r.aplicados).toBe(1);
    expect(r.emObra).toBe(1);
    expect(r.porItem).toEqual({ forma: { treinados: 3, executores: 3 } });
  });

  it('porItem é da inspeção mais recente, mesmo que ela não conte', () => {
    const r = contarAplicados([
      insp('wo2', 'forma', 'Em andamento', '2026-11-20T10:00:00Z', [true, true]),
      insp('wo1', 'forma', 'Em andamento', '2026-11-25T10:00:00Z', [true, false, false]),
    ], itens);
    expect(r.aplicados).toBe(1);
    expect(r.porItem.forma).toEqual({ treinados: 1, executores: 3 });
  });

  it('obra "Concluída" (ou sem obraStatus) conta em aplicados, não em obra', () => {
    const r = contarAplicados([
      insp('wo1', 'forma', 'Concluída', '2026-11-10T10:00:00Z', [true]),
      insp('wo2', 'concreto', null, '2026-11-10T10:00:00Z', [true]),
    ], itens);
    expect(r).toMatchObject({ aplicados: 2, emObra: 0 });
  });

  it('em obra exige a MESMA inspeção toda treinada e em andamento', () => {
    const r = contarAplicados([
      insp('wo1', 'forma', 'Concluída', '2026-11-10T10:00:00Z', [true]),
      insp('wo2', 'forma', 'Em andamento', '2026-11-11T10:00:00Z', [false]),
    ], itens);
    expect(r).toMatchObject({ aplicados: 1, emObra: 0 });
  });

  it('sem executores não conta; serviço fora da lista não conta nem aparece', () => {
    const r = contarAplicados([
      insp('wo1', 'forma', 'Em andamento', '2026-11-10T10:00:00Z', []),
      insp('wo2', 'outro', 'Em andamento', '2026-11-10T10:00:00Z', [true]),
    ], itens);
    expect(r.aplicados).toBe(0);
    expect(r.emObra).toBe(0);
    expect(r.porItem).toEqual({ forma: { treinados: 0, executores: 0 } });
  });
});

// ─── Fase 3a: material controlado no pedido/recebimento e no painel ──────────

describe('sugerirMaterial — pelo código do material, depois pelos recebimentos anteriores (código, descrição)', () => {
  const cimento = item('cimento', ['C-50', '88309'], { tipo: 'MATERIAL', nome: 'Cimento Portland' });
  const areia = item('areia', [], { tipo: 'MATERIAL', nome: 'Areia' });
  const tinta = item('tinta', ['T1'], { tipo: 'MATERIAL', situacao: 'ARQUIVADO' });
  const forma = item('forma', ['C-50']);   // serviço com o mesmo código: nunca sugerido como material
  const materiais = [forma, cimento, areia, tinta];
  const marca = (code: string | null, description: string | null, controlledItemId: string, em: string): MarcaAnterior =>
    ({ code, description, controlledItemId, em });

  it('pelo código do material (aparado); serviço com o mesmo código não conta', () => {
    expect(sugerirMaterial({ code: ' C-50 ', description: 'qualquer' }, materiais, [])?.id).toBe('cimento');
    expect(sugerirMaterial({ code: '88309' }, materiais, [])?.id).toBe('cimento');
  });

  it('pelo mesmo código já marcado num recebimento anterior', () => {
    const anteriores = [marca('X9', 'Areia lavada', 'areia', '2026-11-30T10:00:00Z')];
    expect(sugerirMaterial({ code: 'X9', description: 'outra coisa' }, materiais, anteriores)?.id).toBe('areia');
  });

  it('pela mesma descrição já marcada (caixa e espaços normalizados), a marca mais recente', () => {
    const anteriores = [
      marca('', 'Areia  média', 'cimento', '2026-11-01T10:00:00Z'),
      marca(null, 'areia média', 'areia', '2026-11-20T10:00:00Z'),
    ];
    expect(sugerirMaterial({ code: '', description: ' AREIA MÉDIA ' }, materiais, anteriores)?.id).toBe('areia');
  });

  it('o código do material vem antes do recebimento anterior', () => {
    const anteriores = [marca('C-50', 'Cimento', 'areia', '2026-11-30T10:00:00Z')];
    expect(sugerirMaterial({ code: 'C-50' }, materiais, anteriores)?.id).toBe('cimento');
  });

  it('material arquivado ou fora da lista não é sugerido; sem código nem descrição → null', () => {
    expect(sugerirMaterial({ code: 'T1' }, materiais, [])).toBeNull();
    expect(sugerirMaterial({ code: 'Z', description: 'Prego' }, materiais,
      [marca('Z', 'Prego', 'outro-sgq', '2026-11-30T10:00:00Z'), marca(null, 'Prego', 'tinta', '2026-11-29T10:00:00Z')])).toBeNull();
    expect(sugerirMaterial({ code: '', description: '' }, materiais, [marca('', '', 'areia', '2026-11-30T10:00:00Z')])).toBeNull();
    expect(sugerirMaterial({}, materiais, [])).toBeNull();
  });

  it('aceita a lista do recebimento_abrir (materiais_do_sgq: ativo/codigos, sem tipo)', () => {
    const doSgq = [
      { id: 'm1', nome: 'Brita', ativo: true, tem_ficha: false, codigos: ['B1'], ficha: null },
      { id: 'm2', nome: 'Cal', ativo: false, tem_ficha: false, codigos: ['K1'], ficha: null },
    ];
    expect(sugerirMaterial({ code: 'B1' }, doSgq, [])?.nome).toBe('Brita');
    expect(sugerirMaterial({ code: 'K1' }, doSgq, [])).toBeNull();
  });
});

describe('contarMateriais — recebimento com ficha aceito (aprovado ou aceito com restrição)', () => {
  const conf = (controlled_item_id: string, aceito: boolean, obra_em_andamento: boolean): RecebimentoConferido =>
    ({ controlled_item_id, conferido_em: '2026-12-01T10:00:00Z', obra_em_andamento, aceito });
  const itens = [item('cimento', [], { tipo: 'MATERIAL' }), item('areia', [], { tipo: 'MATERIAL' }), item('brita', [], { tipo: 'MATERIAL' })];

  it('conta materiais distintos; em obra só com o MESMO recebimento aceito e em andamento', () => {
    const r = contarMateriais([
      conf('cimento', true, true),
      conf('cimento', true, false),
      conf('areia', true, false),
      conf('brita', false, true),          // reprovado (devolvido/retido) não conta
    ], itens);
    expect(r).toEqual({ aplicados: 2, emObra: 1 });
  });

  it('material fora da lista (sem procedimento que conta, de outro SGQ) não conta; vazio = 0', () => {
    expect(contarMateriais([conf('outro', true, true)], itens)).toEqual({ aplicados: 0, emObra: 0 });
    expect(contarMateriais([], itens)).toEqual({ aplicados: 0, emObra: 0 });
  });
});

