/**
 * CAMPOS DE DESENHO DO MATERIAL (16/12/2026, materiais em Composições — C1).
 *
 * Os campos que dizem ao DESENHO como o material aparece e se comporta: fabricante, densidade, condutividade, função,
 * espessura padrão, cor, padrão de corte e de superfície (como no Revit) e opacidade no 3D. Um lugar só para os dois
 * formulários que os editam: Planta › Gerenciar › Materiais (até a C5) e Engenharia › Composições › insumo
 * ("Propriedades de desenho"). Devolve os rótulos soltos, para caberem na grade de quem chama.
 *
 * Plano: docs/planos/2026-12-16-materiais-em-composicoes.md.
 */
import React from 'react';
import { ESCALA_MAX_DA_HACHURA_PCT, ESCALA_MIN_DA_HACHURA_PCT, FUNCOES_DE_CAMADA, PADROES_DE_MATERIAL, ROTULO_DO_PADRAO_DE_MATERIAL, type FuncaoCamada, type HachuraDaCamada, type PadraoDeMaterial } from '../../utils/blueprintKernel';
import type { DadosDeDesenho } from '../../utils/blueprintMateriais';

export const ROTULO_DA_FUNCAO: Record<FuncaoCamada, string> = { ESTRUTURAL: 'Estrutural', VEDACAO: 'Vedação', REVESTIMENTO: 'Revestimento', ISOLAMENTO: 'Isolamento', ACABAMENTO: 'Acabamento', CAMARA_AR: 'Câmara de ar' };

const CAMPO = 'h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm enabled:hover:border-gray-400';
const ROTULO = 'flex flex-col gap-1 text-xs font-medium text-slate-600';
const num = (v: number | null | undefined) => (v == null ? '' : String(v));

interface Props {
  valor: DadosDeDesenho;
  onMudar: (d: DadosDeDesenho) => void;
}

export default function CamposDeDesenhoDoMaterial({ valor, onMudar }: Props) {
  const mudar = (parcial: Partial<DadosDeDesenho>) => onMudar({ ...valor, ...parcial });
  // Hachura e opacidade moram em `propriedades`; trocar uma chave preserva as outras.
  const comPropriedade = (chave: string, v: unknown) => {
    const { [chave]: _antiga, ...resto } = valor.propriedades ?? {};
    mudar({ propriedades: v === undefined ? resto : { ...resto, [chave]: v } });
  };
  const hachura = (valor.propriedades?.hachura ?? null) as HachuraDaCamada | null;
  const superficie = (valor.propriedades?.hachuraSuperficie ?? null) as HachuraDaCamada | null;
  const opacidade = valor.propriedades?.opacidadePct;

  return (
    <>
      <label className={`col-span-2 ${ROTULO}`}>
        Fabricante
        <input value={valor.fabricante ?? ''} onChange={(e) => mudar({ fabricante: e.target.value || null })} aria-label="Fabricante do material" className={CAMPO} />
      </label>
      <label className={ROTULO}>
        Densidade (kg/m³)
        <input type="number" min={0} step={1} value={num(valor.densidadeKgM3)} onChange={(e) => mudar({ densidadeKgM3: e.target.value === '' ? null : Number(e.target.value) })} aria-label="Densidade do material" className={CAMPO} />
      </label>
      <label className={ROTULO}>
        Condutividade λ (W/m·K)
        <input type="number" min={0} step={0.001} value={num(valor.condutividadeWmK)} onChange={(e) => mudar({ condutividadeWmK: e.target.value === '' ? null : Number(e.target.value) })} aria-label="Condutividade do material" className={CAMPO} />
      </label>
      <label className={ROTULO}>
        Função construtiva
        <select value={valor.funcao ?? ''} onChange={(e) => mudar({ funcao: (e.target.value || null) as FuncaoCamada | null })} aria-label="Função construtiva do material" className={CAMPO}>
          <option value="">—</option>
          {FUNCOES_DE_CAMADA.map((f) => (
            <option key={f} value={f}>{ROTULO_DA_FUNCAO[f]}</option>
          ))}
        </select>
      </label>
      <label className={ROTULO}>
        Espessura padrão (mm)
        <input type="number" min={1} step={1} value={num(valor.espessuraPadraoMm)} onChange={(e) => mudar({ espessuraPadraoMm: e.target.value === '' ? null : Number(e.target.value) })} aria-label="Espessura padrão do material" className={CAMPO} />
      </label>
      <label className={ROTULO}>
        Cor no desenho
        <span className="flex items-center gap-2">
          <input type="color" value={valor.cor ?? '#e2e8f0'} onChange={(e) => mudar({ cor: e.target.value })} aria-label="Cor do material" className="h-9 w-12 rounded border border-slate-300" />
          <button type="button" onClick={() => mudar({ cor: null })} className="text-xs text-slate-500 underline-offset-2 hover:underline">padrão da função</button>
        </span>
      </label>
      {/* Padrão de CORTE (planta e corte) e padrão de SUPERFÍCIE (fachada e 3D), como no Revit — mesma forma, chaves próprias. */}
      {([
        { chave: 'hachura', nome: 'corte', atual: hachura },
        { chave: 'hachuraSuperficie', nome: 'superfície', atual: superficie },
      ] as const).map(({ chave, nome, atual }) => (
        <React.Fragment key={chave}>
          <label className={ROTULO}>
            Padrão de {nome}
            <select
              value={atual?.padrao ?? ''}
              onChange={(e) => comPropriedade(chave, e.target.value ? { padrao: e.target.value as PadraoDeMaterial, escalaPct: atual?.escalaPct ?? 100, rotacaoGraus: atual?.rotacaoGraus ?? 0 } : undefined)}
              aria-label={`Padrão de ${nome} do material`}
              className={CAMPO}
            >
              <option value="">Nenhum</option>
              {PADROES_DE_MATERIAL.map((p) => (
                <option key={p} value={p}>{ROTULO_DO_PADRAO_DE_MATERIAL[p]}</option>
              ))}
            </select>
          </label>
          {atual && (
            <>
              <label className={ROTULO}>
                Escala do padrão de {nome} (%)
                <input type="number" min={ESCALA_MIN_DA_HACHURA_PCT} max={ESCALA_MAX_DA_HACHURA_PCT} step={1} value={num(atual.escalaPct)} onChange={(e) => comPropriedade(chave, { ...atual, escalaPct: Number(e.target.value) })} aria-label={`Escala do padrão de ${nome} (%)`} className={CAMPO} />
              </label>
              <label className={ROTULO}>
                Giro do padrão de {nome} (°)
                <input type="number" min={0} max={359} step={1} value={num(atual.rotacaoGraus)} onChange={(e) => comPropriedade(chave, { ...atual, rotacaoGraus: Number(e.target.value) })} aria-label={`Giro do padrão de ${nome} (°)`} className={CAMPO} />
              </label>
            </>
          )}
        </React.Fragment>
      ))}
      <label className={ROTULO}>
        Opacidade no 3D (%)
        <input type="number" min={10} max={100} step={1} value={typeof opacidade === 'number' ? String(opacidade) : ''} onChange={(e) => comPropriedade('opacidadePct', e.target.value === '' ? undefined : Number(e.target.value))} aria-label="Opacidade no 3D (%)" placeholder="100" className={CAMPO} />
      </label>
    </>
  );
}
