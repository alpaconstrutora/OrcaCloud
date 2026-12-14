/**
 * SELETOR DE TIPO — "aplicar tipo…" e "salvar tipo" para estrutura, ponto de
 * instalação, escada e telhado (18/09/2026, E1.1).
 *
 * É o bloco de tipos de `PainelCamadasParede`, generalizado: um `<select>` que
 * APLICA (copia as propriedades do tipo para a peça, num comando só) e um botão
 * que SALVA a peça atual como tipo, com o nome digitado inline — nunca
 * `window.prompt` (§14 do guia). O catálogo é da organização
 * (`blueprintElementTypeService`); a peça continua carregando os valores
 * copiados, e "N peças com esta assinatura" é o vínculo que existe.
 *
 * Falhar em carregar o catálogo não derruba o painel: os tipos são
 * conveniência, e a peça se edita à mão sem eles.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookmarkPlus } from 'lucide-react';
import { forEachTargetOrg, useOrgContext, useOrgWriteTarget } from '../../hooks/useOrgContext';
import { useAbrirModelo } from './abrirModeloContexto';
import { listElementTypes, saveElementType, type TipoDeElemento } from '../../services/blueprintElementTypeService';
import {
  ROTULO_DA_FAMILIA_DE_TIPO,
  assinaturaDoTipo,
  nomeSugeridoDoTipo,
  resumoDoTipo,
  type FamiliaDeTipo,
  type PropriedadesDoTipo,
} from '../../utils/blueprintTipos';

interface Props {
  familia: FamiliaDeTipo;
  /** As propriedades da peça selecionada — o que "Salvar tipo" grava. */
  atual: PropriedadesDoTipo;
  /**
   * Copia as propriedades do tipo escolhido para a peça (um comando, um Ctrl+Z). O `nome` é o do tipo escolhido —
   * guarda-corpo, muro e vaga o gravam na peça (`modelo`, kernel 0.117.0).
   */
  onAplicar: (propriedades: PropriedadesDoTipo, nome: string) => void;
  /** Como o seletor chama o item: "tipo" (padrão) ou "modelo" (Modelos de componentes, 09/12/2026). */
  nomeDoItem?: 'tipo' | 'modelo';
  /** Quantas peças do desenho têm exatamente esta assinatura (a própria inclusive). */
  comAMesmaAssinatura?: number;
  /** Frente 3c: só os modelos que servem à peça (o mesmo tipo de base — `modelosParaAPeca`). Ausente = todos. */
  filtrar?: (t: TipoDeElemento) => boolean;
  /** Frente 3c: o nome do modelo gravado na peça (`modelo`) — dito abaixo do select e alvo do lote. */
  modeloDaPeca?: string;
  /**
   * Frente 3c, decisão do usuário (opção B): "Aplicar <modelo> às N peças deste tipo sem modelo". Aparece quando a peça
   * tem modelo; `onAplicar` recebe as propriedades do modelo no cadastro. Desligado, diz o motivo.
   */
  lote?: { quantas: number; onAplicar: (propriedades: PropriedadesDoTipo, nome: string) => void };
}

