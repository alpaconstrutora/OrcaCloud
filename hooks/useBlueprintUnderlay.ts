import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  achatarSegmentos,
  carregarVetor,
  contarPaginasPdf,
  desachatarArcos,
  desachatarSegmentos,
  extrairSegmentosPdf,
  listarUnderlays,
  rasterizarPdf,
  removerUnderlay,
  carregarDesenho,
  salvarDesenho,
  salvarUnderlay,
  salvarVetor,
  temArcos,
  underlayDaLinha,
  uploadUnderlay,
  urlAssinada,
  type DesenhoDaPrancha,
  type UnderlayRow,
} from '../services/blueprintUnderlayService';
import type { ArcoBezier, ParaPixel, SegmentoVetor } from '../utils/blueprintVetor';
import {
  UNDERLAY_NEUTRO,
  aplicarEscalaDeclarada,
  calibrar,
  formatoDeFundo,
  recusaDeFundo,
  type PontoPx,
  type Underlay,
  aplicarMmPorPixel,
} from '../utils/blueprintUnderlay';

/**
 * O arquivo abre mesmo como imagem?
 *
 * Roda ANTES do upload e ANTES de gravar a linha, e é isso que fecha o defeito:
 * até 05/09/2026 a ordem era subir, gravar e só então tentar exibir — então um
 * arquivo que não abria deixava no estudo uma prancha que falhava a cada
 * abertura, para sempre.
 *
 * `createImageBitmap` decodifica de verdade e REJEITA em dado inválido, ao
 * contrário de `new Image()`, que em jsdom nunca resolve nem rejeita e
 * penduraria qualquer teste que passasse por aqui. Ausente (jsdom, navegador
 * antigo), a prova não roda e a importação segue: recusar um PNG válido por
 * falta de API seria pior do que o defeito que esta guarda fecha.
 */
async function abreComoImagem(blob: Blob): Promise<boolean> {
  if (typeof createImageBitmap !== 'function') return true;
  try {
    const bitmap = await createImageBitmap(blob);
    bitmap.close?.();
    return true;
  } catch {
    return false;
  }
}

/**
 * Estado das plantas de fundo de um nível.
 *
 * Separado do `useBlueprintEditor` de propósito: o fundo NÃO é geometria e não
 * entra no histórico de desfazer. Misturar os dois faria "Desfazer" remover a
 * planta de referência — que o usuário nunca pediu para desenhar.
 *
 * SÃO VÁRIAS, e uma está ativa. Um levantamento percorre térreo, cobertura,
 * corte e fachada; cada prancha tem a própria aferição, e é por isso que a
 * medição aponta para a prancha e não só para o nível — recalibrar a cobertura
 * não pode mexer no que foi traçado no térreo.
 */
