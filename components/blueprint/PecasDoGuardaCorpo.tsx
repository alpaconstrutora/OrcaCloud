/**
 * GUARDA-CORPO POR PEÇAS (10/12/2026 — `docs/planos/2026-12-10-guarda-corpo-pecas.md`): a seção "Peças" — a lista
 * editável de peças do guarda-corpo (corrimão, montante, vidro, rodapé, travessa, chapim… ou qualquer outra). Incluir é
 * escolher o ARRANJO (contínua, repetida, painel) e as medidas, no drawer. Serve ao painel da peça selecionada e ao
 * cadastro de modelos (Modelos de componentes › Guarda-corpos): quem monta decide o que `onMudar` grava.
 *
 * Cada mudança é UMA chamada de `onMudar` com a lista inteira (no painel, um `SetGuardaCorpoProps` — um desfazer);
 * `null` = sem lista (o desenho simples de sempre).
 */
import React, { useState } from 'react';
import { AlertTriangle, Pencil, Plus } from 'lucide-react';
import { MAX_PECAS_DO_GUARDA_CORPO, type ArranjoDePeca, type MaterialDeGuardaCorpo, type PecaDoGuardaCorpo, type TipoDeGuardaCorpo } from '../../utils/blueprintKernel';
import { alturaResolvida, pecaTemTamanho, pecasPadrao } from '../../utils/blueprintGuardaCorpoPecas';
import type { Material } from '../../utils/blueprintMateriais';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import SeletorDeMaterial from './SeletorDeMaterial';

interface Props {
  pecas: readonly PecaDoGuardaCorpo[] | undefined;
  tipo: TipoDeGuardaCorpo;
  vedacao: MaterialDeGuardaCorpo;
  alturaMm: number;
  espessuraMm?: number;
  materiais: readonly Material[];
  onMudar: (pecas: PecaDoGuardaCorpo[] | null) => void;
}

const ROTULO_DO_ARRANJO: Record<ArranjoDePeca, string> = { CONTINUA: 'Contínua', REPETIDA: 'Repetida', PAINEL: 'Painel' };
const AJUDA_DO_ARRANJO: Record<ArranjoDePeca, string> = {
  CONTINUA: 'Perfil que corre o guarda-corpo inteiro (corrimão, travessa, rodapé, chapim). Orçada em m.',
  REPETIDA: 'Uma em cada ponta e canto, e no meio a cada no máximo o espaçamento (montante, balaústre, suporte). Orçada em un.',
  PAINEL: 'Preenche o trecho entre duas alturas (vidro, chapa, mureta, tela). Orçada em m².',
};
const UNIDADES_DO_ARRANJO: Record<ArranjoDePeca, readonly string[]> = { CONTINUA: ['m', 'un'], REPETIDA: ['un'], PAINEL: ['m²', 'un'] };

// 510 px com as ações: cabe na coluna do editor de modelos sem rolar na horizontal (12/12/2026).
const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Peça', width: 120 },
  { key: 'arranjo', label: 'Arranjo', width: 84 },
  { key: 'medidas', label: 'Medidas', width: 140 },
  { key: 'material', label: 'Material', width: 90 },
];

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO =
  'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400';
const BOTAO =
  'inline-flex h-8 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-700 enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50';

const cm = (mm: number) => String(Math.round(mm / 10));
const altura = (a: PecaDoGuardaCorpo['de']) => (a.ref === 'PISO' ? `${a.mm} do piso` : a.mm === 0 ? 'topo' : `${a.mm} abaixo do topo`);
const medidas = (p: PecaDoGuardaCorpo) =>
  `${altura(p.de)} → ${altura(p.ate)} · ${p.larguraMm} mm${p.arranjo === 'REPETIDA' ? ` · a cada ${p.espacamentoMm} mm` : ''}`;

interface Formulario {
  /** A peça editada; `null` = nova. */
  peca: PecaDoGuardaCorpo | null;
  nome: string;
  arranjo: ArranjoDePeca;
  deMm: string;
  deRef: 'PISO' | 'TOPO';
  ateMm: string;
  ateRef: 'PISO' | 'TOPO';
  larguraMm: string;
  comprimentoMm: string;
  espacamentoMm: string;
  material: string;
}

