/**
 * DIVIDIR PELAS PORTAS (07/12/2026): *"Divisão automática das unidades pelas portas"*. Decisões do usuário: ele marca a
 * ÁREA COMUM na planta (o app sugere — corredor, hall, escada, elevador) e escolhe a unidade de cada grupo NUM RESUMO
 * antes de aplicar. Este é o painel das duas etapas, no fluxo da coluna da lista da tela Ambientes; quem guarda a
 * marcação, pinta a planta e roda os lotes é a tela.
 */
import React, { useState } from 'react';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { MAX_NUMERO_DE_UNIDADE } from '../../utils/blueprintKernel';
import type { GrupoPelasPortas } from '../../utils/blueprintDivisaoPelasPortas';
import { CreatableCombobox } from '../ui/CreatableCombobox';

/** Maiúscula e acento não contam; espaço conta (é o que separa "101" de "101 A" enquanto se digita). */
const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** O que o usuário escolheu para um grupo. */
export type EscolhaDoGrupo = { tipo: 'UNIDADE'; unidadeId: string } | { tipo: 'NOVA'; numero: string } | { tipo: 'COMUM' };

const NOVA = 'NOVA';
const COMUM = 'COMUM';
/** Revisão de 07/12/2026: o número começa VAZIO — um "Unidade 1" pré-preenchido ia parar no estudo sem ninguém ler. */
const EXEMPLO_DE_NUMERO = 'Número, ex.: 101';