export function useBlueprintUnderlay(
  studyId: string,
  organizationId: string,
  levelId: string | null,
) {
  const [linhas, setLinhas] = useState<UnderlayRow[]>([]);
  const [ativaId, setAtivaId] = useState<string | null>(null);
  const [imagem, setImagem] = useState<HTMLImageElement | null>(null);
  const [opacidade, setOpacidade] = useState(0.55);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [totalPaginas, setTotalPaginas] = useState(1);

  const linha = useMemo(
    () => linhas.find((l) => l.id === ativaId) ?? null,
    [linhas, ativaId],
  );
  const underlay: Underlay | null = linha ? underlayDaLinha(linha) : null;

  const carregarImagem = useCallback(async (path: string) => {
    const url = await urlAssinada(path);
    const img = new Image();
    // Sem isto o canvas fica "sujo" e `toBlob`/`getImageData` passam a lançar —
    // o que quebraria a exportação PNG e o harness de verificação.
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('não foi possível carregar a planta de fundo'));
      img.src = url;
    });
    setImagem(img);
  }, []);

  useEffect(() => {
    let cancelado = false;
    if (!studyId) return;

    listarUnderlays(studyId, levelId)
      .then((rs) => {
        if (cancelado) return;
        setLinhas(rs);
        setAtivaId(rs[0]?.id ?? null);
      })
      .catch((e) => !cancelado && setErro(e instanceof Error ? e.message : String(e)));

    return () => {
      cancelado = true;
    };
  }, [studyId, levelId]);

  // A imagem acompanha a prancha ativa. Fica num efeito próprio, e não dentro
  // de quem troca a seleção, porque são três os caminhos que trocam a ativa
  // (carregar, importar, remover) e cada um teria de lembrar de recarregar.
  useEffect(() => {
    let cancelado = false;
    if (!linha) {
      setImagem(null);
      return;
    }
    setOpacidade(linha.opacidade);
    carregarImagem(linha.storage_path).catch(
      (e) => !cancelado && setErro(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelado = true;
    };
  }, [linha, carregarImagem]);

  /**
   * ACRESCENTA uma prancha — importar nunca substitui.
   *
   * O PDF é rasterizado ANTES de subir: guardar o PDF e rasterizar a cada
   * abertura deixaria a página escolhida fora do registro, e duas pessoas
   * poderiam traçar sobre páginas diferentes do mesmo arquivo achando que veem
   * a mesma planta.
   */
  const importar = useCallback(
    async (arquivo: File, pagina: number) => {
      setOcupado(true);
      setErro(null);
      try {
        // ── A RECUSA VEM PRIMEIRO ────────────────────────────────────────
        //
        // Antes de qualquer rede: um formato que não serve não pode consumir
        // upload nem, principalmente, virar linha no estudo. A mensagem diz o
        // que veio e o que fazer — ver `recusaDeFundo`.
        const recusa = recusaDeFundo(arquivo.name, arquivo.type);
        if (recusa) throw new Error(recusa);

        // `formatoDeFundo`, e não `arquivo.type`: um `.pdf` cujo tipo o sistema
        // não informou continua sendo PDF, e antes caía no ramo de imagem.
        const ehPdf = formatoDeFundo(arquivo.name, arquivo.type) === 'PDF';
        let blob: Blob = arquivo;
        let paginaGravada: number | null = null;

        if (ehPdf) {
          const total = await contarPaginasPdf(arquivo);
          setTotalPaginas(total);
          const p = Math.min(Math.max(1, pagina), total);
          const r = await rasterizarPdf(arquivo, p);
          blob = r.blob;
          paginaGravada = p;
        } else {
          setTotalPaginas(1);
        }

        // A PROVA, com o blob final (a imagem, ou a página já rasterizada).
        // Passar daqui significa que vai exibir — é a mesma decodificação que
        // `carregarImagem` faria depois.
        if (!(await abreComoImagem(blob))) {
          throw new Error(
            `"${arquivo.name}" não abriu como imagem. O arquivo pode estar corrompido, ` +
              `ou ter outro conteúdo que a extensão sugere.`,
          );
        }

        const { storagePath, sha256 } = await uploadUnderlay(
          blob,
          organizationId,
          studyId,
          arquivo.name,
        );

        // ── O VETOR, guardado ao lado da imagem ──────────────────────────
        //
        // Rasterizar joga o vetor fora, e é o vetor que diz onde estão as
        // paredes. Guardá-lo aqui é o que dispensa apontar o mesmo PDF de novo
        // na aba "Do PDF" — o arquivo só passa por aqui uma vez, e é agora.
        //
        // ⚠️ DEPOIS do upload da imagem e dentro do próprio `try` de fora, mas
        // com erro engolido: se a extração falhar (PDF protegido, operador
        // exótico, folha grande demais), a importação da planta de fundo TEM de
        // continuar valendo. A aba cai no caminho antigo, que continua lá.
        if (ehPdf && paginaGravada !== null) {
          try {
            const vetor = await extrairSegmentosPdf(arquivo, paginaGravada);
            await salvarVetor(
              storagePath,
              achatarSegmentos(
                vetor.segmentos,
                vetor.larguraPt,
                vetor.alturaPt,
                vetor.paraPixel,
                vetor.arcos,
              ),
            );
          } catch {
            /* o fundo já subiu; o vetor é conveniência */
          }
        }

        // Nasce SEM aferição: `mmPorPixel = 1` é obviamente errado, e é essa
        // obviedade que empurra o usuário a aferir antes de traçar. Chutar uma
        // escala plausível seria pior — sairia um desenho que parece certo.
        const salvo = await salvarUnderlay({
          study_id: studyId,
          organization_id: organizationId,
          level_id: levelId,
          storage_path: storagePath,
          nome_arquivo: arquivo.name,
          // A PÁGINA VEM NA FRENTE. Ela é o que distingue uma prancha da outra
          // num PDF de quatro páginas, e o seletor da barra trunca o fim do
          // nome — com a página no fim, as quatro entradas apareciam como
          // "PROJETO INICIAL-REGULARIZ…", idênticas. O discriminador tem de
          // ficar do lado que sobrevive à truncagem.
          nome: paginaGravada ? `p.${paginaGravada} · ${arquivo.name}` : arquivo.name,
          ordem: linhas.length,
          file_sha256: sha256,
          pdf_pagina: paginaGravada,
          underlay: UNDERLAY_NEUTRO,
          opacidade,
        });

        // §22 do guia: acrescenta ao array local em vez de recarregar a lista.
        setLinhas((atual) => [...atual, salvo]);
        setAtivaId(salvo.id);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      } finally {
        setOcupado(false);
      }
    },
    [studyId, organizationId, levelId, linhas.length, opacidade],
  );

  /**
   * FUNDO JÁ AFERIDO (P2.36): a imagem vem pronta — o DXF/DWG rasterizado pelo
   * painel de importação — e com a transformação EXATA, porque o arquivo tem
   * medida. A aferição gravada é verdadeira, não sintética: a largura da imagem
   * em pixels contra a largura do desenho em milímetros, ambas vindas do
   * arquivo. É o que impede a tela de pedir aferição para um fundo que já a tem.
   */
  const importarRaster = useCallback(
    async (blob: Blob, nomeArquivo: string, u: Underlay, larguraPx: number, desenho?: DesenhoDaPrancha): Promise<UnderlayRow | null> => {
      setOcupado(true);
      setErro(null);
      try {
        const { storagePath, sha256 } = await uploadUnderlay(blob, organizationId, studyId, nomeArquivo);
        const salvo = await salvarUnderlay({
          study_id: studyId,
          organization_id: organizationId,
          level_id: levelId,
          storage_path: storagePath,
          nome_arquivo: nomeArquivo,
          nome: `fundo · ${nomeArquivo}`,
          ordem: linhas.length,
          file_sha256: sha256,
          pdf_pagina: null,
          underlay: u,
          calibracao: { p1: { px: 0, py: 0 }, p2: { px: larguraPx, py: 0 }, distanciaMm: larguraPx * u.mmPorPixel, alinhado: true },
          opacidade,
        });
        // O DESENHO DE ORIGEM (P2.38), ao lado da imagem: é ele que permite gerar de novo — outra
        // camada, outras espessuras, uma região — sem apontar o arquivo outra vez. Erro engolido de
        // propósito, como o vetor do PDF: a planta de fundo já subiu, e o desenho é conveniência.
        if (desenho) await salvarDesenho(storagePath, desenho).catch(() => false);
        setTotalPaginas(1);
        setLinhas((atual) => [...atual, salvo]);
        setAtivaId(salvo.id);
        return salvo;
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [studyId, organizationId, levelId, linhas.length, opacidade],
  );

  /**
   * Aplica a aferição na prancha ativa, pivotando no primeiro ponto para não
   * arrastar o traçado.
   *
   * DEVOLVE a escala nova. Quem chama precisa dela imediatamente — as medições
   * já traçadas têm de ser transformadas da antiga para a nova — e ler
   * `underlay` do estado logo depois entregaria o valor VELHO: o React só
   * atualiza o closure na próxima renderização.
   */
  /** O desenho de origem da prancha ativa (P2.38), quando ela tem um. */
  const desenhoDaPranchaAtiva = useCallback(async (): Promise<DesenhoDaPrancha | null> => {
    if (!linha) return null;
    return carregarDesenho(linha.storage_path);
  }, [linha]);

  /**
   * Regrava o desenho da prancha ativa — hoje, para lembrar as camadas que já
   * foram geradas a partir dele (01/12/2026). Sem isto, gerar a camada que
   * faltava a partir da prancha não ficaria registrado, e o aviso de "camadas
   * que faltam" seguiria apontando a mesma camada para sempre.
   */
  const regravarDesenho = useCallback(async (d: DesenhoDaPrancha): Promise<boolean> => {
    if (!linha) return false;
    return salvarDesenho(linha.storage_path, d);
  }, [linha]);

  const aplicarCalibracao = useCallback(
    async (
      p1: PontoPx,
      p2: PontoPx,
      distanciaMm: number,
      alinhar: boolean,
    ): Promise<Underlay | null> => {
      if (!linha) return null;
      setOcupado(true);
      setErro(null);
      try {
        const novo = calibrar({
          p1,
          p2,
          distanciaMm,
          alinharHorizontal: alinhar,
          anterior: underlayDaLinha(linha),
        });

        const salvo = await salvarUnderlay({
          id: linha.id,
          study_id: linha.study_id,
          organization_id: linha.organization_id,
          level_id: linha.level_id,
          storage_path: linha.storage_path,
          nome_arquivo: linha.nome_arquivo,
          nome: linha.nome,
          ordem: linha.ordem,
          file_sha256: linha.file_sha256 ?? '',
          pdf_pagina: linha.pdf_pagina,
          underlay: novo,
          calibracao: { p1, p2, distanciaMm, alinhado: alinhar },
          opacidade,
        });
        setLinhas((atual) => atual.map((l) => (l.id === salvo.id ? salvo : l)));
        return novo;
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [linha, opacidade],
  );

  /**
   * Declara a escala do desenho — sem clicar em nada.
   *
   * Para prancha vinda de PDF esta é a via CERTA, e a aferição por dois cliques
   * passa a ser o caminho de exceção (foto, escaneamento, ou conferência).
   * O raster é gerado pelo próprio sistema a 150 dpi conhecidos; o único
   * desconhecido é o denominador, que está escrito na prancha.
   *
   * Medido em 22/08/2026: aferir 1,10 m a 1:100 dá 65 px de vão, o clique caiu
   * em 64, e 1 px virou 1,45% — o bastante para partir a parede de 20 cm entre
   * 20 e 21 cm na geração. Declarada, a escala tem erro ZERO.
   *
   * ⚠️ APAGA os `calib_*`. Não é descuido: eles significam "esta cota foi
   * clicada", e mantê-los ao lado de uma escala declarada faria a tela mostrar
   * uma medição que não vale mais e que ninguém refez.
   */
  /**
   * Corrige o MM POR PIXEL do fundo que veio do arquivo (P2.57).
   *
   * ⚠️ O irmão `declararEscala` não serve aqui: ele traduz um denominador
   * ("1:100") assumindo 150 dpi, e num raster gerado do vetor não há papel nem
   * dpi — a conta produziria um número exato e errado. O que existe é quanto
   * vale um pixel, e é isso que se corrige quando a unidade do arquivo foi lida
   * errado (centímetro tratado como milímetro deixa tudo 10× fora).
   *
   * A calibração é regravada com a mesma assinatura de máquina (p1 na origem,
   * p2 na borda) e a distância recalculada: sem isso a tela passaria a dizer
   * "aferido em 76,35 m" com um mm/px que já não produz esse número.
   */
  const declararMmPorPixel = useCallback(
    async (mmPorPixel: number): Promise<Underlay | null> => {
      if (!linha || !(mmPorPixel > 0)) return null;
      setOcupado(true);
      setErro(null);
      try {
        const anterior = underlayDaLinha(linha);
        const larguraPx = linha.calib_p2_px ?? 0;
        const pivo: PontoPx = { px: 0, py: 0 };
        const novo = aplicarMmPorPixel(mmPorPixel, anterior, pivo);
        const salvo = await salvarUnderlay({
          id: linha.id,
          study_id: linha.study_id,
          organization_id: linha.organization_id,
          level_id: linha.level_id,
          storage_path: linha.storage_path,
          nome_arquivo: linha.nome_arquivo,
          nome: linha.nome,
          ordem: linha.ordem,
          file_sha256: linha.file_sha256 ?? '',
          pdf_pagina: linha.pdf_pagina,
          underlay: novo,
          calibracao:
            larguraPx > 0
              ? { p1: { px: 0, py: 0 }, p2: { px: larguraPx, py: 0 }, distanciaMm: larguraPx * mmPorPixel, alinhado: true }
              : undefined,
          opacidade,
        });
        setLinhas((atual) => atual.map((l) => (l.id === salvo.id ? salvo : l)));
        return novo;
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [linha, opacidade],
  );

  const declararEscala = useCallback(
    async (denominador: number): Promise<Underlay | null> => {
      if (!linha) return null;
      setOcupado(true);
      setErro(null);
      try {
        const anterior = underlayDaLinha(linha);
        // Pivota no ponto que já servia de referência, se houver — assim o
        // traçado feito com a escala antiga não sai do lugar.
        const pivo: PontoPx =
          linha.calib_p1_px !== null && linha.calib_p1_py !== null
            ? { px: linha.calib_p1_px, py: linha.calib_p1_py }
            : { px: 0, py: 0 };

        const novo = aplicarEscalaDeclarada(denominador, anterior, pivo);

        const salvo = await salvarUnderlay({
          id: linha.id,
          study_id: linha.study_id,
          organization_id: linha.organization_id,
          level_id: linha.level_id,
          storage_path: linha.storage_path,
          nome_arquivo: linha.nome_arquivo,
          nome: linha.nome,
          ordem: linha.ordem,
          file_sha256: linha.file_sha256 ?? '',
          pdf_pagina: linha.pdf_pagina,
          underlay: novo,
          escalaDesenho: denominador,
          opacidade,
        });
        setLinhas((atual) => atual.map((l) => (l.id === salvo.id ? salvo : l)));
        return novo;
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [linha, opacidade],
  );

  const remover = useCallback(async () => {
    if (!linha) return;
    setOcupado(true);
    try {
      await removerUnderlay(linha.id);
      const restantes = linhas.filter((l) => l.id !== linha.id);
      setLinhas(restantes);
      setAtivaId(restantes[0]?.id ?? null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }, [linha, linhas]);

  /**
   * O vetor guardado da prancha ativa, se houver.
   *
   * Sob demanda, e não num efeito: o arquivo tem centenas de kilobytes e só
   * interessa a quem abriu a aba "Do PDF". Buscar no carregamento cobraria de
   * todo mundo o custo de uma funcionalidade que a maioria não vai abrir.
   *
   * `null` é o caso NORMAL, não erro: prancha importada como imagem, prancha
   * importada antes desta versão, ou PDF cuja extração falhou.
   */
  const vetorDaPranchaAtiva = useCallback(async (): Promise<{
    segmentos: SegmentoVetor[];
    arcos: ArcoBezier[];
    /**
     * O formato guardado sabe de arcos? `false` num vetor v2 — e aí a lista de
     * arcos vazia significa "não sei", nunca "não tem porta".
     */
    temArcos: boolean;
    paraPixel: ParaPixel;
  } | null> => {
    if (!linha) return null;
    const v = await carregarVetor(linha.storage_path);
    if (!v) return null;
    return {
      segmentos: desachatarSegmentos(v),
      arcos: desachatarArcos(v),
      temArcos: temArcos(v),
      paraPixel: v.paraPixel,
    };
  }, [linha]);

  /**
   * Regrava o vetor da prancha ativa a partir de uma extração feita à mão.
   *
   * Serve à prancha cujo vetor guardado é de um formato antigo e foi
   * rejeitado: sem isto o usuário teria de apontar o PDF a cada visita, para
   * sempre. Com isto, aponta uma vez e a prancha volta a abrir pronta.
   *
   * Silencioso por decisão: é conveniência sobre conveniência, e falhar aqui
   * não pode atrapalhar quem acabou de conseguir extrair o vetor.
   */
  const regravarVetor = useCallback(
    async (
      segmentos: SegmentoVetor[],
      larguraPt: number,
      alturaPt: number,
      paraPixel: ParaPixel,
      arcos: ArcoBezier[] = [],
    ) => {
      if (!linha) return;
      try {
        await salvarVetor(
          linha.storage_path,
          achatarSegmentos(segmentos, larguraPt, alturaPt, paraPixel, arcos),
        );
      } catch {
        /* o vetor já está em memória; regravar é só para a próxima visita */
      }
    },
    [linha],
  );

  return {
    linhas,
    linha,
    ativaId,
    selecionar: setAtivaId,
    vetorDaPranchaAtiva,
    regravarVetor,
    imagem,
    underlay,
    opacidade,
    setOpacidade,
    ocupado,
    erro,
    totalPaginas,
    importar,
    importarRaster,
    desenhoDaPranchaAtiva,
    regravarDesenho,
    aplicarCalibracao,
    declararEscala,
    declararMmPorPixel,
    remover,
    /**
     * `true` quando há fundo mas a escala não foi estabelecida por nenhuma das
     * duas vias — nem declarada, nem aferida. O traçado sairia fora de escala.
     */
    semAfericao:
      !!linha && linha.calib_distancia_mm === null && (linha.escala_desenho ?? null) === null,
  };
}
