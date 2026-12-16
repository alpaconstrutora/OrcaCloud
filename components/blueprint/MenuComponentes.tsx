import React, { useEffect, useRef, useState } from 'react';
import { usePopoverFixo } from '../../hooks/usePopoverFixo';
import {
  Blocks,
  ChevronDown,
  Circle,
  DoorOpen,
  Frame,
  Grid2x2,
  Hexagon,
  Layers,
  Minus,
  Fence,
  BrickWall,
  MoveHorizontal,
  ArrowLeftRight,
  FoldHorizontal,
  RectangleHorizontal,
  RectangleVertical,
  SeparatorHorizontal,
  Square,
  SquareStack,
  Triangle,
  Footprints,
  WandSparkles,
  TrendingUp,
  ArrowUpDown,
  SquareDashed,
  CarFront,
  Accessibility,
  Bike,
  Zap,
  Droplet,
  Droplets,
  Flame,
  Waves,
  Plug,
  LayoutGrid,
  Lightbulb,
  Wifi,
  ToggleLeft,
  ShowerHead,
  Container,
  CircleDot,
  Gauge,
  GitFork,
  ArrowDownToLine,
  ArrowUpFromLine,
  BedDouble,
  Sofa,
  Armchair,
  UtensilsCrossed,
  Refrigerator,
  CookingPot,
  WashingMachine,
  Bath,
  Table2,
  BookOpen,
  Tv,
  Lamp,
  AirVent,
  Fan,
  Snowflake,
  Server,
  Wind,
  Route,
  Spline,
  Tent,
  CloudRain,
} from 'lucide-react';
import { type TipoDeGuardaCorpo,
  TIPOS_DE_INTERRUPTOR,
  TIPOS_DE_PONTO_ELETRICO,
  nomeDoTipoDeAbertura,
  nomeDoTipoEstrutural,
  type ModeloDeCorrer,
  type Opening,
  type DisciplinaDeRede,
  type StructuralKind,
  type TipoCirculacao,
  type TipoDeNucleo,
  type TipoDeVaga,
  type TipoDeComponente,
  type TipoDeInterruptor,
  type TipoDePontoEletrico,
  type TipoDePontoHidraulico,
  DISCIPLINAS_DO_PONTO_HIDRAULICO,
  TIPOS_DE_PONTO_HIDRAULICO,
} from '../../utils/blueprintKernel';
import {
  COTA_USUAL_DO_PONTO_ELETRICO,
  GRUPO_DO_PONTO_ELETRICO,
  ROTULO_DA_DISCIPLINA,
  ROTULO_DO_INTERRUPTOR,
  ROTULO_DO_PONTO_ELETRICO,
} from '../../utils/blueprintRede';
import { grupoDoPontoNaDisciplina, FICHA_DO_PONTO_HIDRAULICO, GRUPO_HIDRAULICO_A_CLASSIFICAR, ehSobreOTrecho } from '../../utils/blueprintHidraulica';
import type { BlueprintTool } from '../../hooks/useBlueprintEditor';
import { letraDoAtalho } from '../../utils/blueprintAtalhos';

/**
 * COMPONENTES — tudo que o desenho constrói, num menu só.
 *
 * ─── POR QUE UM MENU, E NÃO ONZE BOTÕES ─────────────────────────────────────
 *
 * Decisão do usuário (31/08/2026): *"portas, janelas, vão, pilar, vigas, lajes
 * etc. vamos chamá-los de componentes"*, com a parede incluída.
 *
 * Antes eram DOIS lugares para a mesma pergunta ("o que eu vou colocar?"): os
 * botões Parede/Retângulo/Polígono/Abertura de um lado e o menu Estrutural do
 * outro, com um select de Tipo escondido na barra para escolher entre porta,
 * janela e vão. Quem procurava "janela" tinha de saber que ela morava dentro de
 * um select ao lado de um botão chamado "Abertura".
 *
 * Agora há um lugar só, e a barra perde cinco controles.
 *
 * ─── O GESTO CONTINUA SENDO DA FERRAMENTA ───────────────────────────────────
 *
 * `BlueprintTool` não mudou. O menu escolhe DUAS coisas — a ferramenta e o
 * subtipo — porque é isso que um componente é aqui: "parede em retângulo" é a
 * ferramenta `retangulo`; "janela" é a ferramenta `abertura` com
 * `tipoAbertura: 'window'`. Colapsar os dois num identificador só obrigaria o
 * canvas a desfazer o colapso em todo `switch` de gesto.
 *
 * ─── O QUE FICOU DE FORA, E POR QUÊ ─────────────────────────────────────────
 *
 * `Selecionar` é modo, não componente. `Juntar` CORRIGE, não constrói.
 * `Terreno` e `Divisa` são limite jurídico — o comentário da barra é explícito
 * em que o que sai dali não é construção. As três medições são afirmação sobre
 * a planta de fundo, e nem passam pelo kernel. Nenhum dos cinco é algo que a
 * obra levanta, então nenhum é componente.
 *
 * ─── UM ÍCONE POR ITEM, SEM REPETIR ─────────────────────────────────────────
 *
 * A primeira versão reusava três ícones ENTRE grupos: Janela e Pilar eram o
 * mesmo quadrado, Porta de correr e Viga o mesmo retângulo, Vão livre e Laje a
 * mesma moldura. Visto na tela em 31/08/2026 — e num menu de treze linhas que
 * existe para ser ESCANEADO, ícone repetido faz o olho parar e ler o texto, que
 * é exatamente o trabalho que o ícone deveria poupar.
 *
 * Os treze são distintos hoje. Ao acrescentar um componente, confira contra a
 * lista antes de escolher o ícone.
 */

/** Ferramenta + subtipo. É o par que define um componente. */
export type EscolhaComponente =
  | { tool: 'parede' | 'parede-curva' | 'retangulo' | 'poligono' }
  | {
      tool: 'abertura';
      abertura: Opening['kind'];
      /** Só `sliding` (0.110.0): qual dos três modelos. */
      modeloCorrer?: ModeloDeCorrer;
      /** Só no modelo "de correr": quantas folhas (05/12/2026: 3 e 4, cada uma no seu trilho). Ausente = 2. */
      folhasCorrer?: number;
    }
  | { tool: 'estrutural'; estrutural: StructuralKind }
  | { tool: 'telhado' | 'cobertura-extrusao' }
  | { tool: 'escada'; circulacao: TipoCirculacao }
  | { tool: 'gerar-escada' }
  | { tool: 'guardacorpo'; guardaCorpo: TipoDeGuardaCorpo }
  | { tool: 'rodape' }
  | { tool: 'muro' }
  | { tool: 'nucleo'; nucleo: TipoDeNucleo; /** Só SHAFT (E11.1): `MECANICA` = shaft de dutos/condensação. */ disciplina?: DisciplinaDeRede | null }
  | { tool: 'vaga'; vaga: TipoDeVaga }
  | { tool: 'componente'; componente: TipoDeComponente }
  | {
      tool: 'rede';
      disciplina: DisciplinaDeRede;
      /**
       * PRUMADA num clique só (18/09/2026): tubo de queda ou coluna de
       * ventilação do esgoto — o trecho vertical mais comum, que dois cliques
       * no mesmo ponto também fazem, mas que merece item próprio para ter DN e
       * rótulo certos sem digitar.
       */
      prumada?: 'QUEDA' | 'VENTILACAO';
    }
  | {
      tool: 'terminal';
      disciplina: DisciplinaDeRede;
      tipoEletrico?: TipoDePontoEletrico;
      /** A variante, quando o item do menu já a escolhe (os cinco interruptores). */
      interruptor?: TipoDeInterruptor;
      /** A classificação hidráulica — ver `TIPOS_DE_PONTO_HIDRAULICO`. */
      tipoHidraulico?: TipoDePontoHidraulico;
      /** O NOME do ponto quando o item já o define e a disciplina não tem taxonomia (mecânica: "Difusor"). */
      tipoTexto?: string;
    }
  | { tool: 'quadro' };

interface ItemComponente {
  chave: string;
  rotulo: string;
  icone: React.ComponentType<{ className?: string }>;
  ajuda: string;
  escolha: EscolhaComponente;
}

/**
 * Os três grupos da taxonomia elétrica, montados a partir do kernel.
 *
 * Escritos por derivação, e não à mão: a lista de tipos, o rótulo e o grupo
 * vivem em um lugar só (`TIPOS_DE_PONTO_ELETRICO` e as tabelas de
 * `blueprintRede`). Repetir os nove itens aqui criaria uma segunda lista que
 * envelhece sozinha no dia em que alguém acrescentar um tipo.
 */
