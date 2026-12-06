# Tela Ambientes com a planta grande + pequenos pendentes — plano

> **Para quem executa:** superpowers:executing-plans (nativo), um teste falhando antes de cada código.

**Objetivo:** classificar o uso de ~110 ambientes **sem sair da tela**: a planta de verdade ocupa a maior parte da tela Ambientes, a lista fica ao lado, e uma fileira de botões de uso classifica o cômodo marcado e pula para o próximo.

**Arquitetura:** a `TelaAmbientes` troca a `MiniPlanta` (420 px, só paredes e nomes) por um `BlueprintCanvas` com a ferramenta `ambiente` — que já acende o cômodo sob o mouse, chama `onClicarAmbiente` no clique, aceita `coresDosAmbientes` (cor por cômodo) e `navegacao` (centralizar). Nenhuma edição de geometria nesse canvas: os callbacks de desenho são vazios.

**Tecnologia:** React + TypeScript, Vitest/Testing Library, kernel `utils/blueprintKernel`.

## Pedido original

1. *06/12/2026* — "corrigir Pequenos pendentes"
2. *06/12/2026* — "Sobre a tela de ambientes ficou ruim para classificar o uso de cada ambiente tem que ficar abrindo a tela de ambiente fechar para voltar a planta para identificar o uso e abrir novamente"
3. *06/12/2026* — escolha entre três formatos: **"Planta grande na tela"** (os outros eram "Classificar no desenho" e "Só ampliar a miniatura").

## O que foi combinado (a escolha do usuário)

A tela Ambientes passa a ter a planta de verdade (móveis, louças, zoom e arrasto) ocupando a maior parte, e a lista ao lado. Clicar num cômodo marca a linha; passar o mouse na linha acende o cômodo. Uma fileira de botões de uso classifica o marcado e pula para o próximo "a classificar". O uso continua editável num lugar só: a tela (§18.1).

## Decisões minhas (propostas, corrigíveis)

- **Cores na planta da tela:** marcado = azul `#93c5fd`; linha sob o mouse = âmbar `#fcd34d`; classificado = cor do uso (paleta abaixo); "a classificar" = branco. O progresso fica visível no desenho.
- **Paleta por uso** (`COR_DO_USO`, fonte única em `utils/blueprintAmbientesEmLote.ts`): Sala `#fed7aa` · Varanda `#fecdd3` · Escritório `#fbcfe8` · Dormitório `#ddd6fe` · Suíte `#e9d5ff` · Banheiro `#a5f3fc` · Lavabo `#99f6e4` · Cozinha `#bbf7d0` · Área de serviço `#d9f99d` · Circulação `#e2e8f0` · Garagem `#d6d3d1` · Depósito `#e7e5e4` · Outro `#cbd5e1`. Os botões de uso mostram a mesma cor (servem de legenda).
- **Coluna da lista com 620 px:** Nome 190 · Uso 170 · Unidade 140 · Área 90. O Perímetro sai da tabela e vai para a descrição da gaveta de detalhes (cabe sem rolagem lateral).
- **Próximo "a classificar":** o primeiro sem uso **depois** do último marcado, na ordem em que a tabela mostra (agrupamento e busca valem); chegando ao fim, volta ao começo. Se não sobrar nenhum: desmarca e avisa "Todos os ambientes deste pavimento estão classificados".
- **Marcar pela lista** (caixa, foco do duplo clique, pular para o próximo) centraliza o cômodo na planta; clicar no cômodo na planta não mexe na vista.
- **Nome vazio ao renomear = cancelar** (nada muda). Hoje o kernel apaga a etiqueta, e com ela o uso, a unidade e os acabamentos.

## Global Constraints

