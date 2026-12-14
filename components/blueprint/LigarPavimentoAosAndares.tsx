/**
 * "LIGAR AOS ANDARES DO EMPREENDIMENTO" — menu ⋮ do pavimento, seção Pavimentos (14/12/2026).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0.3). O "Importar do Empreendimento" liga os
 * pavimentos que ele cria ou casa pelo nome; este Sheet liga os outros — o caso real (Garden) tem o desenho das duas
 * torres num pavimento chamado só "Térreo". Marcar andares de duas torres torna o pavimento COMPARTILHADO: as torres
 * estão desenhadas juntas, e a torre de cada peça sai da unidade ou do contorno.
 *
 * Cada andar é de UM pavimento: marcar um andar que hoje aponta para outro pavimento o tira de lá (a linha diz qual).
 * A conta: `religarPavimento` em `utils/blueprintAndaresNaPlanta.ts`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { useToast } from '../../hooks/useToast';
import { religarPavimento, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';

interface Props {
  /** O pavimento a ligar; null = fechado. */
  pavimento: { uid: string; nome: string } | null;
  onFechar: () => void;
  /** null = ainda lendo. */
  torres: TorreDosVinculos[] | null;
  /** uid → nome dos pavimentos da planta (para "hoje: Pavimento X"). */
  nomeDoPavimento: (uid: string) => string | null;
  onGravar: (mudancas: ReadonlyMap<string, ReadonlyMap<number, string>>) => Promise<void>;
  /** Leitor do estudo: vê, não grava. */
  somenteLeitura?: boolean;
  /**
   * Os andares que o pavimento desenha pelas unidades ligadas que estão nele (`andaresPelasUnidades`): marcados ao abrir
   * um pavimento ainda sem andar ligado. Ausente = nenhuma sugestão.
   */
  sugestao?: (pavimentoUid: string) => { torreId: string; andar: number; unidades: string[] }[];
}

const chave = (torreId: string, andar: number) => `${torreId}:${andar}`;

export default function LigarPavimentoAosAndares({ pavimento, onFechar, torres, nomeDoPavimento, onGravar, somenteLeitura, sugestao }: Props) {
  const { showToast } = useToast();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);

  // Ao abrir (ou trocar de pavimento), começa pelo que está gravado — ou, sem nada gravado, pela sugestão das unidades.
  const sugeridos = useMemo(() => {
    if (!pavimento || !torres || !sugestao) return [];
    const ligado = torres.some((t) => [...t.vinculos.values()].includes(pavimento.uid));
    return ligado ? [] : sugestao(pavimento.uid).filter((g) => torres.some((t) => t.torreId === g.torreId && t.andaresDoCadastro.some((a) => a.numero === g.andar)));
  }, [pavimento, torres, sugestao]);
  const inicial = useMemo(() => {
    const s = new Set<string>();
    if (!pavimento || !torres) return s;
    for (const t of torres) for (const [n, uid] of t.vinculos) if (uid === pavimento.uid) s.add(chave(t.torreId, n));
    for (const g of sugeridos) s.add(chave(g.torreId, g.andar));
    return s;
  }, [pavimento, torres, sugeridos]);
  useEffect(() => setMarcados(new Set(inicial)), [inicial]);

  const mudancas = useMemo(() => {
    if (!pavimento || !torres) return new Map<string, Map<number, string>>();
    const lista = torres.flatMap((t) => t.andaresDoCadastro.filter((a) => marcados.has(chave(t.torreId, a.numero))).map((a) => ({ torreId: t.torreId, andar: a.numero })));
    return religarPavimento(torres, pavimento.uid, lista);
  }, [pavimento, torres, marcados]);

  const motivo = somenteLeitura
    ? 'Você é leitor deste estudo: pode ver tudo, mas não alterar.'
    : !torres
      ? 'Carregando as torres do Empreendimento…'
      : gravando
        ? 'Aguarde: gravando'
        : mudancas.size === 0
          ? 'Nada mudou'
          : null;

  const alternar = (k: string) =>
    setMarcados((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  async function salvar() {
    if (motivo) return;
    setGravando(true);
    try {
      await onGravar(mudancas);
      showToast(marcados.size === 0 ? `${pavimento?.nome} ficou sem andar ligado.` : `${pavimento?.nome} ligado aos andares marcados.`, 'success');
      onFechar();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setGravando(false);
    }
  }

  const torresMarcadas = new Set([...marcados].map((k) => k.split(':')[0]));

  return (
    <Sheet open={!!pavimento} onClose={onFechar} size="md">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Ligar aos andares do Empreendimento</SheetTitle>
        <SheetDescription>
          Marque os andares que o pavimento &quot;{pavimento?.nome}&quot; desenha. Andares de duas torres = as torres estão desenhadas juntas neste
          pavimento.
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        {!torres && <p className="text-sm text-gray-600">Carregando as torres do Empreendimento…</p>}
        {torres && torres.length === 0 && <p className="text-sm text-gray-600">O Empreendimento ligado a esta planta não tem torres.</p>}
        {torresMarcadas.size > 1 && (
          <p className="mb-4 rounded-md bg-violet-50 px-3 py-2 text-xs text-violet-800" data-testid="aviso-compartilhado">
            Pavimento compartilhado: a torre de cada peça sai da unidade (ligada ao Comercial), da escolha na tela de Ambientes,
            do andar de baixo ou de cima (pela prumada) ou dos ambientes vizinhos.
          </p>
        )}
        {sugeridos.length > 0 && (
          <p className="mb-4 rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-900" data-testid="sugestao-pelas-unidades">
            Marcados pelas unidades ligadas deste pavimento:{' '}
            {sugeridos
              .map((g) => {
                const t = torres?.find((x) => x.torreId === g.torreId);
                const andar = t?.andaresDoCadastro.find((a) => a.numero === g.andar)?.nome ?? `andar ${g.andar}`;
                return `${t?.nome ?? 'Torre'} · ${andar} (${g.unidades.join(', ')})`;
              })
              .join('; ')}
            . Confira e salve.
          </p>
        )}
        <div className="space-y-5">
          {(torres ?? []).map((t) => (
            <fieldset key={t.torreId}>
              <legend className="text-sm font-medium text-gray-900">{t.nome}</legend>
              <ul className="mt-2 space-y-1">
                {t.andaresDoCadastro.map((a) => {
                  const k = chave(t.torreId, a.numero);
                  const hoje = t.vinculos.get(a.numero);
                  const outro = hoje && hoje !== pavimento?.uid ? nomeDoPavimento(hoje) ?? 'outro pavimento' : null;
                  return (
                    <li key={k}>
                      <label className="flex items-center gap-2 text-sm text-gray-800">
                        <input type="checkbox" checked={marcados.has(k)} disabled={somenteLeitura} onChange={() => alternar(k)} />
                        <span>{a.nome}</span>
                        {outro && (
                          <span className={`text-xs ${marcados.has(k) ? 'text-amber-700' : 'text-gray-500'}`}>
                            {marcados.has(k) ? `sai de "${outro}"` : `hoje: ${outro}`}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}
        </div>
      </SheetPanel>
      <SheetFooter>
        <button type="button" onClick={onFechar} className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Cancelar
        </button>
        <span title={motivo ?? undefined}>
          <button
            type="button"
            disabled={motivo != null}
            onClick={() => void salvar()}
            className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Salvar
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}