function gruposDoPontoEletrico(): { titulo: string; itens: ItemComponente[] }[] {
  const ICONE: Record<string, React.ComponentType<{ className?: string }>> = {
    'Elétrica — iluminação': Lightbulb,
    'Elétrica — tomadas': Plug,
    'Elétrica — especiais e dados': Wifi,
    'Elétrica — interruptores': ToggleLeft,
    'Elétrica — equipamentos': Fan,
    'Elétrica — caixas': Square,
  };
  const porGrupo = new Map<string, ItemComponente[]>();
  const acrescentar = (titulo: string, item: ItemComponente) => {
    const atual = porGrupo.get(titulo);
    if (atual) atual.push(item);
    else porGrupo.set(titulo, [item]);
  };
  for (const t of TIPOS_DE_PONTO_ELETRICO) {
    const titulo = GRUPO_DO_PONTO_ELETRICO[t];
    const ajuda = `Um clique. A cota usual (${COTA_USUAL_DO_PONTO_ELETRICO[t]} mm) entra sozinha e pode ser trocada no painel da peça.`;
    if (t === 'INTERRUPTOR') {
      // As CINCO variantes, cada uma com o seu símbolo — a simbologia
      // informada em 10/09/2026. Escolher no menu já grava a variante.
      for (const v of TIPOS_DE_INTERRUPTOR) {
        acrescentar(titulo, {
          chave: `PONTO_INTERRUPTOR_${v}`,
          rotulo: ROTULO_DO_INTERRUPTOR[v],
          icone: ICONE[titulo] ?? Plug,
          ajuda,
          escolha: { tool: 'terminal', disciplina: 'ELETRICA', tipoEletrico: t, interruptor: v },
        });
      }
      continue;
    }
    acrescentar(titulo, {
      chave: `PONTO_${t}`,
      rotulo: ROTULO_DO_PONTO_ELETRICO[t],
      icone: ICONE[titulo] ?? Plug,
      ajuda,
      escolha: { tool: 'terminal', disciplina: 'ELETRICA', tipoEletrico: t },
    });
  }
  return [
    ...[...porGrupo].map(([titulo, itens]) => ({ titulo, itens })),
    // ⚠️ O ponto SEM classificação precisa de ficha, senão ele aparece na lista
    // e não cai em grupo nenhum — o defeito relatado em 09/09, de volta. E o
    // grupo se chama "a classificar" de propósito: todo ponto desenhado antes
    // desta taxonomia está nele, e a pendência tem de ser legível, não escondida
    // dentro de "tomadas" como se alguém tivesse decidido.
    {
      titulo: 'Elétrica — a classificar',
      itens: [
        {
          chave: 'PONTO_ELETRICA',
          rotulo: 'Ponto elétrico (sem tipo)',
          icone: Plug,
          ajuda:
            'Um clique, para classificar depois. O tipo se escolhe no painel da peça — e enquanto não for escolhido, o ponto fica neste grupo.',
          escolha: { tool: 'terminal', disciplina: 'ELETRICA' } as EscolhaComponente,
        },
      ],
    },
  ];
}

/**
 * Os grupos da taxonomia HIDRÁULICA (18/09/2026), montados a partir da FICHA
 * (`utils/blueprintHidraulica.ts`) — mesma disciplina do elétrico: a lista de
 * tipos, o rótulo e o grupo vivem em um lugar só.
 *
 * Um item por (tipo, disciplina admitida): o chuveiro aparece três vezes —
 * água fria, água quente e esgoto —, porque são três pontos distintos no
 * desenho, com cotas distintas. As peças SOBRE O TRECHO (registros, válvulas,
 * hidrômetro, conexões) aparecem uma vez só: a disciplina vem do trecho em que
 * caem, não de um item por disciplina.
 *
 * ⚠️ A chave é `PONTO_<disciplina>_<tipo>` — a mesma que o inventário emite
 * (`utils/blueprintComponentes.ts`); divergir deixaria a peça sem grupo.
 */
function gruposDoPontoHidraulico(): { titulo: string; itens: ItemComponente[] }[] {
  const ICONE: Record<string, React.ComponentType<{ className?: string }>> = {
    'Hidráulica — pontos de consumo': ShowerHead,
    'Hidráulica — reservação': Container,
    'Hidráulica — esgoto': CircleDot,
    'Hidráulica — águas pluviais': CloudRain,
    'Hidráulica — registros e válvulas': Gauge,
    'Hidráulica — conexões': GitFork,
    // Incêndio E1.1: a rede de combate tem família própria no menu.
    'Incêndio — hidrantes e chuveiros': Flame,
    'Incêndio — bombas e válvulas': Gauge,
    // Climatização E3.1/E3.3: o equipamento como peça da rede (família Mecânica).
    'Climatização — equipamentos': Snowflake,
    'Climatização — dreno': Droplet,
    'Climatização — terminais de ar': AirVent,
  };
  const porGrupo = new Map<string, ItemComponente[]>();
  const acrescentar = (titulo: string, item: ItemComponente) => {
    const atual = porGrupo.get(titulo);
    if (atual) atual.push(item);
    else porGrupo.set(titulo, [item]);
  };
  for (const t of TIPOS_DE_PONTO_HIDRAULICO) {
    const ficha = FICHA_DO_PONTO_HIDRAULICO[t];
    const disciplinas = DISCIPLINAS_DO_PONTO_HIDRAULICO[t];
    if (ehSobreOTrecho(t)) {
      // Uma entrada só: a disciplina é a do trecho sob o clique.
      acrescentar(ficha.grupo, {
        chave: `PONTO_${disciplinas[0]}_${t}`,
        rotulo: ficha.rotulo,
        icone: ICONE[ficha.grupo] ?? Droplet,
        ajuda: ficha.ajuda,
        escolha: { tool: 'terminal', disciplina: disciplinas[0], tipoHidraulico: t },
      });
      continue;
    }
    // Incêndio E3.2: o tipo de água que também vale na rede de incêndio (a caixa, a
    // espera) aparece no MENU DE INCÊNDIO, com nome próprio — e não como uma terceira
    // variante "· incêndio" no menu da hidráulica.
    const daAgua = disciplinas.filter((d) => d !== 'INCENDIO');
    for (const d of disciplinas) {
      const cota = ficha.cotaMm[d];
      const paraOIncendio = d === 'INCENDIO' && !ficha.grupo.startsWith('Incêndio');
      acrescentar(grupoDoPontoNaDisciplina(t, d), {
        chave: `PONTO_${d}_${t}`,
        rotulo: paraOIncendio
          ? t === 'RESERVATORIO'
            ? 'Caixa de incêndio (RTI)'
            : `${ficha.rotulo} · incêndio`
          : daAgua.length > 1
            ? `${ficha.rotulo} · ${ROTULO_DA_DISCIPLINA[d].toLowerCase()}`
            : ficha.rotulo,
        icone: d === 'ESGOTO' ? Waves : d === 'AGUA_QUENTE' ? Flame : (ICONE[ficha.grupo] ?? Droplet),
        ajuda: `${ficha.ajuda}${cota != null ? ` Cota usual ${cota} mm, ajustável no painel.` : ''}`,
        escolha: { tool: 'terminal', disciplina: d, tipoHidraulico: t },
      });
    }
  }
  // CLIMATIZAÇÃO E3.2 (04/10/2026): a LINHA FRIGORÍGENA e o DRENO são trechos das
  // disciplinas novas — entram junto dos equipamentos e do dreno, depois das peças.
  acrescentar('Climatização — equipamentos', {
    chave: 'REDE_FRIGORIGENA',
    rotulo: 'Linha frigorígena',
    icone: Route,
    ajuda: 'O par líquido/sucção em cobre isolado, da evaporadora à condensadora: um trecho com dois diâmetros (líquido 6 mm de partida; a sucção no painel).',
    escolha: { tool: 'rede', disciplina: 'FRIGORIGENA' },
  });
  acrescentar('Climatização — dreno', {
    chave: 'REDE_DRENO_AC',
    rotulo: 'Dreno de condensado',
    icone: Route,
    ajuda: 'O tubo de dreno da evaporadora até o ponto de descarte (PVC 25 mm, por gravidade — ou com bomba de dreno).',
    escolha: { tool: 'rede', disciplina: 'DRENO_AC' },
  });
  // As PRUMADAS do esgoto entram no grupo do esgoto, depois dos pontos.
  acrescentar('Hidráulica — esgoto', {
    chave: 'REDE_ESGOTO_QUEDA',
    rotulo: 'Tubo de queda (prumada)',
    icone: ArrowDownToLine,
    ajuda: 'Um clique: a prumada de esgoto DN 100 do teto ao piso — por onde o pavimento de cima desce.',
    escolha: { tool: 'rede', disciplina: 'ESGOTO', prumada: 'QUEDA' },
  });
  acrescentar('Hidráulica — esgoto', {
    chave: 'REDE_ESGOTO_VENTILACAO',
    rotulo: 'Coluna de ventilação (prumada)',
    icone: ArrowUpFromLine,
    ajuda: 'Um clique: a prumada de ventilação DN 50, do ramal ao teto.',
    escolha: { tool: 'rede', disciplina: 'ESGOTO', prumada: 'VENTILACAO' },
  });
  return [
    ...[...porGrupo].map(([titulo, itens]) => ({ titulo, itens })),
    // O ponto SEM classificação continua existindo — "a classificar" é estado
    // visível, e todo ponto hidráulico desenhado antes desta taxonomia está nele.
    {
      titulo: GRUPO_HIDRAULICO_A_CLASSIFICAR,
      itens: [
        {
          chave: 'PONTO_AGUA_FRIA',
          rotulo: 'Ponto de água fria (sem tipo)',
          icone: Droplet,
          ajuda: 'Um clique, para classificar depois no painel da peça.',
          escolha: { tool: 'terminal', disciplina: 'AGUA_FRIA' } as EscolhaComponente,
        },
        {
          chave: 'PONTO_AGUA_QUENTE',
          rotulo: 'Ponto de água quente (sem tipo)',
          icone: Flame,
          ajuda: 'Um clique, para classificar depois no painel da peça.',
          escolha: { tool: 'terminal', disciplina: 'AGUA_QUENTE' } as EscolhaComponente,
        },
        {
          chave: 'PONTO_ESGOTO',
          rotulo: 'Ponto de esgoto (sem tipo)',
          icone: Waves,
          ajuda: 'Um clique, para classificar depois no painel da peça.',
          escolha: { tool: 'terminal', disciplina: 'ESGOTO' } as EscolhaComponente,
        },
      ],
    },
  ];
}