- REGRA §18.1: uso se edita só na tela Ambientes (linha, lote e a fileira de botões são a mesma tela) — a tarefa Tomadas usa o MESMO componente `SeletorDeUso`.
- §6.14 nada abaixo de tabela: a fileira de botões fica ACIMA da tabela/planta.
- Botão desligado tem `title` com o motivo.
- Toda edição pelo `onRunBatch` (lança na recusa — #961); o erro aparece acima da tabela.
- `bash scripts/check-ui-standard.sh` = 0 nos `.tsx` tocados; `npm run typecheck` = 0.

## Review Focus

1. Clicar num botão de uso sem nada marcado não pode gravar nada (desligado, com motivo).
2. Uso recusado (trava de outro usuário) não pode pular para o próximo nem desmarcar.
3. Trocar de pavimento com a planta grande: a planta mostra o pavimento novo, sem sobra do anterior.
4. 110 ambientes: as cores (`Map` por `spaceId`) não podem ser recriadas a cada movimento do mouse fora das linhas.
5. Duplo clique no desenho principal continua abrindo a tela com o cômodo marcado — e agora centralizado na planta da tela.

---

### Task 1: Pequenos pendentes

**Arquivos:** `components/blueprint/SeletorDeUso.tsx` (novo), `components/blueprint/TelaAmbientes.tsx`, `components/blueprint/BlueprintEditor.tsx`; testes em `__tests__/components/TelaAmbientes.test.tsx` e `BlueprintEditor.test.tsx`.

- **Ribbon:** o botão "Ambientes" passa a depender de `relatorioVisivel('ambientes')` (a entrada própria de `RELATORIOS_DO_DOCK`), não de `'quantitativos'`.
- **`SeletorDeUso`** `({ rotulo, uso, tipoDeAmbiente, onEscolher, className }: { rotulo: string; uso: UsoDoAmbiente | null; tipoDeAmbiente: TipoDeAmbiente | null; onEscolher: (uso: UsoDoAmbiente | null) => void; className?: string })` — `aria-label="Uso do ambiente {rotulo}"`, opção "(antigo — escolha o uso)" desligada. Usado pela célula da tela e pela tarefa Tomadas do editor; os dois `seletorDoUso/seletorDeUso` somem; comentário "cartão do ambiente" corrigido.
- **Nome vazio:** `CampoDoNome` com `''` (após trim) não chama `onRun`.
- Testes: renomear para vazio não chama `onRun`; o seletor da tarefa Tomadas continua gravando (teste do editor existente "uso/disciplinas Banho" segue verde).

### Task 2: Planta grande na tela

**Arquivos:** `components/blueprint/TelaAmbientes.tsx`, `utils/blueprintAmbientesEmLote.ts` (`COR_DO_USO`, `coresDaTela`), testes.

- `coresDaTela(linhas, marcados, sobOMouse): Map<string, string>` — regra de cores acima; teste unitário.
- Layout: `flex` com a planta `flex-1 min-w-0` (altura `calc(100vh - cabeçalho)`, mín. 480 px) e a lista `w-[620px] shrink-0`. `BlueprintCanvas` com `tool="ambiente"`, `onClicarAmbiente={alternar}`, `coresDosAmbientes`, `navegacao` (CENTRALIZAR no ponto interior do cômodo com `seq` próprio), callbacks de desenho vazios.
- Linha: `onMouseEnter/Leave` define `sobOMouse`.
- Testes: clicar no cômodo no canvas (coordenadas como em `BlueprintCanvasDuploCliqueAmbiente.test.tsx`) marca a linha; a gaveta mostra o perímetro.

### Task 3: Fileira de botões de uso

**Arquivos:** `components/blueprint/TelaAmbientes.tsx`, `utils/blueprintAmbientesEmLote.ts` (`proximoAClassificar`), testes.

- `proximoAClassificar(ordem: readonly LinhaDoAmbiente[], depoisDe: string | null): string | null` — teste unitário (meio, fim→começo, nenhum).
- Acima da planta e da lista: "Uso:" + um botão por uso (cor de `COR_DO_USO`) + "A classificar"; contador "X de N classificados". Desligados sem marcação, `title="Marque um ou mais ambientes na planta ou na lista"`.
- Clique: `onRunBatch(comandosDeUso(...marcados, uso))`; só se aplicou, marca `proximoAClassificar` e centraliza.
- Testes: classifica e pula para o próximo; recusa mantém a marcação e mostra o erro; sem marcação = desligado com o motivo; último classificado → aviso.

### Task 4: Publicar e o usuário confere

Suíte da Planta, typecheck, check-ui, revisão final (opus), PR com o guard, `conferir-producao.sh`. O usuário confere na planta real do tipo de 8 unidades.

## Andamento

- [x] Task 1 · [x] Task 2 · [x] Task 3 · [x] Task 4 (revisão final: 1 crítico + 5 importantes corrigidos com teste; a prova no app é do usuário)
