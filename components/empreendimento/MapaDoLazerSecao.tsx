// components/empreendimento/MapaDoLazerSecao.tsx
//
// MAPA DO LAZER (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 05/12/2026). Pedido: o vídeo de
// referência mostra o lazer como implantação vista de cima, com pinos numerados; o pino abre a foto do espaço. Decisão
// do usuário (02/12/2026): "imagem enviada + pinos à mão" — aqui se sobe a implantação e se clica para pôr os pinos.
//
// Cada pino é uma área LAZER da aba Áreas comuns (o nome, a descrição e a área vêm de lá — o nome do espaço se edita
// num lugar só, como na landing da oportunidade) e leva a foto do espaço. Tudo grava na hora: não há "Salvar".
// O Espelho 3D dos portais do Corretor e do Investidor e o link do comprador mostram o mapa no botão Lazer.
import React from 'react';
import { ArrowDown, ArrowUp, Camera, Loader2, MapPinned, Upload, X } from 'lucide-react';
import SecaoTitulo from '../ui/SecaoTitulo';
import Button from '../ui/Button';
import ActionIconButton from '../ui/ActionIconButton';
import ImageDropzone from '../ui/ImageDropzone';
import ImagemComPinos from '../ui/ImagemComPinos';
import { useConfirm } from '../ui/confirm';
import { empreendimentoService } from '../../services/empreendimentoService';
import { empreendimentoMapasService, type MapaGravado, type PinoGravado } from '../../services/empreendimentoMapasService';

interface Props {
  empreendimentoId: string;
  organizationId: string;
  /** Motivo do modo só leitura (o mesmo do TowerEditor). */
  somenteLeitura?: string;
}

type Area = { id: string; nome: string };

const inputCls = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all enabled:hover:border-gray-400';
const TIPOS = 'image/jpeg,image/png,image/webp';
const SEM_AREA = 'Sem área de lazer: este pino não aparece no espelho.';