/**
 * O catálogo, em grupos de leitura.
 *
 * A ordem é a da OBRA, de baixo para cima na sequência em que se levanta:
 * alvenaria e esquadria são o que se desenha o tempo todo e vêm primeiro;
 * estrutura e fundação, embaixo, porque são lançadas depois — e porque a
 * fundação é a única que fica abaixo do piso.
 */
/**
 * Em que COLUNA do menu cada grupo aparece.
 *
 *   1 · arquitetura — alvenaria, esquadrias, cobertura, circulação
 *   2 · estrutura e hidráulica — estrutura, fundação, trechos e pontos hidráulicos
 *   3 · elétrica — iluminação, tomadas, especiais e dados, eletrodutos, a classificar
 *
 * Derivada do TÍTULO, e não gravada em cada grupo: é decisão de leitura do menu,
 * não propriedade da peça — e assim um grupo novo cai numa coluna sem que
 * ninguém precise lembrar de um campo.
 */
function colunaDoGrupo(titulo: string): 1 | 2 | 3 {
  if (titulo.startsWith('Elétrica')) return 3;
  if (titulo.startsWith('Mobiliário — cozinha')) return 2;
  if (titulo.startsWith('Mobiliário')) return 1;
  if (titulo.startsWith('Mecânica — ventilação')) return 2;
  if (titulo.startsWith('Mecânica — dutos')) return 3;
  if (titulo.startsWith('Mecânica')) return 1;
  // Climatização (E3): equipamentos e linha à esquerda, dreno no meio, terminais de ar à direita.
  if (titulo.startsWith('Climatização — dreno')) return 2;
  if (titulo.startsWith('Climatização — terminais')) return 3;
  if (titulo.startsWith('Climatização')) return 1;
  // Incêndio (E1.1): hidrantes/chuveiros à esquerda, tubulação no meio, bombas e válvulas à direita.
  if (titulo.startsWith('Incêndio — hidrantes')) return 1;
  if (titulo.startsWith('Incêndio — tubulação')) return 2;
  if (titulo.startsWith('Incêndio')) return 3;
  // Na família hidráulica o menu é só dela: consumo à esquerda, trechos +
  // reservação + esgoto no meio, registros/conexões/a classificar à direita.
  if (titulo.startsWith('Hidráulica — pontos de consumo')) return 1;
  if (/^Hidráulica — (registros|conexões|a classificar)/.test(titulo)) return 3;
  if (/^(Estrutura|Fundação|Hidráulica)/.test(titulo)) return 2;
  return 1;
}