const NOVA: Omit<Formulario, 'peca'> = { nome: '', arranjo: 'CONTINUA', deMm: '0', deRef: 'PISO', ateMm: '0', ateRef: 'TOPO', larguraMm: '40', comprimentoMm: '40', espacamentoMm: '1200', material: '' };

export default function PecasDoGuardaCorpo({ pecas, tipo, vedacao, alturaMm, espessuraMm, materiais, onMudar }: Props) {
  const confirm = useConfirm();
  const [form, setForm] = useState<Formulario | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const lista = pecas ?? [];
  const temLista = lista.length > 0;
  const cheia = lista.length >= MAX_PECAS_DO_GUARDA_CORPO;
  const padrao = () => pecasPadrao(tipo, vedacao, alturaMm, espessuraMm);
  const semTamanho = lista.filter((p) => !pecaTemTamanho(p, alturaMm));

  const abrir = (p: PecaDoGuardaCorpo | null) => {
    setErro(null);
    setForm(
      p
        ? { peca: p, nome: p.nome, arranjo: p.arranjo, deMm: String(p.de.mm), deRef: p.de.ref, ateMm: String(p.ate.mm), ateRef: p.ate.ref, larguraMm: String(p.larguraMm), comprimentoMm: String(p.comprimentoMm ?? 40), espacamentoMm: String(p.espacamentoMm ?? 1200), material: p.material ?? '' }
        : { peca: null, ...NOVA },
    );
  };

  const salvar = () => {
    if (!form) return;
    const inteiro = (texto: string, min: number) => {
      const v = Number(texto.replace(',', '.'));
      return Number.isInteger(v) && v >= min ? v : null;
    };
    const nome = form.nome.trim();
    if (!nome) return setErro('Dê um nome à peça.');
    const de = inteiro(form.deMm, 0);
    const ate = inteiro(form.ateMm, 0);
    const largura = inteiro(form.larguraMm, 1);
    if (de === null || ate === null) return setErro('Início e fim: números inteiros de mm, a partir de 0.');
    if (largura === null) return setErro('Largura: número inteiro de mm, maior que 0.');
    const repetida = form.arranjo === 'REPETIDA';
    const comprimento = repetida ? inteiro(form.comprimentoMm, 1) : null;
    const espacamento = repetida ? inteiro(form.espacamentoMm, 50) : null;
    if (repetida && comprimento === null) return setErro('Comprimento: número inteiro de mm, maior que 0.');
    if (repetida && espacamento === null) return setErro('Espaçamento: número inteiro de mm, a partir de 50.');
    // O kernel recusa a 13ª peça; o botão já desliga, e aqui a conta fecha também (o cadastro não tem kernel na frente).
    if (!form.peca && lista.length >= MAX_PECAS_DO_GUARDA_CORPO) return setErro(`No máximo ${MAX_PECAS_DO_GUARDA_CORPO} peças por guarda-corpo.`);
    const id = form.peca?.id ?? `p${Math.max(0, ...lista.map((p) => Number(p.id.replace(/^p/, '')) || 0)) + 1}`;
    const peca: PecaDoGuardaCorpo = {
      id,
      nome,
      arranjo: form.arranjo,
      de: { ref: form.deRef, mm: de },
      ate: { ref: form.ateRef, mm: ate },
      larguraMm: largura,
      ...(repetida ? { comprimentoMm: comprimento!, espacamentoMm: espacamento! } : {}),
      ...(form.material ? { material: form.material } : {}),
    };
    const ini = alturaResolvida(peca.de, alturaMm);
    const fim = alturaResolvida(peca.ate, alturaMm);
    if (ini >= fim) return setErro(`A peça termina antes de começar com o guarda-corpo de ${cm(alturaMm)} cm.`);
    if (!pecaTemTamanho(peca, alturaMm)) return setErro(`A peça passa da altura do guarda-corpo de ${cm(alturaMm)} cm.`);
    onMudar(form.peca ? lista.map((p) => (p.id === id ? peca : p)) : [...lista, peca]);
    setForm(null);
  };

  const excluir = async (p: PecaDoGuardaCorpo) => {
    if (!(await confirm({ title: `Excluir ${p.nome}?`, message: 'A peça sai do desenho e do orçamento deste guarda-corpo.', confirmLabel: 'Excluir', variant: 'danger' }))) return;
    const resto = lista.filter((x) => x.id !== p.id);
    onMudar(resto.length ? resto : null);
  };
  const refazer = async () => {
    if (!(await confirm({ title: 'Refazer as peças pelo tipo?', message: 'A lista atual é trocada pela lista padrão do tipo de vedação, com os materiais em branco.', confirmLabel: 'Refazer', variant: 'warning' }))) return;
    onMudar(padrao());
  };
  const simples = async () => {
    if (!(await confirm({ title: 'Voltar ao desenho simples?', message: 'As peças e os materiais delas saem; o guarda-corpo volta a ser uma placa só.', confirmLabel: 'Voltar', variant: 'warning' }))) return;
    onMudar(null);
  };
  const fechar = () => setForm(null);

  return (
    <div className="mt-3" data-testid="pecas-do-guarda-corpo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-700">Peças</h4>
        <div className="flex flex-wrap items-center gap-1">
          {temLista ? (
            <>
              <button type="button" onClick={() => void simples()} className={BOTAO}>
                Voltar ao desenho simples
              </button>
              <button type="button" onClick={() => void refazer()} className={BOTAO}>
                Refazer pelo tipo
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onMudar(padrao())} className={BOTAO}>
              Detalhar peças
            </button>
          )}
          <span title={!temLista ? 'Detalhe as peças primeiro' : cheia ? `No máximo ${MAX_PECAS_DO_GUARDA_CORPO} peças por guarda-corpo` : undefined}>
            <button type="button" onClick={() => abrir(null)} disabled={!temLista || cheia} className={BOTAO}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Incluir peça
            </button>
          </span>
        </div>
      </div>
      {!temLista && <p className="mt-1 text-[11px] text-slate-500">Uma placa só. Detalhe as peças para escolher o material de cada uma (corrimão, montante, vidro…).</p>}
      {semTamanho.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {semTamanho.map((p) => (
            <li key={p.id} className="flex items-start gap-1 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{`${p.nome}: sem altura com o guarda-corpo de ${cm(alturaMm)} cm`}</span>
            </li>
          ))}
        </ul>
      )}
      {temLista && (
        <div className="mt-2">
          <StandardTable<PecaDoGuardaCorpo>
            columns={COLUNAS}
            storageKey="blueprint:pecas-do-guarda-corpo"
            rows={[...lista]}
            rowKey={(p) => p.id}
            dense
            bare
            actions={{
              label: 'Ações',
              width: 76,
              render: (p) => (
                <span className="flex items-center gap-1">
                  <ActionIconButton kind="edit" icon={<Pencil className="h-4 w-4" />} title={`Editar ${p.nome}`} onClick={() => abrir(p)} />
                  <ActionIconButton kind="delete" title={`Excluir ${p.nome}`} onClick={() => void excluir(p)} />
                </span>
              ),
            }}
            renderCell={(key, p) => {
              switch (key) {
                case 'nome':
                  return <span className="text-sm text-gray-800">{p.nome}</span>;
                case 'arranjo':
                  return <span className="text-sm text-gray-700">{ROTULO_DO_ARRANJO[p.arranjo]}</span>;
                case 'medidas':
                  return <span className="text-xs text-gray-700">{medidas(p)}</span>;
                case 'material':
                  return <span className="text-sm text-gray-700">{p.material ?? '—'}</span>;
                default:
                  return null;
              }
            }}
          />
        </div>
      )}

      <Sheet open={form !== null} onClose={fechar} size="md">
        <SheetHeader onClose={fechar}>
          <SheetTitle>{form?.peca ? `Editar ${form.peca.nome}` : 'Incluir peça'}</SheetTitle>
          <SheetDescription>Alturas em mm, do piso ou abaixo do topo do guarda-corpo ({cm(alturaMm)} cm).</SheetDescription>
        </SheetHeader>
        {form && (
          <SheetPanel className="p-6">
            {erro && (
              <p role="alert" className="mb-4 rounded-[10px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
                {erro}
              </p>
            )}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className={ROTULO} htmlFor="peca-nome">Nome</label>
                <input id="peca-nome" aria-label="Nome da peça" className={CAMPO} value={form.nome} maxLength={40} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Suporte" autoFocus />
              </div>
              <div className="space-y-1.5">
                <label className={ROTULO} htmlFor="peca-arranjo">Arranjo</label>
                <select id="peca-arranjo" aria-label="Arranjo da peça" className={CAMPO} value={form.arranjo} onChange={(e) => setForm({ ...form, arranjo: e.target.value as ArranjoDePeca })}>
                  {(Object.keys(ROTULO_DO_ARRANJO) as ArranjoDePeca[]).map((a) => (
                    <option key={a} value={a}>{ROTULO_DO_ARRANJO[a]}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500">{AJUDA_DO_ARRANJO[form.arranjo]}</p>
              </div>
              {(['de', 'ate'] as const).map((qual) => (
                <div key={qual} className="space-y-1.5">
                  <span className={ROTULO}>{qual === 'de' ? 'Começa em' : 'Termina em'}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={qual === 'de' ? 'Início da peça (mm)' : 'Fim da peça (mm)'}
                      className={CAMPO}
                      value={qual === 'de' ? form.deMm : form.ateMm}
                      onChange={(e) => setForm(qual === 'de' ? { ...form, deMm: e.target.value } : { ...form, ateMm: e.target.value })}
                    />
                    <select
                      aria-label={qual === 'de' ? 'Referência do início' : 'Referência do fim'}
                      className={CAMPO}
                      value={qual === 'de' ? form.deRef : form.ateRef}
                      onChange={(e) => setForm(qual === 'de' ? { ...form, deRef: e.target.value as 'PISO' | 'TOPO' } : { ...form, ateRef: e.target.value as 'PISO' | 'TOPO' })}
                    >
                      <option value="PISO">mm do piso</option>
                      <option value="TOPO">mm abaixo do topo</option>
                    </select>
                  </div>
                </div>
              ))}
              <div className="space-y-1.5">
                <label className={ROTULO} htmlFor="peca-largura">{form.arranjo === 'PAINEL' ? 'Espessura (mm)' : 'Largura (mm)'}</label>
                <input id="peca-largura" type="number" min={1} step={1} aria-label="Largura da peça (mm)" className={CAMPO} value={form.larguraMm} onChange={(e) => setForm({ ...form, larguraMm: e.target.value })} />
              </div>
              {form.arranjo === 'REPETIDA' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className={ROTULO} htmlFor="peca-comprimento">Comprimento (mm)</label>
                    <input id="peca-comprimento" type="number" min={1} step={1} aria-label="Comprimento da peça (mm)" className={CAMPO} value={form.comprimentoMm} onChange={(e) => setForm({ ...form, comprimentoMm: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <label className={ROTULO} htmlFor="peca-espacamento">Espaçamento máximo (mm)</label>
                    <input id="peca-espacamento" type="number" min={50} step={1} aria-label="Espaçamento máximo (mm)" className={CAMPO} value={form.espacamentoMm} onChange={(e) => setForm({ ...form, espacamentoMm: e.target.value })} />
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <span className={ROTULO}>Material</span>
                <div className="flex flex-wrap items-center gap-2">
                  {materiais.length > 0 ? (
                    <SeletorDeMaterial
                      materiais={materiais}
                      atual={form.material}
                      unidades={UNIDADES_DO_ARRANJO[form.arranjo]}
                      onEscolher={(m) => setForm({ ...form, material: m.codigo })}
                      onLimpar={() => setForm({ ...form, material: '' })}
                      ariaLabel="Material da peça"
                    />
                  ) : (
                    <span className="text-xs text-slate-500">Sem materiais na biblioteca da organização.</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">A cor, a hachura e a opacidade vêm do material; com ele, a peça entra no orçamento como linha própria.</p>
              </div>
            </div>
          </SheetPanel>
        )}
        <SheetFooter>
          <button type="button" onClick={fechar} className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button type="button" onClick={salvar} aria-label="Salvar peça" className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700">
            Salvar
          </button>
        </SheetFooter>
      </Sheet>
    </div>
  );
}