export const MapaDoLazerSecao: React.FC<Props> = ({ empreendimentoId, organizationId, somenteLeitura }) => {
  const confirm = useConfirm();
  const [mapa, setMapa] = React.useState<MapaGravado | null | undefined>(undefined);
  const [areas, setAreas] = React.useState<Area[] | null>(null);
  const [erroAoLer, setErroAoLer] = React.useState<string | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const [selecionado, setSelecionado] = React.useState<string | null>(null);
  const trocarImagemRef = React.useRef<HTMLInputElement>(null);
  const fotoRef = React.useRef<HTMLInputElement>(null);
  const pinoDaFoto = React.useRef<PinoGravado | null>(null);
  // O mapa de agora (não o do render em que a ação começou): duas ações seguidas não gravam uma por cima da outra.
  const atual = React.useRef<MapaGravado | null | undefined>(undefined);
  atual.current = mapa;

  React.useEffect(() => {
    let vivo = true;
    setMapa(undefined);
    setAreas(null);
    setErroAoLer(null);
    Promise.all([
      empreendimentoMapasService.mapaDoLazer(empreendimentoId),
      empreendimentoService.listCommonAreas(empreendimentoId),
    ])
      .then(([m, lista]) => {
        if (!vivo) return;
        setMapa(m);
        setAreas(lista.filter((a) => a.category === 'LAZER').map((a) => ({ id: a.id, nome: a.name })));
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        setMapa(null);
        setAreas([]);
        setErroAoLer(e instanceof Error ? e.message : 'Não foi possível carregar o mapa do lazer.');
      });
    return () => { vivo = false; };
  }, [empreendimentoId]);

  /** Roda uma gravação: uma por vez, com o erro escrito na tela. */
  const gravar = async (rotulo: string, acao: () => Promise<void>) => {
    setErro(null);
    setOcupado(rotulo);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gravar.');
    } finally {
      setOcupado(null);
    }
  };
  const trocarPinos = (f: (pinos: PinoGravado[]) => PinoGravado[]) =>
    setMapa((m) => (m ? { ...m, pinos: f(m.pinos) } : m));
  const trocarPino = (novo: PinoGravado) => trocarPinos((ps) => ps.map((p) => (p.id === novo.id ? novo : p)));

  const enviarImagem = (arquivo: File) =>
    gravar('imagem', async () => {
      const novo = await empreendimentoMapasService.enviarImagem({ organizationId, empreendimentoId, atual: atual.current ?? null, arquivo });
      setMapa(novo);
    });

  const removerMapa = async () => {
    const m = atual.current;
    if (!m) return;
    const ok = await confirm({
      title: 'Remover o mapa do lazer?',
      message: `A implantação e os ${m.pinos.length} pino(s), com as fotos, saem do cadastro. O botão Lazer do Espelho 3D fica desligado nos portais e no link do comprador.`,
      confirmLabel: 'Remover mapa',
      variant: 'danger',
    });
    if (!ok) return;
    await gravar('remover', async () => {
      await empreendimentoMapasService.removerMapa(m);
      setMapa(null);
      setSelecionado(null);
    });
  };

  const usadas = new Set((mapa?.pinos ?? []).map((p) => p.area_id));
  const motivoDePor = !areas
    ? 'Carregando as áreas de lazer…'
    : areas.length === 0
      ? 'Cadastre as áreas de lazer na aba Áreas comuns (categoria Lazer) para pôr os pinos.'
      : ocupado
        ? 'Gravando…'
        : null;

  const porPino = (pos: { x: number; y: number }) =>
    gravar('pino', async () => {
      const m = atual.current;
      if (!m || !areas || areas.length === 0) return;
      // A primeira área de lazer ainda sem pino; todas com pino → a primeira (o usuário troca na lista).
      const comPino = new Set(m.pinos.map((p) => p.area_id));
      const livre = areas.find((a) => !comPino.has(a.id)) ?? areas[0];
      const novo = await empreendimentoMapasService.adicionarPino(m, { ...pos, area_id: livre.id });
      trocarPinos((ps) => [...ps, novo]);
      setSelecionado(novo.id);
    });

  const moverPino = (id: string, pos: { x: number; y: number }) => {
    const antes = atual.current?.pinos.find((p) => p.id === id);
    if (!antes) return;
    // O pino fica onde foi solto já; se a gravação falhar, volta.
    trocarPino({ ...antes, ...pos });
    // Com a seta segurada, as respostas podem chegar fora de ordem: só vale a do lugar em que o pino está agora.
    const aindaAqui = (p: PinoGravado) => p.id === id && p.x === pos.x && p.y === pos.y;
    void gravar('mover', async () => {
      try {
        const gravado = await empreendimentoMapasService.atualizarPino(antes, pos);
        trocarPinos((ps) => ps.map((p) => (aindaAqui(p) ? gravado : p)));
      } catch (e) {
        trocarPinos((ps) => ps.map((p) => (aindaAqui(p) ? antes : p)));
        throw e;
      }
    });
  };

  const trocarArea = (pino: PinoGravado, area_id: string) =>
    gravar('area', async () => trocarPino(await empreendimentoMapasService.atualizarPino(pino, { area_id })));

  const mudarOrdem = (k: number, passo: -1 | 1) =>
    gravar('ordem', async () => {
      const pinos = [...(atual.current?.pinos ?? [])];
      const j = k + passo;
      if (j < 0 || j >= pinos.length) return;
      [pinos[k], pinos[j]] = [pinos[j], pinos[k]];
      const novos = await empreendimentoMapasService.reordenar(pinos);
      trocarPinos(() => novos);
    });

  const escolherFoto = (pino: PinoGravado) => {
    pinoDaFoto.current = pino;
    fotoRef.current?.click();
  };
  const enviarFoto = (arquivo: File) => {
    const pino = pinoDaFoto.current;
    pinoDaFoto.current = null;
    if (!pino) return;
    void gravar('foto', async () => trocarPino(await empreendimentoMapasService.enviarFoto({ organizationId, empreendimentoId, pino, arquivo })));
  };
  const tirarFoto = (pino: PinoGravado) => gravar('foto', async () => trocarPino(await empreendimentoMapasService.tirarFoto(pino)));

  const excluirPino = async (pino: PinoGravado, n: number) => {
    if (pino.foto_path) {
      const ok = await confirm({ title: `Excluir o pino ${n}?`, message: 'O pino e a foto do espaço saem do mapa.', confirmLabel: 'Excluir pino', variant: 'danger' });
      if (!ok) return;
    }
    await gravar('excluir', async () => {
      await empreendimentoMapasService.removerPino(pino);
      trocarPinos((ps) => ps.filter((p) => p.id !== pino.id));
      if (selecionado === pino.id) setSelecionado(null);
    });
  };

  const nomeDaArea = (id: string | null) => areas?.find((a) => a.id === id)?.nome ?? null;
  const editavel = !somenteLeitura;

  return (
    <div className="space-y-3" data-testid="mapa-do-lazer">
      <SecaoTitulo icon={MapPinned} titulo="Mapa do lazer" resumo={mapa && mapa.pinos.length > 0 ? `${mapa.pinos.length} pino(s)` : undefined} />
      <p className="text-xs text-gray-500">
        A implantação do empreendimento com um pino por espaço de lazer. No Espelho 3D dos portais do Corretor e do Investidor e no link do comprador, o botão Lazer abre este mapa e o pino mostra o nome, a área e a foto do espaço. O nome e a descrição vêm da aba Áreas comuns (categoria Lazer). Cada mudança aqui grava na hora.
      </p>

      {mapa === undefined && !erroAoLer && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Carregando o mapa do lazer…</p>}
      {erroAoLer && <p role="alert" className="text-sm text-red-600">{erroAoLer}</p>}
      {erro && <p role="alert" className="text-sm text-red-600" data-testid="mapa-do-lazer-erro">{erro}</p>}

      {mapa === null && !erroAoLer && (editavel ? (
        <div className="max-w-md space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">Imagem da implantação</p>
          <ImageDropzone value={null} onSelect={enviarImagem} uploading={ocupado === 'imagem'} hint="Arraste a implantação aqui ou clique para selecionar" />
        </div>
      ) : (
        <p className="text-sm text-gray-500">Nenhum mapa do lazer cadastrado neste empreendimento.</p>
      ))}

      {mapa && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4">
          <div className="space-y-2 min-w-0">
            {editavel && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex-1 min-w-0 text-xs text-gray-600" data-testid="mapa-do-lazer-dica">
                  {motivoDePor ?? 'Clique na imagem para pôr um pino; arraste o pino (ou use as setas) para movê-lo.'}
                </p>
                <Button type="button" variant="secondary" size="sm" disabled={!!ocupado} title={ocupado ? 'Gravando…' : undefined} onClick={() => trocarImagemRef.current?.click()}>
                  {ocupado === 'imagem' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Trocar implantação
                </Button>
                <span title={ocupado ? 'Gravando…' : 'Remover o mapa do lazer'}>
                  <ActionIconButton kind="delete" title="Remover o mapa do lazer" disabled={!!ocupado} onClick={removerMapa} />
                </span>
                <input ref={trocarImagemRef} type="file" accept={TIPOS} className="hidden" aria-label="Trocar a imagem da implantação"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarImagem(f); }} />
              </div>
            )}
            <ImagemComPinos
              imagemUrl={mapa.imagem_url}
              alt="Implantação do empreendimento"
              pinos={mapa.pinos.map((p) => ({ id: p.id, x: p.x, y: p.y, rotulo: nomeDaArea(p.area_id) ?? 'sem área', pendente: !nomeDaArea(p.area_id) }))}
              selecionado={selecionado}
              onSelecionar={setSelecionado}
              edicao={editavel ? { onCriar: porPino, onMover: moverPino, motivo: motivoDePor } : undefined}
              className="rounded-[6px] border border-gray-200"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500">Pinos, na ordem do número</p>
            {mapa.pinos.length === 0 && <p className="text-sm text-gray-500">Nenhum pino ainda.</p>}
            {mapa.pinos.length > 0 && (
              <ol className="space-y-2" aria-label="Pinos do mapa do lazer">
                {mapa.pinos.map((p, k) => {
                  const n = k + 1;
                  const nome = nomeDaArea(p.area_id);
                  return (
                    <li key={p.id} data-testid="pino-da-lista"
                      className={`rounded-[6px] border p-2 space-y-2 ${selecionado === p.id ? 'border-blue-300 bg-blue-50/40' : 'border-gray-200'}`}>
                      <div className="flex items-center gap-2">
                        <span className={`w-6 h-6 shrink-0 inline-flex items-center justify-center rounded-full text-[11px] font-semibold text-white tabular-nums ${nome ? 'bg-amber-600' : 'bg-gray-400'}`}>{n}</span>
                        <select aria-label={`Área de lazer do pino ${n}`} className={inputCls} value={nome ? p.area_id! : ''} disabled={!editavel || !!ocupado}
                          onChange={(e) => { if (e.target.value) void trocarArea(p, e.target.value); }}>
                          {!nome && <option value="">Escolha a área…</option>}
                          {(areas ?? []).map((a) => (
                            <option key={a.id} value={a.id}>{a.nome}{a.id !== p.area_id && usadas.has(a.id) ? ' (já tem pino)' : ''}</option>
                          ))}
                        </select>
                      </div>
                      {!nome && <p className="text-xs text-amber-700">{SEM_AREA}</p>}
                      <div className="flex items-center gap-2">
                        {p.foto_url ? (
                          <img src={p.foto_url} alt={`Foto do pino ${n}${nome ? `: ${nome}` : ''}`} className="w-16 h-11 object-cover rounded-[6px] border border-gray-100 shrink-0" />
                        ) : (
                          <span className="w-16 h-11 shrink-0 rounded-[6px] border border-dashed border-gray-200 inline-flex items-center justify-center text-[11px] text-gray-400">sem foto</span>
                        )}
                        {editavel && (
                          <>
                            <Button type="button" variant="secondary" size="sm" disabled={!!ocupado} title={ocupado ? 'Gravando…' : undefined}
                              onClick={() => { escolherFoto(p); }}>
                              <Camera className="w-3.5 h-3.5" /> {p.foto_url ? 'Trocar foto' : 'Enviar foto'}
                            </Button>
                            {p.foto_url && (
                              <span title={ocupado ? 'Gravando…' : 'Tirar a foto'}>
                                <ActionIconButton kind="delete" icon={<X className="w-4 h-4" />} tone="neutral" title={`Tirar a foto do pino ${n}`} disabled={!!ocupado}
                                  onClick={() => { void tirarFoto(p); }} />
                              </span>
                            )}
                            <span className="flex-1" />
                            <span title={k === 0 ? 'Já é o primeiro' : ocupado ? 'Gravando…' : 'Subir na ordem'}>
                              <ActionIconButton kind="move" icon={<ArrowUp className="w-4 h-4" />} title={`Subir o pino ${n}`} disabled={k === 0 || !!ocupado}
                                onClick={() => { void mudarOrdem(k, -1); }} />
                            </span>
                            <span title={k === mapa.pinos.length - 1 ? 'Já é o último' : ocupado ? 'Gravando…' : 'Descer na ordem'}>
                              <ActionIconButton kind="move" icon={<ArrowDown className="w-4 h-4" />} title={`Descer o pino ${n}`} disabled={k === mapa.pinos.length - 1 || !!ocupado}
                                onClick={() => { void mudarOrdem(k, 1); }} />
                            </span>
                            <span title={ocupado ? 'Gravando…' : 'Excluir o pino'}>
                              <ActionIconButton kind="delete" title={`Excluir o pino ${n}`} disabled={!!ocupado}
                                onClick={() => { void excluirPino(p, n); }} />
                            </span>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <input ref={fotoRef} type="file" accept={TIPOS} className="hidden" aria-label="Foto do espaço"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) enviarFoto(f); }} />
          </div>
        </div>
      )}
    </div>
  );
};

export default MapaDoLazerSecao;