const GRUPOS: { titulo: string; itens: ItemComponente[] }[] = [
  {
    titulo: 'Alvenaria',
    itens: [
      {
        chave: 'parede',
        rotulo: 'Parede',
        icone: Minus,
        ajuda: 'Traço a traço. A polilinha mitra os cantos sozinha.',
        escolha: { tool: 'parede' },
      },
      {
        chave: 'parede-curva',
        rotulo: 'Parede curva',
        icone: Spline,
        ajuda: 'Três cliques: início, fim e um ponto por onde o arco passa. Vira facetas retas com o arco gravado.',
        escolha: { tool: 'parede-curva' },
      },
      {
        chave: 'retangulo',
        rotulo: 'Parede em retângulo',
        icone: Square,
        ajuda: 'Dois cantos opostos — o gesto de fazer um cômodo.',
        escolha: { tool: 'retangulo' },
      },
      {
        chave: 'poligono',
        rotulo: 'Parede em polígono',
        icone: Hexagon,
        ajuda: 'Contorno fechado de N lados iguais, num gesto só.',
        escolha: { tool: 'poligono' },
      },
    ],
  },
  {
    titulo: 'Esquadrias',
    itens: [
      {
        chave: 'door',
        rotulo: nomeDoTipoDeAbertura('door'),
        icone: DoorOpen,
        ajuda: 'Clique sobre a parede. Nasce com peitoril zero e interrompe o rodapé.',
        escolha: { tool: 'abertura', abertura: 'door' },
      },
      // OS TRÊS MODELOS DE CORRER (03/12/2026, imagem do catálogo do usuário) — ver `ModeloDeCorrer`.
      {
        chave: 'sliding',
        rotulo: nomeDoTipoDeAbertura('sliding', 'correr'),
        icone: MoveHorizontal,
        ajuda: 'Duas folhas correndo dentro do vão, em trilhos paralelos.',
        escolha: { tool: 'abertura', abertura: 'sliding', modeloCorrer: 'correr' },
      },
      // DE 3 E 4 FOLHAS (05/12/2026, decisão do usuário): todas de correr, cada uma no seu trilho.
      ...[3, 4].map((n) => ({
        chave: `sliding-${n}`,
        rotulo: `${nomeDoTipoDeAbertura('sliding', 'correr')} de ${n} folhas`,
        icone: MoveHorizontal,
        ajuda: `${n === 3 ? 'Três' : 'Quatro'} folhas de correr, cada uma no seu trilho: abertas, empilham num lado.`,
        escolha: { tool: 'abertura' as const, abertura: 'sliding' as const, modeloCorrer: 'correr' as const, folhasCorrer: n },
      })),
      {
        chave: 'sliding-deslizar',
        rotulo: nomeDoTipoDeAbertura('sliding', 'deslizar'),
        icone: ArrowLeftRight,
        ajuda: 'Uma folha correndo por fora, encostada numa face da parede — essa faixa de parede fica livre de armário, quadro e interruptor.',
        escolha: { tool: 'abertura', abertura: 'sliding', modeloCorrer: 'deslizar' },
      },
      {
        chave: 'sliding-embutida',
        rotulo: nomeDoTipoDeAbertura('sliding', 'embutida'),
        icone: FoldHorizontal,
        ajuda: 'A folha entra num bolso dentro da parede — exige parede preparada.',
        escolha: { tool: 'abertura', abertura: 'sliding', modeloCorrer: 'embutida' },
      },
      {
        chave: 'window',
        rotulo: nomeDoTipoDeAbertura('window'),
        icone: Grid2x2,
        ajuda: 'Nasce com peitoril; o rodapé passa por baixo dela.',
        escolha: { tool: 'abertura', abertura: 'window' },
      },
      {
        chave: 'passage',
        rotulo: nomeDoTipoDeAbertura('passage'),
        icone: Frame,
        ajuda:
          'Vão SEM esquadria — passagem, arco. Desconta parede e interrompe o rodapé, ' +
          'mas não entra em área de esquadrias.',
        escolha: { tool: 'abertura', abertura: 'passage' },
      },
    ],
  },
  {
    titulo: 'Estrutura',
    itens: [
      {
        chave: 'PILAR',
        rotulo: nomeDoTipoEstrutural('PILAR'),
        icone: RectangleVertical,
        ajuda: 'Um clique no centro. Desconta área de piso do ambiente onde estiver.',
        escolha: { tool: 'estrutural', estrutural: 'PILAR' },
      },
      {
        chave: 'VIGA',
        rotulo: nomeDoTipoEstrutural('VIGA'),
        icone: RectangleHorizontal,
        ajuda: 'Dois cliques, como a parede — o traço é o eixo. O orto vale aqui.',
        escolha: { tool: 'estrutural', estrutural: 'VIGA' },
      },
      {
        chave: 'LAJE',
        rotulo: nomeDoTipoEstrutural('LAJE'),
        icone: Layers,
        ajuda: 'Contorno que fecha voltando ao primeiro vértice. A espessura é a altura.',
        escolha: { tool: 'estrutural', estrutural: 'LAJE' },
      },
    ],
  },
  {
    titulo: 'Fundação',
    itens: [
      {
        chave: 'ESTACA',
        rotulo: nomeDoTipoEstrutural('ESTACA'),
        icone: Circle,
        ajuda: 'Um clique. Nasce redonda e abaixo do piso — a altura é a profundidade.',
        escolha: { tool: 'estrutural', estrutural: 'ESTACA' },
      },
      {
        chave: 'BLOCO_COROAMENTO',
        rotulo: nomeDoTipoEstrutural('BLOCO_COROAMENTO'),
        icone: SquareStack,
        ajuda: 'Um clique. O bloco que amarra as estacas sob o pilar, abaixo do piso.',
        escolha: { tool: 'estrutural', estrutural: 'BLOCO_COROAMENTO' },
      },
      {
        chave: 'VIGA_FUNDACAO',
        rotulo: nomeDoTipoEstrutural('VIGA_FUNDACAO'),
        icone: SeparatorHorizontal,
        ajuda: 'Dois cliques. Baldrame: mesma geometria da viga, cota abaixo do piso.',
        escolha: { tool: 'estrutural', estrutural: 'VIGA_FUNDACAO' },
      },
    ],
  },
  // COBERTURA por último: é o que se levanta por último na obra — e, na lista,
  // fica embaixo da fundação de propósito, porque a ordem aqui é a da sequência
  // de leitura de baixo para cima, não a da altura na edificação.
  {
    titulo: 'Cobertura',
    itens: [
      {
        chave: 'telhado',
        rotulo: 'Água de telhado',
        icone: Triangle,
        ajuda:
          'Contorno que fecha voltando ao primeiro vértice — inclua o beiral. Uma água por ' +
          'gesto; a inclinação e o lado do beiral se ajustam no painel.',
        escolha: { tool: 'telhado' },
      },
      {
        chave: 'cobertura-extrusao',
        rotulo: 'Cobertura por extrusão',
        icone: Tent,
        ajuda:
          'Dois cliques no EIXO em planta; o perfil (duas águas, shed, abóbada, dente de serra) e as ' +
          'alturas vêm da barra. Vira águas planas — uma por trecho do perfil.',
        escolha: { tool: 'cobertura-extrusao' },
      },
    ],
  },
  // CIRCULAÇÃO por último: é o que liga os pavimentos, e só faz sentido depois
  // que há mais de um. Na sequência de leitura de baixo para cima, ela vem
  // depois da cobertura porque é a única família que pertence a DOIS pisos.
  {
    titulo: 'Circulação',
    itens: [
      {
        chave: 'ESCADA',
        rotulo: 'Escada',
        icone: Footprints,
        ajuda:
          'O eixo do lance, com dois cliques (reto) ou mais (patamar em L ou U); duplo ' +
          'clique encerra. O número de degraus sai do desnível até o pavimento de cima — ' +
          'você escolhe o espelho que quer, e a escada fecha no piso.',
        escolha: { tool: 'escada', circulacao: 'ESCADA' },
      },
      {
        chave: 'GERAR_ESCADA',
        rotulo: 'Gerar escada',
        icone: WandSparkles,
        ajuda:
          'Dois cantos da caixa livre — ou duplo clique dentro de um ambiente retangular. A gaveta mostra as escadas ' +
          'que cabem (reta, L, U), pela altura entre pisos acabados e pelas regras da Legislação; Aplicar cria a ' +
          'escada e os corrimãos num Ctrl+Z.',
        escolha: { tool: 'gerar-escada' },
      },
      {
        chave: 'RAMPA',
        rotulo: 'Rampa',
        icone: TrendingUp,
        ajuda:
          'O eixo da rampa, como a escada. A inclinação sai do desnível e do comprimento; ' +
          'acima de 8,33% o painel avisa.',
        escolha: { tool: 'escada', circulacao: 'RAMPA' },
      },
      {
        chave: 'SHAFT',
        rotulo: 'Shaft',
        icone: SquareDashed,
        ajuda:
          'Dois cantos opostos, como o retângulo. Atravessa do pavimento atual ao mais alto (ajuste no painel), ' +
          'fura a laje e atrai as prumadas de água e esgoto automáticas.',
        escolha: { tool: 'nucleo', nucleo: 'SHAFT' },
      },
      {
        chave: 'ELEVADOR',
        rotulo: 'Elevador',
        icone: ArrowUpDown,
        ajuda:
          'A caixa do elevador por dois cantos. Poço, casa de máquinas e capacidade vêm da ficha no painel; ' +
          'pilar ou viga dentro dela é conflito.',
        escolha: { tool: 'nucleo', nucleo: 'ELEVADOR' },
      },
      // GUARDA-CORPO E CORRIMÃO (E7.3): linear, dois cliques, sobre a borda de
      // laje/varanda ou ao longo da escada. A sugestão automática mora em
      // Arquitetura › Acabamentos › Guarda-corpos.
      {
        chave: 'GUARDA_CORPO',
        rotulo: 'Guarda-corpo',
        icone: Fence,
        ajuda: 'Dois cliques ao longo da borda (varanda, mezanino, laje). 1,10 m (NBR 14718); material e item no painel. Sugestão automática: Arquitetura › Guarda-corpos.',
        escolha: { tool: 'guardacorpo', guardaCorpo: 'GUARDA_CORPO' },
      },
      {
        chave: 'CORRIMAO',
        rotulo: 'Corrimão',
        icone: Minus,
        ajuda: 'Dois cliques ao longo da escada ou rampa. 0,92 m (NBR 9050: 0,80–0,92 m).',
        escolha: { tool: 'guardacorpo', guardaCorpo: 'CORRIMAO' },
      },
      // RODAPÉ COMO ELEMENTO (P2.21): o trecho desenhado; o gerador por ambiente mora em Arquitetura › Rodapés.
      {
        chave: 'rodape',
        rotulo: 'Rodapé (trecho)',
        icone: Minus,
        ajuda: 'Dois cliques ao pé da parede. Com trechos no desenho, o quantitativo de rodapé passa a ser a soma deles. Gerador por ambiente: Arquitetura › Rodapés.',
        escolha: { tool: 'rodape' },
      },
      // MURO (kernel 0.104.0): o muro de divisa, a grade ou a mureta com grade; fora do arranjo (não fecha ambiente).
      {
        chave: 'muro',
        rotulo: 'Muro / grade',
        icone: BrickWall,
        ajuda: 'Dois cliques ao longo da divisa. Alvenaria de 1,80 m por padrão; tipo (grade, mureta com grade), altura e portões no painel. Não fecha ambiente nem entra na taxa de ocupação.',
        escolha: { tool: 'muro' },
      },
    ],
  },
  // VAGAS (E2.5): demarcação de piso, um clique no centro. O lançamento
  // automático mora na aba Terreno › Garagem; aqui é a vaga avulsa.
  {
    titulo: 'Vagas',
    itens: [
      {
        chave: 'VAGA_COMUM',
        rotulo: 'Vaga',
        icone: CarFront,
        ajuda: 'Um clique no centro: 2,50 × 5,00 m, de pé. Gire e redimensione no painel. Lançamento em fileiras: Terreno › Vagas.',
        escolha: { tool: 'vaga', vaga: 'COMUM' },
      },
      {
        chave: 'VAGA_PCD',
        rotulo: 'Vaga PCD',
        icone: Accessibility,
        ajuda: '2,50 × 5,00 m mais a faixa de circulação de 1,20 m (NBR 9050): 3,70 m de largura.',
        escolha: { tool: 'vaga', vaga: 'PCD' },
      },
      {
        chave: 'VAGA_IDOSO',
        rotulo: 'Vaga idoso',
        icone: CarFront,
        ajuda: '2,50 × 5,00 m com sinalização própria (Lei 10.741).',
        escolha: { tool: 'vaga', vaga: 'IDOSO' },
      },
      {
        chave: 'VAGA_MOTO',
        rotulo: 'Vaga de moto',
        icone: Bike,
        ajuda: '1,00 × 2,00 m.',
        escolha: { tool: 'vaga', vaga: 'MOTO' },
      },
    ],
  },
  // MOBILIÁRIO (E7.1): componentes do catálogo do kernel, um clique no centro.
  // A família do menu é "MOBILIARIO" — porta própria no ribbon (Arquitetura).
  // FAMÍLIAS ANINHADAS (P2.18): conjuntos — um clique põe o pai e os filhos; os filhos seguem editáveis.
  {
    titulo: 'Mobiliário — conjuntos',
    itens: [
      { chave: 'COMPONENTE_CONJUNTO_BANHEIRO', rotulo: 'Conjunto de banheiro', icone: Bath, ajuda: 'Vaso, lavatório e box de uma vez. Mova e gire pelo conjunto; cada peça continua editável.', escolha: { tool: 'componente', componente: 'CONJUNTO_BANHEIRO' } },
      { chave: 'COMPONENTE_CONJUNTO_JANTAR', rotulo: 'Conjunto de jantar', icone: Table2, ajuda: 'Mesa com quatro cadeiras.', escolha: { tool: 'componente', componente: 'CONJUNTO_JANTAR' } },
      { chave: 'COMPONENTE_CONJUNTO_DORMITORIO', rotulo: 'Conjunto de dormitório', icone: BedDouble, ajuda: 'Cama de casal com dois criados-mudos.', escolha: { tool: 'componente', componente: 'CONJUNTO_DORMITORIO' } },
      { chave: 'COMPONENTE_CONJUNTO_COZINHA', rotulo: 'Conjunto de cozinha', icone: CookingPot, ajuda: 'Bancada com pia, fogão e geladeira em linha.', escolha: { tool: 'componente', componente: 'CONJUNTO_COZINHA' } },
    ],
  },
  {
    titulo: 'Mobiliário — dormitório e sala',
    itens: [
      { chave: 'COMPONENTE_CAMA_CASAL', rotulo: 'Cama de casal', icone: BedDouble, ajuda: '1,40 × 1,90 m. Um clique no centro; gire no painel.', escolha: { tool: 'componente', componente: 'CAMA_CASAL' } },
      { chave: 'COMPONENTE_CAMA_SOLTEIRO', rotulo: 'Cama de solteiro', icone: BedDouble, ajuda: '0,90 × 1,90 m.', escolha: { tool: 'componente', componente: 'CAMA_SOLTEIRO' } },
      { chave: 'COMPONENTE_CRIADO', rotulo: 'Criado-mudo', icone: Lamp, ajuda: '0,50 × 0,40 m.', escolha: { tool: 'componente', componente: 'CRIADO' } },
      { chave: 'COMPONENTE_ARMARIO', rotulo: 'Armário', icone: SquareStack, ajuda: '1,80 × 0,60 × 2,20 m.', escolha: { tool: 'componente', componente: 'ARMARIO' } },
      { chave: 'COMPONENTE_ESTANTE', rotulo: 'Estante', icone: BookOpen, ajuda: '0,90 × 0,40 × 1,80 m.', escolha: { tool: 'componente', componente: 'ESTANTE' } },
      { chave: 'COMPONENTE_SOFA', rotulo: 'Sofá', icone: Sofa, ajuda: '2,00 × 0,90 m.', escolha: { tool: 'componente', componente: 'SOFA' } },
      { chave: 'COMPONENTE_POLTRONA', rotulo: 'Poltrona', icone: Armchair, ajuda: '0,80 × 0,85 m.', escolha: { tool: 'componente', componente: 'POLTRONA' } },
      { chave: 'COMPONENTE_MESA_JANTAR', rotulo: 'Mesa de jantar', icone: Table2, ajuda: '1,40 × 0,90 m.', escolha: { tool: 'componente', componente: 'MESA_JANTAR' } },
      { chave: 'COMPONENTE_CADEIRA', rotulo: 'Cadeira', icone: Armchair, ajuda: '0,45 × 0,45 m.', escolha: { tool: 'componente', componente: 'CADEIRA' } },
      { chave: 'COMPONENTE_RACK', rotulo: 'Rack/TV', icone: Tv, ajuda: '1,60 × 0,45 m.', escolha: { tool: 'componente', componente: 'RACK' } },
      { chave: 'COMPONENTE_ESCRIVANINHA', rotulo: 'Escrivaninha', icone: Table2, ajuda: '1,20 × 0,60 m.', escolha: { tool: 'componente', componente: 'ESCRIVANINHA' } },
      // OUTRO (3c): o genérico — caixa com o nome do modelo; o que ainda não tem tipo próprio entra por aqui.
      { chave: 'COMPONENTE_OUTRO', rotulo: 'Outro (genérico)', icone: RectangleHorizontal, ajuda: 'Caixa com o nome do modelo dentro, para o que ainda não tem tipo próprio. O ponto que pede vem do modelo.', escolha: { tool: 'componente', componente: 'OUTRO' } },
    ],
  },
  {
    titulo: 'Mobiliário — cozinha, serviço e banho',
    itens: [
      { chave: 'COMPONENTE_BANCADA', rotulo: 'Bancada com pia', icone: UtensilsCrossed, ajuda: '1,80 × 0,60 m; liga-se ao ponto de pia (NBR 5626) do mesmo lugar.', escolha: { tool: 'componente', componente: 'BANCADA' } },
      { chave: 'COMPONENTE_BANCADA_SECA', rotulo: 'Bancada', icone: RectangleHorizontal, ajuda: '1,20 × 0,60 m, sem cuba.', escolha: { tool: 'componente', componente: 'BANCADA_SECA' } },
      { chave: 'COMPONENTE_GELADEIRA', rotulo: 'Geladeira', icone: Refrigerator, ajuda: '0,70 × 0,70 × 1,80 m.', escolha: { tool: 'componente', componente: 'GELADEIRA' } },
      { chave: 'COMPONENTE_FOGAO', rotulo: 'Fogão', icone: CookingPot, ajuda: '0,60 × 0,60 m.', escolha: { tool: 'componente', componente: 'FOGAO' } },
      // 0.122.0: os tipos que entravam pelo "Outro" ganharam desenho em planta, 3D e partes próprios.
      { chave: 'COMPONENTE_CHURRASQUEIRA', rotulo: 'Churrasqueira', icone: Flame, ajuda: '0,90 × 0,60 × 2,00 m: base, boca, coifa e o arranque da chaminé. Sem ponto.', escolha: { tool: 'componente', componente: 'CHURRASQUEIRA' } },
      { chave: 'COMPONENTE_TANQUE', rotulo: 'Tanque', icone: Waves, ajuda: '0,60 × 0,60 m; liga-se ao ponto de tanque.', escolha: { tool: 'componente', componente: 'TANQUE' } },
      { chave: 'COMPONENTE_MAQUINA', rotulo: 'Máquina de lavar', icone: WashingMachine, ajuda: '0,60 × 0,65 m; liga-se ao ponto de máquina.', escolha: { tool: 'componente', componente: 'MAQUINA' } },
      { chave: 'COMPONENTE_VASO', rotulo: 'Vaso sanitário', icone: Circle, ajuda: '0,40 × 0,65 m; liga-se ao ponto de vaso.', escolha: { tool: 'componente', componente: 'VASO' } },
      { chave: 'COMPONENTE_LAVATORIO', rotulo: 'Lavatório', icone: Droplet, ajuda: '0,50 × 0,45 m; liga-se ao ponto de lavatório.', escolha: { tool: 'componente', componente: 'LAVATORIO' } },
      { chave: 'COMPONENTE_BOX', rotulo: 'Box', icone: Bath, ajuda: '0,90 × 0,90 m; liga-se ao ponto de chuveiro.', escolha: { tool: 'componente', componente: 'BOX' } },
      { chave: 'COMPONENTE_BANHEIRA', rotulo: 'Banheira', icone: Bath, ajuda: '1,70 × 0,75 m; liga-se ao ponto de banheira.', escolha: { tool: 'componente', componente: 'BANHEIRA' } },
      { chave: 'COMPONENTE_BIDE', rotulo: 'Bidê', icone: Droplets, ajuda: '0,36 × 0,56 m; liga-se ao ponto de bidê.', escolha: { tool: 'componente', componente: 'BIDE' } },
      { chave: 'COMPONENTE_CUBA_APOIO', rotulo: 'Cuba de apoio', icone: CircleDot, ajuda: '0,45 × 0,35 m, a 0,90 m do piso (sobre a bancada); liga-se ao ponto de lavatório.', escolha: { tool: 'componente', componente: 'CUBA_APOIO' } },
    ],
  },
  // MECÂNICA (20/09/2026, roadmap E11.1 — HVAC mínimo): RESERVAS DE ESPAÇO para
  // equipamento (componentes da família CLIMATIZACAO, com folga de manutenção e
  // clash) e o shaft mecânico. Dutos, terminais e cargas ficam fora (P3/P4).
  {
    titulo: 'Mecânica — climatização',
    itens: [
      // E3.1 (04/10/2026): estas duas são RESERVAS de espaço (legado da E11.1). O equipamento que
      // entra na rede, com capacidade e sistema, está em "Climatização — equipamentos".
      { chave: 'COMPONENTE_CONDENSADORA', rotulo: 'Reserva de condensadora', icone: Snowflake, ajuda: 'Reserva 0,85 × 0,33 × 0,70 m com 300 mm de folga em volta; peça dentro da folga, parede ou pilar dentro da caixa é conflito. O equipamento de verdade (com BTU/h e linha) está em Climatização — equipamentos.', escolha: { tool: 'componente', componente: 'CONDENSADORA' } },
      { chave: 'COMPONENTE_EVAPORADORA', rotulo: 'Reserva de evaporadora', icone: AirVent, ajuda: 'Reserva 0,90 × 0,22 × 0,30 m a 2,20 m do piso, com 150 mm de folga. O equipamento de verdade está em Climatização — equipamentos.', escolha: { tool: 'componente', componente: 'EVAPORADORA' } },
    ],
  },
  {
    titulo: 'Mecânica — ventilação e reservas',
    itens: [
      { chave: 'COMPONENTE_EXAUSTOR', rotulo: 'Exaustor / ventilação', icone: Fan, ajuda: 'Reserva 0,40 × 0,40 × 0,40 m a 2,30 m do piso.', escolha: { tool: 'componente', componente: 'EXAUSTOR' } },
      { chave: 'COMPONENTE_CASA_DE_MAQUINAS', rotulo: 'Casa de máquinas', icone: Server, ajuda: 'Reserva 2,00 × 1,50 × 2,50 m com 600 mm de folga — o lugar do equipamento, não o equipamento.', escolha: { tool: 'componente', componente: 'CASA_DE_MAQUINAS' } },
      { chave: 'SHAFT_MECANICO', rotulo: 'Shaft mecânico', icone: Wind, ajuda: 'Shaft (dois cantos) com a disciplina MECÂNICA: a prumada de dutos e linhas frigorígenas; fura a laje e acusa estrutura dentro.', escolha: { tool: 'nucleo', nucleo: 'SHAFT', disciplina: 'MECANICA' } },
    ],
  },
  // DUTOS (20/09/2026, backlog P2 — P2.2): o duto é um TRECHO da disciplina
  // MECANICA (mesma geometria dos canos: dois cliques, duas cotas, "bitola" =
  // diâmetro equivalente). Entra no clash de instalação × estrutura como as
  // outras disciplinas. D2 (10/10/2026): o antigo "Difusor / grelha" de texto
  // livre SAIU daqui — o difusor tipado (E7) já está neste mesmo menu, em
  // "Climatização — terminais de ar"; dois "Difusor" lado a lado confundiam.
  {
    titulo: 'Mecânica — dutos',
    itens: [
      {
        chave: 'REDE_MECANICA',
        rotulo: 'Duto',
        icone: Route,
        ajuda: 'O trecho de duto, com dois cliques, no forro (2,60 m). A bitola é o diâmetro equivalente (200 mm de partida). Conflita com viga e laje como os canos.',
        escolha: { tool: 'rede', disciplina: 'MECANICA' },
      },
    ],
  },
  // INSTALAÇÕES no fim: elas atravessam tudo o que veio antes, e desenhá-las
  // exige que parede e pavimento já existam para o trecho ter onde se apoiar.
  //
  // ⚠️ Duas listas, e não uma com quatro itens: o TRECHO é o cano e o TERMINAL é
  // a tomada. Juntá-los num item só faria a disciplina do ponto sair de estado
  // escondido ("a última que você usou"), e ninguém descobriria que colocou uma
  // tomada como ponto de esgoto até o quantitativo sair errado.
  // ─── POR DISCIPLINA MEP (17/09/2026: *"menubar Instalações está agrupando
  // todas as disciplinas. Melhor separar um menu para cada disciplina MEP:
  // Elétrica; Hidráulica; Mecânica"*). Os grupos levam a disciplina no título
  // porque é do título que saem a aba do ribbon (`gruposDaFamilia`), a coluna
  // do menu e o grupo do painel Componentes — um lugar só decide os três.
  {
    titulo: 'Elétrica — eletrodutos e quadro',
    itens: [
      {
        chave: 'REDE_ELETRICA',
        rotulo: 'Eletroduto',
        icone: Zap,
        ajuda:
          'Dois cliques: o começo e o fim do eletroduto. A cota nasce no forro e ' +
          'se ajusta no painel — clicar duas vezes no MESMO ponto faz uma prumada.',
        escolha: { tool: 'rede', disciplina: 'ELETRICA' },
      },
      {
        chave: 'QUADRO',
        rotulo: 'Quadro de distribuição',
        icone: LayoutGrid,
        ajuda:
          'Um clique. É de onde os circuitos saem — e é no painel Elétrica que ' +
          'eles são criados e que o quadro de cargas se monta.',
        escolha: { tool: 'quadro' },
      },
    ],
  },
  {
    titulo: 'Hidráulica — trechos',
    itens: [
      {
        chave: 'REDE_AGUA_FRIA',
        rotulo: 'Água fria',
        icone: Droplet,
        ajuda: 'O trecho de água fria, com dois cliques. Encaixa nos pontos já colocados.',
        escolha: { tool: 'rede', disciplina: 'AGUA_FRIA' },
      },
      {
        chave: 'REDE_AGUA_QUENTE',
        rotulo: 'Água quente',
        icone: Flame,
        ajuda: 'O trecho de água quente. Mesma bitola e mesmo gesto da fria, cor diferente.',
        escolha: { tool: 'rede', disciplina: 'AGUA_QUENTE' },
      },
      {
        chave: 'REDE_ESGOTO',
        rotulo: 'Esgoto',
        icone: Waves,
        ajuda:
          'O trecho de esgoto. Ele nasce ABAIXO do piso, e as duas cotas são ' +
          'independentes — é assim que se dá caimento.',
        escolha: { tool: 'rede', disciplina: 'ESGOTO' },
      },
      {
        chave: 'REDE_PLUVIAL',
        rotulo: 'Águas pluviais',
        icone: CloudRain,
        ajuda:
          'O condutor de águas pluviais — rede independente do esgoto (NBR 10844). ' +
          'Nasce enterrado, como o esgoto; as duas cotas dão o caimento.',
        escolha: { tool: 'rede', disciplina: 'PLUVIAL' },
      },
    ],
  },
  // ─── INCÊNDIO (30/09/2026, E1.1 do roadmap de incêndio) ────────────────────
  {
    titulo: 'Incêndio — tubulação',
    itens: [
      {
        chave: 'REDE_INCENDIO',
        rotulo: 'Tubulação de incêndio',
        icone: Flame,
        ajuda:
          'O trecho da rede de incêndio — hidrantes, mangotinhos e sprinklers na mesma rede. ' +
          'Nasce junto ao teto, DN 65; a coluna é o trecho vertical entre pavimentos.',
        escolha: { tool: 'rede', disciplina: 'INCENDIO' },
      },
    ],
  },
  // ─── A TAXONOMIA DO PONTO ELÉTRICO ────────────────────────────────────────
  //
  // Três grupos, informados pelo usuário em 09/09/2026, e é como um projeto
  // elétrico se organiza: iluminação, tomadas, especiais/dados. Antes havia UM
  // item — "Ponto elétrico" — e a classificação era texto livre no painel, o
  // que não dá grupo nem contagem confiável.
  //
  // ⚠️ A chave de cada item é `PONTO_` + o tipo do kernel. É ela que o
  // inventário emite e que `fichaDoComponente` resolve: divergir aqui deixaria
  // a peça na lista sem grupo.
  ...gruposDoPontoEletrico(),
  // ─── A TAXONOMIA DO PONTO HIDRÁULICO (18/09/2026) ─────────────────────────
  ...gruposDoPontoHidraulico(),
];