/** A letra do grupo (A, B… Z, AA…) — a mesma no resumo e na legenda de cores. */
export function letraDoGrupo(i: number): string {
  let s = '';
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

const BOTAO_PRIMARIO =
  'h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const BOTAO_SECUNDARIO = 'h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50';
const CAMPO_NA_CELULA =
  'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-gray-900 enabled:hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

const COLUNAS: StandardTableColumn[] = [
  { key: 'grupo', label: 'Grupo', width: 80 },
  { key: 'comodos', label: 'Cômodos', width: 220 },
  { key: 'area', label: 'Área', width: 90, align: 'right' },
  { key: 'unidade', label: 'Unidade', width: 200 },
];

const m2 = (mm2: number) => (mm2 / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface Comum {
  onCancelar: () => void;
}
export type PropsDividirPelasPortas =
  /** `nota`: por que a divisão voltou à etapa 1 (o desenho mudou com o resumo aberto). */
  | (Comum & { etapa: 'COMUM'; sugeridos: number; marcados: number; nota?: string; onDividir: () => void })
  | (Comum & {
      etapa: 'RESUMO';
      grupos: GrupoPelasPortas[];
      cores: readonly string[];
      unidades: { id: string; rotulo: string }[];
      /** Os números que o estudo já tem — a unidade nova não repete. */
      numerosUsados: ReadonlySet<string>;
      onVoltar: () => void;
      onAplicar: (escolhas: EscolhaDoGrupo[]) => void;
    });

export default function DividirPelasPortas(props: PropsDividirPelasPortas) {
  return (
    <section aria-label="Dividir pelas portas" className="flex min-h-0 flex-col gap-3 rounded-[10px] border border-blue-200 bg-blue-50/60 p-3">
      <h3 className="text-sm font-semibold text-gray-900">Dividir pelas portas · {props.etapa === 'COMUM' ? '1 de 2' : '2 de 2'}</h3>
      {props.etapa === 'COMUM' ? <EtapaComum {...props} /> : <Resumo {...props} />}
    </section>
  );
}

function EtapaComum({ sugeridos, marcados, nota, onDividir, onCancelar }: Extract<PropsDividirPelasPortas, { etapa: 'COMUM' }>) {
  return (
    <>
      {nota && <p className="rounded-[6px] border border-amber-200 bg-amber-50 px-2 py-1.5 text-sm text-amber-900">{nota}</p>}
      <p className="text-sm text-gray-700">
        Marque na planta a área comum (corredor, hall, escada, elevador) — clique para marcar ou desmarcar. Os outros cômodos se agrupam pelas portas e passagens.{' '}
        {sugeridos > 0 ? `O app marcou ${sugeridos === 1 ? '1 que reconheceu' : `${sugeridos} que reconheceu`}.` : 'O app não reconheceu nenhum.'}
      </p>
      <p className="text-sm font-medium text-gray-900">
        {marcados === 0 ? 'Nenhum cômodo marcado como área comum' : marcados === 1 ? '1 cômodo marcado como área comum' : `${marcados} cômodos marcados como área comum`}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onDividir} className={BOTAO_PRIMARIO}>
          Dividir o resto pelas portas
        </button>
        <button type="button" onClick={onCancelar} aria-label="Cancelar a divisão" className={BOTAO_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </>
  );
}

/** A escolha inicial: a unidade que os cômodos já têm; um cômodo sozinho, área comum; o resto, unidade nova. */
function escolhaInicial(g: GrupoPelasPortas): EscolhaDoGrupo {
  if (g.unidadeSugerida) return { tipo: 'UNIDADE', unidadeId: g.unidadeSugerida };
  if (g.spaceIds.length === 1) return { tipo: 'COMUM' };
  return { tipo: 'NOVA', numero: '' };
}

function Resumo({ grupos, cores, unidades, numerosUsados, onVoltar, onAplicar, onCancelar }: Extract<PropsDividirPelasPortas, { etapa: 'RESUMO' }>) {
  const [escolhas, setEscolhas] = useState<EscolhaDoGrupo[]>(() => grupos.map(escolhaInicial));
  const trocar = (i: number, e: EscolhaDoGrupo) => setEscolhas((atual) => atual.map((x, k) => (k === i ? e : x)));
  /**
   * 07/12/2026: a unidade do grupo é um campo com BUSCA (com centenas de unidades o select não servia). O texto
   * digitado e ainda não escolhido na lista fica aqui (`null` = mostra a escolha) — e trava o Aplicar até escolher.
   */
  const [textos, setTextos] = useState<(string | null)[]>(() => grupos.map(() => null));
  const digitar = (i: number, t: string | null) => setTextos((atual) => atual.map((x, k) => (k === i ? t : x)));
  const escolher = (i: number, e: EscolhaDoGrupo, id: string) => {
    digitar(i, null);
    if (id === COMUM) trocar(i, { tipo: 'COMUM' });
    else if (id === NOVA) trocar(i, e.tipo === 'NOVA' ? e : { tipo: 'NOVA', numero: '' });
    else trocar(i, { tipo: 'UNIDADE', unidadeId: id });
  };
  const nomeDaEscolha = (e: EscolhaDoGrupo) => (e.tipo === 'NOVA' ? 'Nova unidade' : e.tipo === 'COMUM' ? 'Área comum' : (unidades.find((u) => u.id === e.unidadeId)?.rotulo ?? ''));
  /** As fixas no topo, a unidade que os cômodos do grupo já têm logo depois, o resto na ordem do estudo. */
  const opcoesDoGrupo = (g: GrupoPelasPortas) => [
    { id: NOVA, name: 'Nova unidade' },
    { id: COMUM, name: 'Área comum' },
    ...[...unidades].sort((a, b) => Number(b.id === g.unidadeSugerida) - Number(a.id === g.unidadeSugerida)).map((u) => ({ id: u.id, name: u.rotulo })),
  ];

  const motivo = (() => {
    const solto = textos.findIndex((t) => t !== null);
    if (solto >= 0) return `Escolha na lista a unidade do grupo ${letraDoGrupo(solto)}`;
    const vistos = new Set<string>();
    for (let i = 0; i < escolhas.length; i++) {
      const e = escolhas[i];
      if (e.tipo !== 'NOVA') continue;
      const n = e.numero.trim();
      if (!n) return `Informe o número da unidade nova do grupo ${letraDoGrupo(i)}`;
      if (n.length > MAX_NUMERO_DE_UNIDADE) return `O número da unidade nova do grupo ${letraDoGrupo(i)} passa de ${MAX_NUMERO_DE_UNIDADE} caracteres`;
      if (numerosUsados.has(n)) return `A unidade ${n} já existe no estudo — escolha-a na lista ou use outro número`;
      if (vistos.has(n)) return `Dois grupos com a mesma unidade nova ${n}`;
      vistos.add(n);
    }
    return null;
  })();

  const linhas = grupos.map((g, i) => ({ g, i }));
  return (
    <>
      <p className="text-sm text-gray-700">
        {grupos.length === 1 ? '1 grupo' : `${grupos.length} grupos`} de cômodos ligados por porta, cada um com uma cor na planta. Escolha a unidade de cada um.
      </p>
      <div className="flex flex-wrap gap-2">
        <span title={motivo ?? undefined}>
          <button type="button" disabled={motivo != null} onClick={() => onAplicar(escolhas)} aria-label="Aplicar a divisão" className={BOTAO_PRIMARIO}>
            Aplicar
          </button>
        </span>
        <button type="button" onClick={onVoltar} className={BOTAO_SECUNDARIO}>
          Voltar à área comum
        </button>
        <button type="button" onClick={onCancelar} aria-label="Cancelar a divisão" className={BOTAO_SECUNDARIO}>
          Cancelar
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto">
        <StandardTable<{ g: GrupoPelasPortas; i: number }>
          columns={COLUNAS}
          storageKey="blueprint:dividir-pelas-portas"
          rows={linhas}
          rowKey={(l) => String(l.i)}
          renderCell={(key, { g, i }) => {
            const e = escolhas[i];
            switch (key) {
              case 'grupo':
                return (
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-gray-900">
                    <span aria-hidden="true" className="h-3 w-3 rounded-full border border-gray-400" style={{ backgroundColor: cores[i % cores.length] }} />
                    {letraDoGrupo(i)}
                  </span>
                );
              case 'comodos':
                return <span className="text-sm text-gray-800">{g.rotulos.join(', ')}</span>;
              case 'area':
                return <span className="text-sm tabular-nums text-gray-800">{m2(g.areaMm2)} m²</span>;
              case 'unidade':
                return (
                  <div className="flex flex-col gap-1">
                    <CreatableCombobox
                      ariaLabel={`Unidade do grupo ${letraDoGrupo(i)}`}
                      value={textos[i] ?? nomeDaEscolha(e)}
                      selectedId={textos[i] !== null ? null : e.tipo === 'UNIDADE' ? e.unidadeId : e.tipo}
                      options={opcoesDoGrupo(g)}
                      onTextChange={(t) => {
                        // O nome EXATO de uma opção já é a escolha (07/12/2026): sem isto o Aplicar só ligava no
                        // blur, e o primeiro clique nele (botão ainda desligado) se perdia. Exato SEM aparar (o espaço
                        // de quem segue digitando não é engolido) e de uma opção só (homônimo fica para a lista).
                        const iguais = opcoesDoGrupo(g).filter((o) => semAcento(o.name) === semAcento(t));
                        const exata = iguais.length === 1 ? iguais[0] : undefined;
                        if (exata) escolher(i, e, exata.id);
                        else digitar(i, t);
                      }}
                      onSelect={(o) => escolher(i, e, o.id)}
                      placeholder="Buscar a unidade"
                      avisoSemVinculo="Escolha a unidade na lista."
                    />
                    {e.tipo === 'NOVA' && (
                      <input
                        aria-label={`Número da nova unidade do grupo ${letraDoGrupo(i)}`}
                        value={e.numero}
                        placeholder={EXEMPLO_DE_NUMERO}
                        maxLength={MAX_NUMERO_DE_UNIDADE}
                        onChange={(ev) => trocar(i, { tipo: 'NOVA', numero: ev.target.value })}
                        className={CAMPO_NA_CELULA}
                      />
                    )}
                  </div>
                );
              default:
                return null;
            }
          }}
        />
      </div>
    </>
  );
}
