# Área útil no ambiente em toda saída · parede do corredor entra inteira na unidade — plano

> **Para quem executa:** usar superpowers:executing-plans (inline). Passos com `- [ ]`.

**Objetivo:** o ambiente mostra só a área útil (face interna) em toda saída, e a área privativa da unidade
conta a parede do corredor/hall inteira (face externa), como a fachada.

**Arquitetura:** duas mudanças em utilitários, sem tocar o kernel (o `Space.areaMm2` de eixo continua no
payload canônico e no hash). (1) `medirUnidade` passa a somar a metade de fora também no lado `COMUM`.
(2) A prancha (`desenharPlanta`) e o DXF (`gerarDxf`) escrevem `areaRecuada(s.ring, paredes do nível)` no
lugar de `s.areaMm2` — a mesma conta que a tela já usa (`ambientes.areaM2` em `BlueprintEditor.tsx`).

**Stack:** TypeScript, Vitest.

## Pedido original

> "Crie opção para o usuário escolher entre área por eixo e área útil"

Na conversa:

> "á area total do de uma unidade (apartamento) quando uma parede dividide dois apartamentos se pelo eixo, ja
> quando não divide com outro apartamento se dá pela face externa da parede
> Ja para ambientes permanece apenas face interna da parede"

E, sobre a parede para o corredor/hall (texto colado pelo usuário):

> "Paredes externas (fachada e corredores/halls): medidas pela face externa, incluindo toda a espessura da parede.
> Paredes divisórias entre dois apartamentos: medidas até o eixo (metade da espessura para cada unidade)."

Desenho aprovado ("sim", 05/12/2026): não é uma opção de escolha — é regra fixa por tipo de área.

## O que fica igual

- `Space.areaMm2` (eixo) no kernel, no canônico e no hash; aba Quantitativos com as duas; módulo Áreas NBR
  12721 (só recebe a privativa nova); tela e lista de ambientes (já mostram a útil).

## Foco de revisão

1. Planta com DOIS pavimentos: a área útil do ambiente na prancha/DXF usa só as paredes do nível dele.
2. Ambiente ainda fora de unidade conta como área comum — a parede para ele entra inteira (efeito aceito no
   desenho aprovado; a tela Unidades já avisa "ambiente(s) fora de unidade").
3. A área comum do pavimento (construída − privativas) encolhe na mesma medida; nunca negativa (já protegida).
4. Unidades derivadas do prédio (`blueprintUnidadesDoPredio`) e espelho decorado herdam via `medirUnidade`.

---

### Tarefa 1: parede para área comum entra inteira na privativa

**Arquivos:** `utils/blueprintUnidades.ts` (`medirUnidade`, cabeçalho, doc de `areaDasParedesExternasMm2`),
`utils/blueprintKernel/model.ts` (comentário da `Unidade`, só texto), `components/blueprint/TelaUnidades.tsx`
(texto explicativo), teste `__tests__/blueprintUnidades.test.ts`.

- [ ] **Passo 1 — teste vermelho.** No teste "privativa = eixo + metade externa…": o lado COMUM de 101 é a
  parede do hall (6 m × 150 mm) → `areaDasParedesExternasMm2` 1.200.000 + 450.000 = **1.650.000**; privativa
  **37.650.000**; pavimento **75.300.000**; comum = 12.200 × 8.200 − 75.300.000. No teste das duas salas na
  mesma unidade: + 2 × 6 m × 75 mm = **+900.000** → 75.300.000.
- [ ] **Passo 2 — rodar:** `npx vitest run __tests__/blueprintUnidades.test.ts` → falha nos números novos.
- [ ] **Passo 3 — implementar:** no ramo `lado = 'COMUM'`, somar `comprimentoMm × espessura / 2` como no
  `EXTERNA`. Manter o rótulo `COMUM` (a planta e a lista de lados continuam dizendo o que é). Atualizar os textos:
  "pelo eixo só a parede dividida com outra unidade; fachada e área comum pela face externa".