/**
 * ─── O CATÁLOGO SAI DAQUI PARA QUEM MAIS PRECISA DELE ───────────────────────
 *
 * O painel "Componentes" (`PainelComponentes.tsx`) lista o que JÁ está desenhado
 * e precisa exatamente do mesmo par nome+ícone que este menu usa para OFERECER.
 * Se cada um tivesse a sua tabela, o item criado por "Porta de correr" apareceria
 * no gerenciador com outro ícone — e o comentário de cima ("um ícone por item,
 * sem repetir") viraria letra morta em metade da tela.
 *
 * A chave é a mesma que `itemAtivo` já usava: `tool` para parede, `Opening['kind']`
 * para esquadria, `StructuralKind` para estrutura e fundação.
 */
export type ChaveDeComponente = string;

export interface FichaDeComponente {
  rotulo: string;
  icone: React.ComponentType<{ className?: string }>;
  /** Título do grupo de leitura — "Alvenaria", "Esquadrias", "Estrutura", "Fundação". */
  grupo: string;
  /**
   * Posição no catálogo inteiro (0, 1, 2…): é a ordem dos SUBGRUPOS dentro de
   * cada família no gerenciador (Pilar antes de Viga antes de Laje — a ordem em
   * que o menu oferece), sem uma segunda lista para envelhecer.
   */
  ordem: number;
}