export default function SeletorDeTipo({ familia, atual, onAplicar, comAMesmaAssinatura, nomeDoItem = 'tipo', filtrar, modeloDaPeca, lote }: Props) {
  const Item = nomeDoItem === 'modelo' ? 'Modelo' : 'Tipo';
  const { orgId } = useOrgContext();
  const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
  const [todos, setTodos] = useState<TipoDeElemento[]>([]);
  /** null = carregando; o motivo do lote não pode dizer "não está no cadastro" antes de o cadastro chegar. */
  const [carregado, setCarregado] = useState<'ok' | 'falhou' | null>(null);
  const tipos = filtrar ? todos.filter(filtrar) : todos;
  const [nomeDoTipo, setNomeDoTipo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const carregar = useCallback(() => {
    listElementTypes(orgId, familia)
      .then((lista) => {
        if (!vivo.current) return;
        setTodos(lista);
        setCarregado('ok');
      })
      .catch(() => {
        if (!vivo.current) return;
        setTodos([]);
        setCarregado('falhou');
      });
  }, [orgId, familia]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const assinaturaAtual = assinaturaDoTipo(atual);
  // O tipo que a peça JÁ é, se houver — dito no texto abaixo do select, NÃO como valor dele: com o select já nele, escolher
  // o mesmo tipo não dispara change no navegador, e reaplicar nunca acontecia (guarda-corpo novo com a assinatura da
  // semente não recebia as peças dela — revisão final do guarda-corpo por peças, 10/12/2026).
  const tipoAtual = tipos.find((t) => assinaturaDoTipo(t.propriedades) === assinaturaAtual) ?? null;
  const doLote = modeloDaPeca ? (tipos.find((t) => t.nome === modeloDaPeca) ?? null) : null;
  // "Editar modelo" (14/12/2026): o modelo da peça (pelo nome; sem nome, o de mesma assinatura), se está no cadastro.
  // Só para modelo — o tipo de ponto de instalação não mora em Gerenciar › Modelos.
  const abrirModelo = useAbrirModelo();
  const modeloParaEditar = nomeDoItem === 'modelo' && abrirModelo ? (modeloDaPeca ? doLote : tipoAtual) : null;
  const motivoDoLote = !lote || !modeloDaPeca
    ? null
    : carregado === null
      ? 'Carregando o cadastro de modelos…'
      : carregado === 'falhou'
        ? 'O cadastro de modelos não carregou'
        : !doLote
          ? `O ${nomeDoItem} ${modeloDaPeca} não está mais no cadastro`
          : lote.quantas === 0
            ? `Nenhuma outra peça deste tipo sem ${nomeDoItem}`
            : null;

  async function salvar(nome: string) {
    if (!nome.trim()) return;
    setNomeDoTipo(null);
    const target = await resolveWriteOrg('all-allowed');
    if (!target) return;
    const { ok, failed } = await forEachTargetOrg(target, (org) => saveElementType(org, nome.trim(), atual));
    setAviso(
      failed.length === 0 ? (ok > 1 ? `${Item} salvo em ${ok} organizações.` : `${Item} salvo.`) : `Salvo em ${ok}; ${failed.length} falharam.`,
    );
    carregar();
  }

  const rotuloFamilia = ROTULO_DA_FAMILIA_DE_TIPO[familia];
  return (
    <div className="mt-2 rounded-[10px] border border-slate-200 bg-white p-2.5" data-testid={`seletor-de-tipo-${familia.toLowerCase()}`}>
      <div className="flex items-center gap-1.5">
        <select
          value=""
          onChange={(e) => {
            const t = tipos.find((x) => x.id === e.target.value);
            // Cópia, e não o objeto do catálogo: editar a peça depois não pode
            // reescrever o tipo por referência compartilhada.
            if (t) onAplicar({ ...t.propriedades }, t.nome);
          }}
          disabled={tipos.length === 0}
          aria-label={`Aplicar um ${nomeDoItem} de ${rotuloFamilia} salvo`}
          title={tipos.length === 0 ? `Nenhum ${nomeDoItem} salvo ainda nesta organização` : `Copia as propriedades do ${nomeDoItem} para esta peça`}
          className="h-8 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-400 enabled:hover:border-gray-400"
        >
          <option value="">{tipos.length === 0 ? `Nenhum ${nomeDoItem} salvo` : tipoAtual ? `Trocar de ${nomeDoItem}…` : `Aplicar ${nomeDoItem}…`}</option>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome} — {resumoDoTipo(t.propriedades)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setNomeDoTipo(nomeSugeridoDoTipo(atual))}
          title={`Guarda estas propriedades como ${nomeDoItem} de ${rotuloFamilia}, para reaplicar em outras peças`}
          className="flex h-8 shrink-0 items-center gap-1 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 active:scale-95"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Salvar {nomeDoItem}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        {modeloDaPeca ? (
          <>
            {Item} <strong>{modeloDaPeca}</strong>
          </>
        ) : tipoAtual ? (
          <>
            {Item} <strong>{tipoAtual.nome}</strong>
          </>
        ) : (
          `Sem ${nomeDoItem} salvo com estas propriedades`
        )}
        {comAMesmaAssinatura != null && comAMesmaAssinatura > 0 && (
          <>
            {' · '}
            {comAMesmaAssinatura === 1 ? 'só esta peça' : `${comAMesmaAssinatura} peças iguais no desenho`}
          </>
        )}
        {modeloParaEditar && abrirModelo && (
          <>
            {' · '}
            <button
              type="button"
              onClick={() => abrirModelo(familia, modeloParaEditar.nome)}
              title={`Abre ${modeloParaEditar.nome} em Gerenciar › Modelos — editar o modelo pergunta se atualiza as peças`}
              className="font-medium text-blue-700 underline-offset-2 transition-colors hover:text-blue-800 hover:underline pointer-coarse:-my-1.5 pointer-coarse:py-1.5"
            >
              Editar modelo
            </button>
          </>
        )}
      </p>
      {nomeDoTipo !== null && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <input
            autoFocus
            value={nomeDoTipo}
            onChange={(e) => setNomeDoTipo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void salvar(nomeDoTipo);
              if (e.key === 'Escape') setNomeDoTipo(null);
            }}
            aria-label={`Nome do ${nomeDoItem} de ${rotuloFamilia}`}
            className="h-8 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 enabled:hover:border-gray-400"
          />
          <button
            type="button"
            onClick={() => void salvar(nomeDoTipo)}
            disabled={!nomeDoTipo.trim()}
            className="h-8 shrink-0 rounded-[6px] bg-blue-600 px-2.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-40"
          >
            Salvar
          </button>
          <button
            type="button"
            onClick={() => setNomeDoTipo(null)}
            className="h-8 shrink-0 px-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-700"
          >
            Cancelar
          </button>
        </div>
      )}
      {lote && modeloDaPeca && (
        <div className="mt-1.5">
          <span title={motivoDoLote ?? undefined} className="inline-block">
            <button
              type="button"
              disabled={motivoDoLote != null}
              onClick={() => doLote && lote.onAplicar({ ...doLote.propriedades }, doLote.nome)}
              className="h-8 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Aplicar {modeloDaPeca} {lote.quantas === 1 ? 'à 1 peça' : `às ${lote.quantas} peças`} deste tipo sem {nomeDoItem}
            </button>
          </span>
          {motivoDoLote && <p className="mt-1 text-[11px] text-slate-600">{motivoDoLote}</p>}
        </div>
      )}
      {aviso && <p className="mt-1.5 text-[11px] text-emerald-700">{aviso}</p>}
      {orgTargetModal}
    </div>
  );
}
