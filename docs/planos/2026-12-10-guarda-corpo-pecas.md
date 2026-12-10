# Guarda-corpo por peças — material e aparência por peça (frente 3a, guarda-corpo)

Data: 10/12/2026. Frente: `guarda-corpo-pecas`. Passos anteriores da 3a: orçamento por parte da esquadria (#1011, #1012)
e aparência por material (#1013).

## Pedido original

Do pedido de Quantitativos › Componentes: *"Além de cadastro de modelos de componentes também um editor de componentes
do mesmo jeito que o revit tem editor de … família e materiais"*. Na 3a, depois da esquadria, vinha *"partes do
guarda-corpo"*. Em 10/12/2026 o usuário decidiu:

- **Vistas:** as mesmas da esquadria — fachada, corte e 3D — **e também a planta**.
- **Peças:** corrimão, montantes e vedação, **mais** rodapé/base de fixação, travessa intermediária e chapim/pingadeira.
- **Extensível:** *"Faça de uma forma que se for necessário incluir uma peça seja possível"* — incluir peça pelo
  próprio app, sem programar.
- **Caminho A** (peças calculadas a partir da peça única, uma conta só para todas as vistas), em **duas entregas**.
  Direção aprovada em 10/12/2026.

## Por que

Hoje o guarda-corpo é uma placa só: no 3D, uma caixa por trecho na cor do tipo de vedação (`material`: metálico, vidro,
alvenaria, madeira, inox — `Blueprint3DViewer.tsx`, `paineisDeGuardaCorpo`); na planta, linha dupla com balaústres
desenhados a cada 12 cm só como enfeite (`BlueprintCanvas.tsx`, `desenharGuardaCorpo`); na fachada, no corte, no PDF
e no DXF ele **não aparece**. O orçamento conta o guarda-corpo inteiro em m ou m² (`blueprintBudget.ts`,
`COMPRIMENTO_GUARDA_CORPO` / `AREA_GUARDA_CORPO`). Não dá para dizer que o corrimão é de inox e o vidro é laminado 8+8,
nem orçar o montante por unidade. A esquadria já ganhou isso (material por parte, aparência pela biblioteca); o
guarda-corpo é a próxima família.

## Objetivos

1. **Peças na peça:** o guarda-corpo ganha uma lista de **peças**, cada uma com nome, **arranjo**, medidas e o código
   de um material da biblioteca (`blueprint_materials`).
2. **Três arranjos cobrem qualquer peça** — incluir uma peça nova é escolher o arranjo e preencher as medidas:

   | Arranjo | Geometria | Orçada em |
   |---|---|---|
   | **Contínua** (`CONTINUA`) | perfil que corre a polilinha inteira, entre duas alturas, com largura transversal | m |
   | **Repetida** (`REPETIDA`) | uma peça em cada ponta e canto, e no meio a cada no máximo X mm | un |
   | **Painel** (`PAINEL`) | preenche o trecho inteiro entre duas alturas, com espessura | m² |

3. **Peças prontas por tipo de vedação:** um botão monta a lista padrão do tipo (tabela em "Peças padrão"); o usuário
   edita, inclui e exclui.
4. **Uma conta, todas as vistas:** uma função pura transforma (guarda-corpo, paredes do pavimento) em sólidos; planta,
   3D e orçamento (entrega 1) e fachada, corte, PDF e DXF (entrega 2) leem dela. Peça nova aparece em todas as vistas
   sem código novo.
5. **Aparência pela biblioteca:** cor, hachura e opacidade de cada peça vêm do material dela, lido na hora de desenhar
   (o mesmo caminho da esquadria, `aparenciaDaParte`). Mudou o material, mudam todos os desenhos.
6. **Cadastro de modelos:** o modelo de guarda-corpo (Modelos de componentes › Guarda-corpos) também guarda a lista de
   peças; aplicar o modelo copia a lista para a peça.

## Não-objetivos e anti-objetivos

- **Sem geometria livre** (decisão do usuário na frente 3): nada de desenhar a peça à mão; só os três arranjos.
- **Desenho antigo não muda:** guarda-corpo **sem** lista de peças continua exatamente como hoje em todas as vistas, no
  orçamento e no hash. Nenhum golden muda além do bump de versão do kernel.
- **Não muda o cálculo do kernel** (área de ambiente, encosto, sugestão automática): as peças são desenho e orçamento.
- IFC continua como hoje (um sólido por trecho) — fora das duas entregas.
- Anti-objetivo: a linha do orçamento do item do guarda-corpo (`COMPRIMENTO_GUARDA_CORPO` / `AREA_GUARDA_CORPO` /
  `COMPRIMENTO_CORRIMAO`) **não some nem muda** — as linhas por peça **somam** a ela, como na esquadria (decisão (b) de 09/12/2026).

## Abordagens consideradas

- **A — peças calculadas a partir da peça única (escolhida).** A peça continua uma (polilinha, altura, tipo de
  vedação) e ganha a lista de peças; uma função calcula os sólidos. Mover, copiar, aplicar modelo e desfazer seguem
  sendo uma operação. Mesmo caminho da esquadria (`retangulosDasPartes`).
- **B — cada peça vira um objeto do desenho** (corrimão como peça, montantes como componentes). Mais livre, mas mover o
  guarda-corpo vira mover dezenas de peças e o modelo do cadastro deixa de servir. Descartada.
- **C — peças só no orçamento.** Não atende as vistas. Descartada.

## O desenho

### Dados (kernel 0.119.0)

```ts
export const ARRANJOS_DE_PECA = ['CONTINUA', 'REPETIDA', 'PAINEL'] as const;
export type ArranjoDePeca = (typeof ARRANJOS_DE_PECA)[number];

/** Uma altura da peça: medida do piso do pavimento ('PISO') ou para baixo a partir do topo do guarda-corpo ('TOPO'). */
export interface AlturaDaPeca { ref: 'PISO' | 'TOPO'; mm: number }   // mm inteiro ≥ 0

export interface PecaDoGuardaCorpo {
  id: string;            // 'p1', 'p2'… único na peça, nunca reaproveitado
  nome: string;          // 1–40 caracteres, aparado
  arranjo: ArranjoDePeca;
  de: AlturaDaPeca;      // onde começa (embaixo)
  ate: AlturaDaPeca;     // onde termina (em cima)
  larguraMm: number;     // inteiro > 0 — transversal à linha (no PAINEL, a espessura)
  comprimentoMm?: number;  // só REPETIDA: medida ao longo da linha, inteiro > 0
  espacamentoMm?: number;  // só REPETIDA: distância máxima entre duas, inteiro ≥ 50
  material?: string;     // código na biblioteca; ausente = aparência padrão
}

interface GuardaCorpo { …; pecas?: PecaDoGuardaCorpo[] }   // ausente = como hoje
```

- **Por que as alturas têm referência:** o corrimão fica no topo e o rodapé no piso; mudar a altura do guarda-corpo de
  1,10 para 1,20 m tem de levar o corrimão junto e deixar o rodapé onde está. `de`/`ate` com `ref: 'TOPO'` acompanham.
- **Validação no kernel** (nos comandos que gravam `pecas`) é só de **forma**: até **12** peças; `id` único; nome
  1–40; inteiros nos limites acima; campos de `REPETIDA` presentes só nela. Erro com `KernelError('BAD_GUARD_PART', …)`.
  O kernel **não** confere `de < ate` resolvido (chamada minha, depois da revisão): uma peça que fica sem tamanho por
  causa da altura não pode travar a edição das outras. Quem confere é o **drawer** (não grava peça com `de ≥ ate` na
  altura atual, e diz por quê).
- **Peça sem tamanho** (altura mudou depois): não gera sólido, não entra no orçamento, e o painel avisa ("Rodapé: sem
  altura com o guarda-corpo de 30 cm"). `pecasPadrao` recebe a altura e **omite** as peças que não cabem nela.
- **Comandos:** `AddGuardaCorpo.pecas?` e `SetGuardaCorpoProps.pecas?: PecaDoGuardaCorpo[] | null` (`null` tira a
  lista — volta ao desenho de hoje). `MoveGuardaCorpo` carrega a lista sem mudar. (Copiar, duplicar e espelhar
  guarda-corpo não existem hoje — `blueprintSelecao.ts` e `blueprintAreaDeTransferencia.ts` não o tratam — e seguem
  fora.)
- **Trocar o tipo de vedação (`material`) ou o `tipo` com lista presente:** a lista **fica** (chamada minha — dado
  editado pelo usuário não some calado); só a aparência padrão das peças sem material segue o novo tipo. Para trocar a
  lista pela padrão do novo tipo, o botão "Refazer pelo tipo" (com confirmação), que ocupa o lugar de "Detalhar peças"
  quando já há lista.
- **Hash canônico:** `pecas` entra só quando presente, em ordem da lista, com `material` só quando presente. Desenho sem
  peças tem o mesmo hash de hoje.
- **O enum `material` fica** como o **tipo de vedação**: escolhe a lista padrão e a aparência padrão das peças sem
  material. O rótulo na tela continua o de hoje.

### A conta única: `utils/blueprintGuardaCorpoPecas.ts`

```ts
export interface SolidoDaPeca {
  pecaId: string; arranjo: ArranjoDePeca; trecho: number;   // trecho da polilinha (1 = primeiro)
  centro: Point; direcao: Point;    // em planta, mm; direcao = unitário ao longo do trecho
  comprimentoMm: number; larguraMm: number;                 // ao longo × transversal
  zMinMm: number; zMaxMm: number;   // acima do piso do pavimento
}
export function solidosDoGuardaCorpo(g: GuardaCorpo, paredesDoNivel: readonly ParedeDaLinha[]): SolidoDaPeca[];
export function pecasPadrao(tipo: TipoDeGuardaCorpo, vedacao: MaterialDeGuardaCorpo, alturaMm: number, espessuraMm?: number): PecaDoGuardaCorpo[];
export function medidasDasPecas(g: GuardaCorpo, paredes: …): Map<string, { comprimentoM: number; areaM2: number; unidades: number }>;
```

- **Percurso:** os pontos **desenhados** (`pontosDesenhadosDoGuardaCorpo` — a ponta presa na fachada para na face da
  parede), os mesmos da planta de hoje, para todas as vistas e para o orçamento das peças. `ParedeDaLinha` (hoje local
  em `blueprintGuardaCorpoNaParede.ts`) passa a ser exportado. Consequência aceita (chamada minha): o corrimão por
  peça, em m, sai um pouco **menor** que a linha do item do guarda-corpo, que mede a polilinha crua
  (`comprimentoDoGuardaCorpo`) — a peça mede o que se compra; a linha do item fica como está.
- **CONTINUA e PAINEL:** um sólido por trecho, centrado no eixo, comprimento = trecho. Nos cantos não há corte em
  meia-esquadria no 3D (as caixas se sobrepõem, como o painel de hoje); na planta a faixa é desenhada com junta em
  meia-esquadria — rotina **nova** (o `desenharGuardaCorpo` de hoje desloca vértice a vértice, sem meia-esquadria).
- **REPETIDA:** um em cada vértice da polilinha (pontas e cantos, **sem repetir** no canto); em cada trecho de
  comprimento L, `n = ceil(L / espacamentoMm)` vãos iguais, uma peça em cada divisão interna. Centrada no ponto,
  alinhada ao trecho (no vértice, ao trecho que chega; na primeira ponta, ao primeiro).
- **Medidas para orçamento:** CONTINUA = Σ comprimentos (m); PAINEL = Σ comprimento × (zMax − zMin) (m², **bruta**: não
  desconta montantes — a área de hoje também é bruta); REPETIDA = número de sólidos (un). Toda peça também em `un`
  (número de trechos para CONTINUA/PAINEL), para item cotado por unidade.

### Peças padrão (`pecasPadrao`) — valores são chamada minha, editáveis na peça

Alturas: `P+x` = x mm do piso; `T−x` = x mm abaixo do topo.

| Tipo / vedação | Peças (arranjo · de→até · largura · extras) |
|---|---|
| Guarda-corpo · **Vidro** | Corrimão (Contínua · T−40→T · 50) · Vidro (Painel · P+100→T−40 · 10) · Perfil de base (Contínua · P+0→P+100 · 40) |
| Guarda-corpo · **Metálico (gradil)** | Corrimão (Contínua · T−50→T · 50) · Travessa inferior (Contínua · P+80→P+120 · 30) · Montante (Repetida · P+0→T−50 · 50 · comp. 50 · a cada 1500) · Balaústre (Repetida · P+120→T−50 · 20 · comp. 20 · a cada 120) |
| Guarda-corpo · **Aço inox** | Corrimão (Contínua · T−50→T · 50) · Travessa (Contínua · P+350→P+380 · 20) · Travessa (Contínua · P+700→P+730 · 20) · Montante (Repetida · P+0→T−50 · 40 · comp. 40 · a cada 1200) |
| Guarda-corpo · **Madeira** | Corrimão (Contínua · T−60→T · 80) · Rodapé (Contínua · P+0→P+150 · 30) · Montante (Repetida · P+0→T−60 · 80 · comp. 80 · a cada 1200) · Balaústre (Repetida · P+150→T−60 · 30 · comp. 30 · a cada 120) |
| Guarda-corpo · **Alvenaria (mureta)** | Mureta (Painel · P+0→T−30 · espessura da peça, ou 150) · Chapim (Contínua · T−30→T · espessura + 50) |
| **Corrimão** (qualquer vedação) | Corrimão (Contínua · T−40→T · 40) · Suporte (Repetida · P+0→T−40 · 20 · comp. 20 · a cada 1000) |

### Aparência

- Por peça, com material: `aparenciaDaParte`-equivalente lendo cor, hachura e opacidade do material da biblioteca
  (`blueprintMateriais.ts`: `cor`, `hachuraDoMaterial`, `opacidadeDoMaterial`).
- Sem material (ou código fora da biblioteca): padrão pelo tipo de vedação para PAINEL (as cores do 3D de hoje: vidro
  `#bae6fd` 0,4; madeira `#a16207`; alvenaria `#e7e5e4`; metálico/inox `#334155`) e `#334155` para CONTINUA/REPETIDA
  (`#a16207` na vedação madeira). Em telas 2D a peça sem material fica sem preenchimento, só contorno — como a fachada
  da esquadria.
- Selecionado: tudo em azul de seleção, como hoje. Sugerido: tudo a 0,45, como hoje.

### Entrega 1 — peças, planta, 3D, orçamento e cadastro

- **Kernel** 0.119.0 (dados, validação, comandos, hash) — receita conhecida do bump (suíte antes, sed,
  `build-planta-api-kernel`, goldens e marcos).
- **Painel do guarda-corpo selecionado** (`PainelGuardaCorpoSelecionado.tsx`): seção **"Peças"** em `StandardTable`
  (nome, arranjo, medidas resumidas, material), botões **"Detalhar peças"** (monta a lista padrão; desligado com motivo
  quando já há lista), **"Incluir peça"** e, por linha, editar e excluir (`useConfirm`). Editar/incluir em **drawer
  padrão** (§26): nome, arranjo, "De" e "Até" (número + "do piso" / "abaixo do topo"), largura, e, na Repetida,
  comprimento e espaçamento; material pelo `SeletorDeMaterial`. Cada gravação é **um** `SetGuardaCorpoProps` (um
  desfazer). Aviso por peça sem tamanho. "Voltar ao desenho simples" tira a lista (`pecas: null`), com confirmação.
- **Planta (tela):** com lista, cada sólido vira sua pegada vista de cima (faixa para Contínua/Painel, retângulo para
  Repetida), preenchida na cor e hachura do material, contorno fino; desenhadas em ordem de `zMax` crescente (a mais
  alta por cima, como se vê de cima). Sem lista, o desenho de hoje. Clique/seleção pela polilinha, como hoje.
- **3D:** com lista, uma malha por (peça, guarda-corpo): as caixas da peça unidas numa geometria só (o gradil tem
  centenas de balaústres), cor/opacidade da aparência, a mesma chave de material por classe de transparência
  (`key` translúcida/opaca) da esquadria. Sem lista, o painel de hoje.
- **Orçamento:** `gerarLancamentosDasPecasDeGuardaCorpo`, no molde de `gerarLancamentosDasPartesDeEsquadria`: uma
  linha por (código de material, arranjo), somando todos os guarda-corpos com lista; a unidade do item decide m, m² ou
  un (`DIMENSOES`: CONTINUA m/un, PAINEL m²/un, REPETIDA un); grupo próprio "Guarda-corpos — peças" na prévia. Soma à
  linha do item do guarda-corpo, não substitui. Peça sem material não entra.
- **Cadastro de modelos:** `PropriedadesDeGuardaCorpo.pecas?`; o drawer da aba Guarda-corpos ganha a mesma seção
  "Peças"; `comandoDoModelo` copia a lista **quando o modelo tem uma** — modelo sem lista não apaga a lista da peça
  (chamada minha, evita perda de dado). `pecas` **fica fora da assinatura** do modelo (`usosPorAssinatura`), como o
  nome: editar as peças de um guarda-corpo não o tira da contagem de usos do modelo. A semente ganha as peças padrão
  nos dois modelos que já semeia; organizações que já têm esses modelos **não** são alteradas (a semente só insere
  nome que falta) — editam o modelo pelo drawer, se quiserem.
- **Novos guarda-corpos nascem sem lista** (chamada minha): o botão "Detalhar peças" ou o modelo do cadastro a põem.
  Nascer com lista mudaria a casa automática, os goldens e o orçamento de todo desenho novo de uma vez.

### Entrega 2 — fachada, corte e exportação (plano próprio depois da 1)

- **Fachada:** o guarda-corpo passa a aparecer — com lista, cada sólido projetado no plano da fachada (retângulo em
  u × z), pintado como na esquadria (`pinturasDasPartes`); sem lista, um retângulo só na altura dele, sem preenchimento.
  Na frente das paredes quando está à frente delas.
- **Corte:** sólido atravessado pelo plano vira a seção (largura × altura) cheia na cor do material; os além do plano,
  vistos, em contorno.
- **PDF e DXF:** planta, fachada e corte com o guarda-corpo (hoje nenhum dos três o desenha). DXF em camada própria,
  só contorno, como o perfil da esquadria.
- O desenho detalhado (oclusão na fachada, camada do DXF, ordem no PDF) fica para o plano da entrega 2.

## Testes (TDD, cada um falha antes)

- `__tests__/blueprintGuardaCorpoPecas.test.ts`:
  - Repetida num trecho de 3000 a cada 1200: pontas + 2 internas = 4, em 0/1000/2000/3000;
  - polilinha em L: o canto tem **uma** peça, não duas;
  - `ref: 'TOPO'` acompanha a troca de altura; `ref: 'PISO'` não;
  - peça que fica sem tamanho não gera sólido;
  - ponta presa na fachada: o sólido para na face da parede (o mesmo recuo da planta);
  - medidas: Contínua em m, Painel em m² bruta, Repetida em un;
  - `pecasPadrao` de cada vedação resolve com `de < ate` na altura padrão (1100 / 920).
- Kernel: validação (13 peças, id repetido, `REPETIDA` sem espaçamento, `de ≥ ate`), `pecas: null` remove, hash igual
  sem lista e diferente com lista, `MoveGuardaCorpo` preserva.
- Orçamento: gradil com material no montante → linha em un com a contagem certa; Painel vidro → m²; soma à linha do
  item.
- Componentes: painel "Peças" (detalhar, incluir pelo drawer, excluir, aviso sem tamanho); 3D (cor do material na
  peça); planta (`pintar…` testado na função pura + contexto falso, como `blueprintPinturaNaTela`).
- ⚠️ Repositório público: só dados sintéticos.

## Restrições

- Nunca `supabase db push`; esta entrega não tem migration (as peças vivem no jsonb do modelo e em
  `blueprint_element_types.propriedades`).
- UI: guia §StandardTable e §26 drawer, `check-ui-standard.sh`, rótulos sem caixa alta, botão desligado diz o motivo,
  campo h-9 com fundo branco.
- PR com CI todo verde, merge com a guarda, `conferir-producao.sh`; conferência no app com planta descartável
  arquivada no fim e materiais só no navegador.

## O que fica para quem constrói

- Nomes internos de helpers e a organização dos testes.
- O traço exato da pegada na planta (espessura do contorno, escala da hachura em telas pequenas).
- Como unir as caixas no 3D (`mergeGeometries` ou instâncias), desde que seja uma malha por (peça, guarda-corpo).