/** A ordem de leitura dos grupos, para quem lista sem repetir o arranjo. */
export const ORDEM_DOS_GRUPOS: string[] = GRUPOS.map((g) => g.titulo);

const FICHAS: Record<string, FichaDeComponente> = Object.fromEntries(
  GRUPOS.flatMap((g) => g.itens.map((i) => ({ item: i, grupo: g.titulo }))).map(({ item, grupo }, ordem) => [
    item.chave,
    { rotulo: item.rotulo, icone: item.icone, grupo, ordem },
  ]),
);
// As peças SOBRE O TRECHO têm UM item no menu (a disciplina vem do trecho), mas
// o inventário emite a chave com a disciplina REAL da peça: um registro de
// água quente é `PONTO_AGUA_QUENTE_REGISTRO_GAVETA`. A ficha é a mesma do item.
for (const t of TIPOS_DE_PONTO_HIDRAULICO) {
  if (!ehSobreOTrecho(t)) continue;
  const [primeira, ...outras] = DISCIPLINAS_DO_PONTO_HIDRAULICO[t];
  const ficha = FICHAS[`PONTO_${primeira}_${t}`];
  for (const d of outras) if (ficha) FICHAS[`PONTO_${d}_${t}`] = ficha;
}

/**
 * Nome, ícone e grupo de um componente pela chave. `null` quando a chave não é
 * de componente (divisa, medição) — quem chama decide o que fazer com isso, em
 * vez de receber um ícone genérico que mente sobre a família da peça.
 */