- [ ] **Passo 4 — rodar** o teste e os que usam `medirUnidade`:
  `npx vitest run __tests__/blueprintUnidades.test.ts __tests__/blueprintUnidadesDoPredio* __tests__/blueprintRegras* __tests__/espelhoDecorado*`
  → verdes (números presos que mudarem por causa da regra: atualizar dizendo o porquê).
- [ ] **Passo 5 — commit.**

> **Decisão na execução:** o módulo Áreas NBR 12721 NÃO só "recebia" a privativa — refazia a conta pelos lados
> `EXTERNA` (`utils/blueprintNbr12721.ts`), e o teste dele exige privativa = a da tela Unidades e Quadro I do
> pavimento = área construída. A regra foi levada para lá pela mesma função (`ladoEntraInteiro`), e a metade
> que a unidade leva sai do ambiente comum do outro lado (`ParedeDaUnidade.ambienteComumId`), senão contaria
> duas vezes. Efeito medido no teste: hall de 24 m² → 23,1 m² (2 × 6 m × 0,075).

### Tarefa 2: prancha e DXF escrevem a área útil

**Arquivos:** `utils/blueprintExport.ts` (`desenharPlanta`, bloco "Nome e área do ambiente"),
`utils/blueprintDxf.ts` (`gerarDxf`, laço `model.spaces`), teste novo
`__tests__/blueprintAreaUtilNasSaidas.test.ts`.

- [ ] **Passo 1 — teste vermelho.** Sala fechada 4.000 × 3.000 pelo eixo, paredes de 150 mm, nomeada "Sala";
  um segundo pavimento com paredes de 300 mm por cima, nos mesmos eixos. Esperado: prancha
  (`DesenhistaDeProva`, como em `blueprintAnotacoes.test.ts`) tem o texto `'10,97 m²'` (3,85 × 2,85) e não
  `'12,00 m²'`; `gerarDxf` contém `10,97 m2` e não `12,00 m2`.
- [ ] **Passo 2 — rodar** → falha (hoje sai 12,00).
- [ ] **Passo 3 — implementar:** nos dois laços, `areaRecuada(s.ring, model.walls.filter((w) => w.levelId === s.levelId)).areaMm2`
  (import de `./blueprintKernel`); formato de texto igual ao de hoje.
- [ ] **Passo 4 — rodar** o teste novo e as suítes de saída: `npx vitest run __tests__/blueprintAreaUtilNasSaidas.test.ts __tests__/blueprintAnotacoes.test.ts __tests__/blueprintCasaSaidas.test.ts __tests__/blueprintCortePrancha.test.ts __tests__/blueprintCorteSaidas.test.ts`
  → verdes.
- [ ] **Passo 5 — commit.**

> **Na execução:** `__tests__/blueprintExport.test.ts` prendia a área de EIXO na prancha ('12,00 m²') — passou a
> esperar a útil ('10,97 m²'). O pacote da planta-api não usa prancha, DXF nem unidades: não precisa republicar.

### Revisão independente (05/12/2026)

- **Corrigido:** prancha e DXF com `areaRecuada(s.ring)` esqueciam os FUROS — hall 10 × 10 com núcleo 2 × 2 saía
  97,02 m², mais que os 96,00 de eixo. Agora `areaUtilDoAmbiente` (quantities.ts): face interna − furos EXPANDIDOS
  (sentido −1), só paredes do nível → 92,40. Tela, prancha e DXF usam a mesma função (a tela tinha o defeito antes).
- **Fica para outro PR (muda saída do kernel → versão + goldens):** piso do quantitativo e carga térmica descontam o
  furo ENCOLHIDO (+1,2 m² no hall do exemplo).
- **Fica para depois:** textos ainda em eixo — comparativo de versões (`blueprintDiff.ts`), "área útil" do grafo
  espacial e da conferência do programa, campo de renomear ambiente, listas de sprinklers e vagas, casa automática;
  `area_util` da unidade em `blueprintRegras.ts` sem filtrar o nível.

### Fechamento

- [ ] `tsc` do projeto, PR, CI todo verde, merge com a guarda, produção conferida.