export function fichaDoComponente(chave: ChaveDeComponente): FichaDeComponente | null {
  return FICHAS[chave] ?? null;
}

/** As ferramentas que o menu governa. Fora desta lista, ele fica apagado. */
const TOOLS_DE_COMPONENTE: BlueprintTool[] = [
  'parede',
  'parede-curva',
  'retangulo',
  'poligono',
  'abertura',
  'estrutural',
  'telhado',
  'cobertura-extrusao',
  'escada',
  'gerar-escada',
  'nucleo',
  'guardacorpo',
  'muro',
  'rodape',
  'vaga',
  'componente',
  'rede',
  'terminal',
  'quadro',
];

/**
 * A FAMÍLIA que o menu oferece.
 *
 * Com o ribbon (13/09/2026) o catálogo se divide entre abas: o que se CONSTRÓI
 * (alvenaria, esquadria, estrutura, fundação, cobertura, circulação) fica em
 * Arquitetura; desde 17/09/2026 cada disciplina MEP tem a sua aba — ELÉTRICA
 * (pontos, eletrodutos, quadro) e HIDRÁULICA (água fria, quente, esgoto). É o
 * mesmo catálogo, filtrado — e não três catálogos — para a ficha do componente
 * (`fichaDoComponente`) continuar única.
 */
export type FamiliaDeComponentes = 'CONSTRUCAO' | 'ESTRUTURA' | 'ELETRICA' | 'HIDRAULICA' | 'MOBILIARIO' | 'MECANICA' | 'INCENDIO';

function familiaDoGrupo(tituloDoGrupo: string): FamiliaDeComponentes {
  if (/^Elétrica/.test(tituloDoGrupo)) return 'ELETRICA';
  if (/^Hidráulica/.test(tituloDoGrupo)) return 'HIDRAULICA';
  if (/^Mecânica/.test(tituloDoGrupo)) return 'MECANICA';
  if (/^Climatização/.test(tituloDoGrupo)) return 'MECANICA';
  if (/^Incêndio/.test(tituloDoGrupo)) return 'INCENDIO';
  if (/^Mobiliário/.test(tituloDoGrupo)) return 'MOBILIARIO';
  // ESTRUTURA (08/10/2026): pilar, viga, laje e a fundação moram na aba Estrutural — saíram de Arquitetura.
  if (/^(Estrutura|Fundação)/.test(tituloDoGrupo)) return 'ESTRUTURA';
  return 'CONSTRUCAO';
}

function gruposDaFamilia(familia: FamiliaDeComponentes | undefined) {
  if (!familia) return GRUPOS;
  return GRUPOS.filter((g) => familiaDoGrupo(g.titulo) === familia);
}

interface Props {
  tool: BlueprintTool;
  tipoAbertura: Opening['kind'];
  tipoEstrutural: StructuralKind;
  /** Opcional pela razão de `aguas` no painel: chamadas antigas não a conhecem. */
  tipoCirculacao?: TipoCirculacao;
  /** O modelo da porta de correr ativo (0.110.0): acende o item certo dos três. Ausente = "de correr". */
  modeloCorrer?: ModeloDeCorrer;
  /** Quantas folhas tem a "de correr" ativa (05/12/2026): 3 e 4 acendem o item delas. Ausente = 2. */
  folhasCorrer?: number;
  /** O núcleo vertical ativo (E2.4). */
  tipoDeNucleo?: TipoDeNucleo;
  /** A disciplina do shaft ativo (E11.1): `MECANICA` acende "Shaft mecânico" em vez de "Shaft". */
  disciplinaDoNucleo?: DisciplinaDeRede | null;
  /** O tipo de guarda-corpo ativo (E7.3). */
  tipoDeGuardaCorpo?: TipoDeGuardaCorpo;
  /** O tipo de vaga ativo (E2.5). */
  tipoDeVaga?: TipoDeVaga;
  /** O componente ativo (E7.1). */
  tipoDeComponente?: TipoDeComponente;
  /** Para o botão DIZER qual trecho/ponto está ativo. Sem eles, rede e ponto não acendem. */
  disciplinaDeRede?: DisciplinaDeRede;
  tipoDePontoEletrico?: TipoDePontoEletrico | null;
  tipoDeInterruptor?: TipoDeInterruptor | null;
  /** A classificação hidráulica ativa na barra (18/09/2026). */
  tipoDePontoHidraulico?: TipoDePontoHidraulico | null;
  /** A prumada de esgoto ativa (tubo de queda / ventilação). */
  prumadaDeRede?: 'QUEDA' | 'VENTILACAO' | null;
  /** Só uma família do catálogo. Ausente = o catálogo inteiro (chamadas antigas). */
  familia?: FamiliaDeComponentes;
  /** O rótulo do botão sem componente ativo. Padrão "Componentes". */
  rotulo?: string;
  onEscolher: (e: EscolhaComponente) => void;
}

/** A chave de catálogo do que está ativo. */
function chaveAtiva(p: Props): string | null {
  const { tool } = p;
  if (!TOOLS_DE_COMPONENTE.includes(tool)) return null;
  if (tool === 'abertura') {
    if (p.tipoAbertura === 'sliding' && p.modeloCorrer && p.modeloCorrer !== 'correr') return `sliding-${p.modeloCorrer}`;
    if (p.tipoAbertura === 'sliding' && (p.folhasCorrer ?? 2) > 2) return `sliding-${p.folhasCorrer}`;
    return p.tipoAbertura;
  }
  if (tool === 'estrutural') return p.tipoEstrutural;
  if (tool === 'escada') return p.tipoCirculacao ?? 'ESCADA';
  if (tool === 'gerar-escada') return 'GERAR_ESCADA';
  if (tool === 'nucleo') return (p.tipoDeNucleo ?? 'SHAFT') === 'SHAFT' && p.disciplinaDoNucleo === 'MECANICA' ? 'SHAFT_MECANICO' : p.tipoDeNucleo ?? 'SHAFT';
  if (tool === 'guardacorpo') return p.tipoDeGuardaCorpo ?? 'GUARDA_CORPO';
  if (tool === 'vaga') return `VAGA_${p.tipoDeVaga ?? 'COMUM'}`;
  if (tool === 'componente') return `COMPONENTE_${p.tipoDeComponente ?? 'CAMA_CASAL'}`;
  if (tool === 'quadro') return 'QUADRO';
  if (tool === 'rede') {
    if (!p.disciplinaDeRede) return null;
    if (p.prumadaDeRede) return `REDE_${p.disciplinaDeRede}_${p.prumadaDeRede}`;
    return `REDE_${p.disciplinaDeRede}`;
  }
  if (tool === 'terminal') {
    if (!p.disciplinaDeRede) return null;
    if (p.disciplinaDeRede !== 'ELETRICA') {
      // Peça sobre o trecho tem UM item, registrado na primeira disciplina admitida.
      if (p.tipoDePontoHidraulico && ehSobreOTrecho(p.tipoDePontoHidraulico)) {
        return `PONTO_${DISCIPLINAS_DO_PONTO_HIDRAULICO[p.tipoDePontoHidraulico][0]}_${p.tipoDePontoHidraulico}`;
      }
      return p.tipoDePontoHidraulico ? `PONTO_${p.disciplinaDeRede}_${p.tipoDePontoHidraulico}` : `PONTO_${p.disciplinaDeRede}`;
    }
    if (!p.tipoDePontoEletrico) return 'PONTO_ELETRICA';
    if (p.tipoDePontoEletrico === 'INTERRUPTOR')
      return p.tipoDeInterruptor ? `PONTO_INTERRUPTOR_${p.tipoDeInterruptor}` : null;
    return `PONTO_${p.tipoDePontoEletrico}`;
  }
  return tool;
}

/** Qual item DESTA família está ativo agora, se algum. */
function itemAtivo(p: Props, grupos: typeof GRUPOS): ItemComponente | null {
  const chave = chaveAtiva(p);
  if (!chave) return null;
  return grupos.flatMap((g) => g.itens).find((i) => i.chave === chave) ?? null;
}

export default function MenuComponentes(props: Props) {
  const { familia, rotulo = 'Componentes', onEscolher } = props;
  const grupos = gruposDaFamilia(familia);
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Pela TELA, não pelo pai: no dedo a faixa rola de lado e recortaria o menu (`usePopoverFixo`).
  const posicao = usePopoverFixo(aberto, caixaRef, menuRef);

  // `mousedown`, não `click`: com `click` o toggle do próprio botão dispara
  // depois do fechamento e o menu reabre. Mesma armadilha do `MenuExibir`.
  useEffect(() => {
    if (!aberto) return;
    function foraDaCaixa(e: MouseEvent) {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('mousedown', foraDaCaixa);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', foraDaCaixa);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  const ativo = itemAtivo(props, grupos);
  const Icone = ativo?.icone ?? Blocks;
  // Só as colunas que esta família preenche: o menu de Instalações não pode
  // abrir com uma coluna vazia à esquerda.
  const colunas = ([1, 2, 3] as const).filter((c) => grupos.some((g) => colunaDoGrupo(g.titulo) === c));
  const larguraDoMenu = colunas.length === 3 ? 'w-[46rem] lg:grid-cols-3' : colunas.length === 2 ? 'w-[31rem]' : 'w-72';

  return (
    <div className="relative" ref={caixaRef}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        title={
          familia === 'ELETRICA'
            ? 'Pontos elétricos, eletroduto e quadro de distribuição'
            : familia === 'HIDRAULICA'
              ? 'Água fria, água quente e esgoto — trechos e pontos'
              : familia === 'MOBILIARIO'
                ? 'Mobiliário, louças, bancadas, armários e equipamentos — o catálogo de componentes'
                : familia === 'MECANICA'
                  ? 'Reservas de espaço de climatização e ventilação, e o shaft mecânico'
                  : familia === 'INCENDIO'
                    ? 'Rede de incêndio — tubulação, hidrantes, mangotinhos, sprinklers, VGA e bombas'
                    : familia === 'ESTRUTURA'
                      ? 'Pilar, viga e laje; estaca, bloco de coroamento e viga baldrame — desenho peça a peça'
                      : familia === 'CONSTRUCAO'
                        ? 'Parede, esquadria, cobertura, circulação e vagas — a estrutura está na aba Estrutural'
                        : 'Parede, esquadria, estrutura, fundação e cobertura — tudo que o desenho constrói'
        }
        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium pointer-coarse:min-h-8 transition-colors ${
          ativo
            ? 'border-blue-600 bg-blue-600 text-white'
            : aberto
              ? 'border-blue-600 bg-blue-50 text-blue-700'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        <Icone className="h-3.5 w-3.5" />
        {/* Com um componente ativo o botão passa a DIZER QUAL. Menu fechado não
            pode esconder o estado — é a razão do contador em `MenuExibir`, aqui
            levada a um seletor: sem isso, "por que está saindo janela?" vira
            uma caçada dentro de um menu que ninguém abriu. */}
        {ativo ? ativo.rotulo : rotulo}
        <ChevronDown className="h-3 w-3" />
      </button>

      {aberto ? (
        <div
          role="menu"
          aria-label="Componentes do desenho"
          // ⚠️ TRÊS COLUNAS, e não uma. Com a taxonomia elétrica o catálogo
          // passou de 20 para 33 itens em 12 grupos, e numa coluna só de 288 px
          // o menu chegava a ~1.000 px de altura — saía da tela e obrigava a
          // rolar dentro de um popover. Relato de uso em 10/09/2026: "o popover
          // componentes ficou enorme".
          //
          // As colunas são por ÁREA (arquitetura · estrutura e instalações ·
          // elétrica), para o olho achar o grupo pelo assunto e não pela
          // posição na lista. Em tela estreita elas se empilham.
          ref={menuRef}
          style={posicao}
          className={`z-30 grid max-w-[calc(100vw-2rem)] grid-cols-1 gap-x-3 rounded-[10px] border border-slate-200 bg-white p-2 shadow-lg ${
            colunas.length > 1 ? 'sm:grid-cols-2' : ''
          } ${larguraDoMenu}`}
        >
          {colunas.map((coluna) => (
            <div key={coluna} className="min-w-0">
              {grupos.filter((g) => colunaDoGrupo(g.titulo) === coluna).map((grupo, i) => (
            <div key={grupo.titulo}>
              <div
                className={`flex items-center gap-2 px-2 pb-0.5 ${i > 0 ? 'mt-1 pt-1.5' : 'pt-1'}`}
              >
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {grupo.titulo}
                </span>
                <span className="h-px flex-1 bg-slate-100" />
              </div>
              {grupo.itens.map((item) => {
                const IconeItem = item.icone;
                const selecionado = ativo?.chave === item.chave;
                // A letra que arma o item pelo teclado (F1) — a mesma regra que o atalho usa.
                const letra = letraDoAtalho(item.escolha);
                return (
                  <button
                    key={item.chave}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selecionado}
                    onClick={() => {
                      onEscolher(item.escolha);
                      setAberto(false);
                    }}
                    title={letra ? `${item.ajuda} Atalho: ${letra}.` : item.ajuda}
                    aria-keyshortcuts={letra ?? undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs pointer-coarse:min-h-9 transition-colors ${
                      selecionado
                        ? 'bg-blue-50 font-medium text-blue-700'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <IconeItem className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.rotulo}</span>
                    {/* `aria-hidden`: a letra é dica VISUAL — no nome acessível ela viraria
                        "Parede W". O atalho vai pelo `aria-keyshortcuts` do item. */}
                    {letra && (
                      <kbd aria-hidden="true" className="ml-auto shrink-0 rounded border border-slate-200 bg-slate-50 px-1 text-[10px] font-medium text-slate-500">
                        {letra}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
