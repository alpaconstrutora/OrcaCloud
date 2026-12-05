# Landing da oportunidade — Plano de implementação (Entrega 3: fachadas e unidades)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sobre o render de uma fachada, as unidades da torre aparecem acesas na situação de hoje (disponível,
reservada, vendida). Tocar numa unidade abre o cartão com tipologia, área privativa, andar, situação e preço de tabela.
O gestor marca a fachada em Editar Oportunidade: clica os 4 cantos e informa a torre, os andares e as unidades por
andar. O app divide a fachada em perspectiva e liga cada célula a uma unidade; o gestor troca as que vierem fora do
lugar.

**Architecture:**
- **Onde mora:** cada fachada fica dentro da vista, em `landing.vistas[].fachadas[]` (o mesmo jsonb da E2, sem tabela nova).
- **O que a fachada guarda:**
  - a torre;
  - os 4 cantos, em fração da imagem inteira;
  - a faixa de andares;
  - as colunas;
  - a grade explícita de `unit_id` por célula. O que o editor mostra é o que se grava.
- **Divisão em perspectiva:** a homografia é pura (quadrado → quadrilátero) e serve ao editor e à landing.
- **O que o servidor devolve:** `fn_landing_resposta` passa a devolver `oportunidade.unidades_da_fachada`, só com as
  unidades que alguma célula usa e que são do empreendimento da oportunidade. Para cada uma vão:
  - nome, tipologia, área privativa e andar;
  - a situação de hoje, resolvida no SQL como em `fn_espelho_de_vendas_das_obras`;
  - o preço, só quando a unidade está disponível e tem "Exibir preço" ligado.
- **Desenho:** a camada da fachada é um SVG `viewBox="0 0 1 1"` sobre a imagem, dentro do quadro que aproxima. Assim
  ela acompanha a imagem em qualquer largura, como os pontos da E2.

**Tech Stack:** React + TypeScript (Vite), Supabase/Postgres (plpgsql), Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-04-oportunidade-landing-design.md`, nos trechos D9, D10 e D13, nas seções "Vistas, fachadas e pontos" e "Cartão da unidade (D10)". Plano da E2: `docs/planos/2026-12-04-oportunidade-landing-e2-plano.md`.

**Decisões do usuário (05/12):**
- "Inicie o e3".
- As 4 vistas de teste do Pexels ficam no Garden por enquanto.
- A foto de teste da fachada é a do Pexels 18414294 (*modern high-rise apartment building*), apontada pelo endereço, sem download.

## Global Constraints

- **Migration nova:** `supabase/migrations/aplicar_20271205100000_landing_fachadas.sql`.
  - Aplicar com `npx supabase db query --linked -f <arquivo>`, **só com autorização do usuário**, ANTES do merge.
  - Nunca `supabase db push`.
- **Miolo fechado:** `fn_landing_resposta` continua sem EXECUTE para ninguém. Recriar mantendo a lista de chaves, o
  `areas_de_lazer` e o `REVOKE`. A anon só chega por `fn_landing_get` / `fn_investor_portal_get_landing`.
- **O que a unidade expõe:** só `id`, `nome`, `tipologia`, `area_privativa`, `andar`, `situacao`, `preco`. Nunca
  comprador, negociação, corretor ou valor de venda (D10).
- **Situação de hoje (D13):**

  | Situação no Comercial | Na fachada |
  |---|---|
  | vendida ou permutada | `vendida`, sem preço |
  | reservada, ou com negociação aberta | `reservada` |
  | disponível | `disponivel` |
  | `is_vendavel = false` ou outro status | `indisponivel` |

  Os números da página (VGV, TIR…) seguem da versão publicada.
- **Preço (D10):** `COALESCE(u.price, cp.current_price, cp.price)`, só se `situacao = 'disponivel'` e
  `cp.show_price_to_broker`. Nos demais casos, `null`.
- **Um lugar só (§18.1):** fachadas se editam só em Editar Oportunidade › Vistas da apresentação. Unidade, status e
  preço se editam só no Empreendimento/Comercial; o editor só liga célula a unidade.
- **Cantos, sempre nesta ordem:** superior esquerdo, superior direito, inferior direito, inferior esquerdo. Cada um é
  `{x, y}` em fração (0–1) da imagem inteira.
- **Grade `celulas`:**
  - a linha 0 é o andar `andar_ate` (o de cima) e a última linha é `andar_de`;
  - cada linha tem `colunas` posições (`string` = unit_id; `null` = vazia).
- **Movimento:** só sem `prefers-reduced-motion` (`useMovimentoReduzido`), como na E2.
- **Interface:** campos `h-9`, `bg-white border-gray-300`. Todo botão desligado diz o motivo no `title` e no texto.

## Review Focus

1. **Fachada gravada antes de a unidade ser apagada ou mudar de torre.** A célula com um id que o servidor não
   devolve não acende nem abre cartão, e a página não quebra.
2. **Cantos clicados fora de ordem** (o quadrilátero se cruza) **ou quase colineares.** A homografia não pode devolver
   NaN/Infinity para o SVG. Nesse caso a fachada não é desenhada na landing, e o editor avisa.
3. **Mudar torre, andares ou colunas depois de trocar células.** A grade é refeita pela ordem, sem sobrar linha ou
   coluna de tamanho errado, e o editor diz que as trocas foram refeitas.
4. **Vista com pontos de lazer E fachada.** Um só cartão aberto por vez; Esc fecha qualquer um; os ids de área e de
   unidade não colidem no estado de "aberto".
5. **Jsonb antigo ou mexido à mão** (fachada sem `celulas`, linha com tamanho errado, `colunas` absurdo). A leitura
   tolerante normaliza a grade e limita o tamanho: no máximo 200 andares e 20 colunas.

Cada item tem teste na tarefa dona (marcado com **(RF n)**).

---

### Task 1: Banco — unidades da fachada na resposta da landing

**Files:**
- Create: `supabase/migrations/aplicar_20271205100000_landing_fachadas.sql`
- Modify: `services/landingDaOportunidadeService.ts`: o tipo `OportunidadeDaLanding` ganha `unidades_da_fachada?: UnidadeDaFachada[]`, importado da Task 2. Nesta task o tipo é declarado ali mesmo e a Task 2 o move.

**Interfaces:**
- Produces: `oportunidade.unidades_da_fachada: {id, nome, tipologia, area_privativa, andar, situacao, preco}[]`.

- [ ] **Step 1: Escrever a migration.** Cabeçalho no formato das de 04/12, com "⚠️ ORDEM: aplicar ANTES do merge do código".
  - **Corpo:** `CREATE OR REPLACE FUNCTION public.fn_landing_resposta(...)` idêntico ao de `aplicar_20271204220000`,
    mais `v_unidades jsonb`.
  - **Os ids:** os de `landing.vistas[].fachadas[].celulas[][]`, com os mesmos guardas `jsonb_typeof` em cada nível
    (vistas array, fachadas array, celulas array, linha array, elemento string).
  - **As unidades:** `empreendimento_units u JOIN empreendimento_towers t ON t.id = u.tower_id AND t.empreendimento_id = v_emp`,
    `LEFT JOIN commercial_properties cp ON cp.id = u.commercial_property_id`, filtrando `u.id::text IN (ids)`.
  - **A situação:**
    - `cadastro = upper(COALESCE(cp.status, u.status))`;
    - `tem_venda` = existe `commercial_deals d` com `type = 'SALE'`, `status IN ('CONTRATO','ASSINATURA','COMPLETED')`
      e (`d.property_id = u.commercial_property_id` ou `commercial_deal_units` da negociação com esse imóvel);
    - `tem_negocio` = o mesmo com `status IS DISTINCT FROM 'CANCELLED'`;
    - o `CASE`:
      - `is_vendavel IS FALSE` → `indisponivel`;
      - `tem_venda` ou cadastro em `SOLD`/`VENDIDO`/`EXCHANGED`/`PERMUTADO` → `vendida`;
      - `tem_negocio` ou cadastro em `RESERVED`/`RESERVADO` → `reservada`;
      - cadastro em `AVAILABLE`/`DISPONIVEL`/`DISPONÍVEL` → `disponivel`;
      - senão → `indisponivel`.
  - **O preço:** conforme a Global Constraint.
  - **O jsonb:** `jsonb_agg(... ORDER BY u.floor DESC NULLS LAST, u.sort_order, u.name)`, com `COALESCE` para `'[]'`.
    Entra em `oportunidade` como `'unidades_da_fachada', v_unidades`.
  - **Permissões:** `REVOKE ALL ... FROM PUBLIC, anon, authenticated`.
- [ ] **Step 2: Conferência `DO $V$` ao fim.** Ela levanta exceção quando:
  - o miolo é executável por anon ou authenticated;
  - em alguma publicada ativa, `unidades_da_fachada` não é array;
  - algum item tem chave fora da lista;
  - algum item tem `situacao` fora de `disponivel`/`reservada`/`vendida`/`indisponivel`;
  - algum item tem `preco` não nulo com `situacao <> 'disponivel'`.
- [ ] **Step 3: Conferir a sintaxe sem aplicar.** Rodar a função dentro de uma transação revertida:
  `npx supabase db query --linked -f` com um arquivo temporário `BEGIN; <migration>; SELECT 1; ROLLBACK;`, no scratchpad.
  - Expected: sem erro.
  - ⚠️ Isso é leitura, porque a transação é revertida. Mesmo assim, só rodar depois de dizer ao usuário que é um ensaio com ROLLBACK.
  - Se o usuário preferir, pular e conferir na aplicação.
- [ ] **Step 4: Commit** `Landing E3: unidades da fachada na resposta da landing (migration, não aplicada)`.

### Task 2: Regras puras da fachada

**Files:**
- Create: `utils/landingFachada.ts`, `__tests__/landingFachada.test.ts`
- Modify: `utils/landingDaOportunidade.ts`:
  - `VistaDaLanding` ganha `fachadas: FachadaDaVista[]`;
  - `vistasDaLanding` lê as fachadas com `fachadaDaLanding`;
  - `motivoDasVistas` inclui `motivoDaFachada`.
- Modify: `services/landingDaOportunidadeService.ts`, que passa a importar `UnidadeDaFachada` daqui.
- Test: `__tests__/landingDaOportunidade.test.ts` (bloco E3).

**Interfaces (Produces, em `utils/landingFachada.ts`):**
```ts
export interface PontoXY { x: number; y: number }
export interface FachadaDaVista {
    id: string; tower_id: string;
    cantos: PontoXY[];            // 0–4, na ordem sup-esq, sup-dir, inf-dir, inf-esq
    andar_de: number; andar_ate: number; colunas: number;
    celulas: (string | null)[][]; // linha 0 = andar_ate
}
export type SituacaoDaUnidade = 'disponivel' | 'reservada' | 'vendida' | 'indisponivel';
export interface UnidadeDaFachada { id: string; nome: string; tipologia: string | null; area_privativa: number | null; andar: number | null; situacao: SituacaoDaUnidade; preco: number | null }
export interface UnidadeDoEditor { id: string; name: string; floor: number | null; sort_order: number | null }
export interface CelulaDaFachada { linha: number; coluna: number; andar: number; unit_id: string | null; pontos: PontoXY[] }
export function homografia(cantos: readonly PontoXY[]): ((u: number, v: number) => PontoXY) | null;
export function celulasDaFachada(f: FachadaDaVista): CelulaDaFachada[];   // [] sem 4 cantos ou com homografia null
export function celulasPelaOrdem(unidades: readonly UnidadeDoEditor[], andar_de: number, andar_ate: number, colunas: number): (string | null)[][];
export function trocarCelulas(celulas: (string | null)[][], a: { linha: number; coluna: number }, b: { linha: number; coluna: number }): (string | null)[][];
export function fachadaDaLanding(bruto: unknown): FachadaDaVista | null;
export function motivoDaFachada(f: FachadaDaVista, n: number, nomeDaVista: string): string | null;
export function rotuloDoAndar(andar: number): string;
export const ROTULO_DA_SITUACAO: Record<SituacaoDaUnidade, string>; // Disponível, Reservada, Vendida, Indisponível
```

**Algoritmo da homografia** (quadrado unitário → quadrilátero, forma fechada de Heckbert). Com `p0..p3` = os cantos:
```
dx1=x1-x2, dx2=x3-x2, dx3=x0-x1+x2-x3   (idem dy)
se |dx3|,|dy3| ≈ 0: g=h=0; a=x1-x0, b=x2-x1, c=x0, d=y1-y0, e=y2-y1, f=y0
senão: den=dx1*dy2-dx2*dy1 (|den|≈0 → null)
       g=(dx3*dy2-dx2*dy3)/den, h=(dx1*dy3-dx3*dy1)/den
       a=x1-x0+g*x1, b=x3-x0+h*x3, c=x0, d=y1-y0+g*y1, e=y3-y0+h*y3, f=y0
map(u,v) = ((a*u+b*v+c)/w, (d*u+e*v+f)/w),  w=g*u+h*v+1
```
A função devolve `null` em três casos: menos de 4 cantos, `den ≈ 0`, ou `w ≤ 0` em algum dos 4 cantos do quadrado
(quadrilátero cruzado ou degenerado).

- [ ] **Step 1: Testes que falham** em `__tests__/landingFachada.test.ts`:
  - `homografia` com os cantos do quadrado unitário: `map(0.3, 0.7)` ≈ `{x:0.3, y:0.7}`.
  - **Trapézio** `[(0.2,0.1),(0.8,0.1),(0.9,0.9),(0.1,0.9)]`:
    - `map(0,0)` = `(0.2,0.1)` e `map(1,1)` = `(0.9,0.9)`;
    - `map(0.5,0.5)` ≈ `(0.5, 0.442857)`, o cruzamento das diagonais. Isso prova perspectiva, não interpolação bilinear.
  - **(RF 2)** Cantos cruzados `[(0,0),(1,1),(1,0),(0,1)]` → `null`; três cantos colineares → `null`; 3 cantos → `null`.
  - `celulasDaFachada` com cantos do quadrado unitário, andares 2–3 e 2 colunas, `celulas=[['a',null],['b','c']]`:
    - 4 células;
    - a primeira é `{linha:0, coluna:0, andar:3, unit_id:'a'}`, com pontos `[(0,0),(0.5,0),(0.5,0.5),(0,0.5)]`;
    - a última é `{linha:1, coluna:1, andar:2, unit_id:'c'}`.
  - `celulasPelaOrdem`, com unidades como na Torre A do Garden (id = nome):
    - andar 0: 002 e 004 (s0);
    - andar 1: 104, 103, 101, 102 (s0);
    - andar 3: 303 s12, 304 s13, 301 s14, 302 s15.
    - De 0 a 3 com 4 colunas, devolve `[['303','304','301','302'],[null,null,null,null],['101','102','103','104'],['002','004',null,null]]`:
      ordem por `sort_order`, depois por nome com `localeCompare(..., 'pt-BR', {numeric:true})`, e andar sem unidade vira linha vazia.
  - `celulasPelaOrdem` com 2 colunas num andar de 4 unidades fica só com as 2 primeiras.
  - `trocarCelulas` troca `(0,0)` com `(3,2)`, e a vazia recebe a unidade. Não muda a grade original.
  - **(RF 5)** `fachadaDaLanding`:
    - `colunas: 999` → 20; `andar_de > andar_ate` → os dois se invertem;
    - sem `celulas` → grade de `null` do tamanho certo; linha curta é completada com `null` e linha longa é cortada;
    - elemento não-string → `null`; sem `tower_id` → `null`;
    - mais de 4 cantos → os 4 primeiros válidos;
    - 500 andares → no máximo 200 linhas, a partir de `andar_ate`.
  - `motivoDaFachada`:
    - sem torre → `Escolha a torre da fachada 1 da vista "Fachada".`;
    - 3 cantos → `Clique os 4 cantos da fachada 1 da vista "Fachada".`;
    - **(RF 2)** cantos cruzados → `Os cantos da fachada 1 da vista "Fachada" se cruzam: clique na ordem superior esquerdo, superior direito, inferior direito, inferior esquerdo.`;
    - completa → `null`.
  - `rotuloDoAndar`: 0 → `Térreo`; 3 → `3º andar`; -1 → `1º subsolo`.
- [ ] **Step 2: Testes da integração** em `__tests__/landingDaOportunidade.test.ts`:
  - `vistasDaLanding` devolve `fachadas: []` em vista sem a chave e lê uma fachada válida (resolve o minor da E2 "chaves da vista se perdem ao salvar" para as fachadas);
  - `motivoDasVistas` devolve o motivo da fachada incompleta.
- [ ] **Step 3: Rodar e ver falhar.** `npx vitest run __tests__/landingFachada.test.ts __tests__/landingDaOportunidade.test.ts`
  - Expected: FAIL (módulo inexistente / `fachadas` undefined).
- [ ] **Step 4: Implementar.**
- [ ] **Step 5: Rodar e ver passar.** O mesmo comando.
  - Expected: PASS.
  - Depois, `npm run -s typecheck`: o `fachadas` obrigatório em `VistaDaLanding` quebra quem monta vista à mão.
    - Em `CampoDasVistas.adicionar`, incluir `fachadas: []`.
    - Nos testes existentes, completar com `fachadas: []`.
- [ ] **Step 6: Commit** `Landing E3: regras puras da fachada (homografia, grade pela ordem, leitura tolerante)`.

### Task 3: A fachada na landing — unidades acesas e cartão da unidade

**Files:**
- Create: `components/landing/FachadaNaVista.tsx` (camada SVG), `components/landing/CartaoDaUnidade.tsx`
- Modify:
  - `components/landing/LandingVistas.tsx`: prop `unidades: UnidadeDaFachada[]` e estado `aberto` com chave tipada;
  - `components/landing/LandingDaOportunidade.tsx`: passa `op.unidades_da_fachada ?? []`;
  - `components/landing/landing.css`: keyframe `landing-celula-acende`, desligado em reduced motion.
- Test: `__tests__/components/LandingVistas.test.tsx` (bloco E3), `__tests__/components/LandingDaOportunidade.test.tsx` (+1)

**Interfaces:**
- Consumes: `celulasDaFachada`, `rotuloDoAndar`, `ROTULO_DA_SITUACAO`, `UnidadeDaFachada` (Task 2).
- Produces: `FachadaNaVista: React.FC<{ fachadas: FachadaDaVista[]; unidades: UnidadeDaFachada[]; aberta: string | null; reduz: boolean; onAbrir: (id: string, el: Element) => void }>`.

**Desenho:**
- **A camada SVG:** fica `absolute inset-0` dentro de `data-testid="vista-ativa"`, com `viewBox="0 0 1 1"`,
  `preserveAspectRatio="none"` e traço `vector-effect="non-scaling-stroke"`.
- **Que células aparecem:** só as que têm unidade devolvida pelo servidor.
- **Cada célula:** um `<polygon role="button" tabIndex={0} data-situacao=… aria-label="Unidade 302, Disponível"
  aria-expanded>`. Enter ou Espaço abrem a célula.
- **Cores:**
  - disponível: ouro translúcido, que "acende";
  - reservada: contorno âmbar;
  - vendida: escurecida;
  - indisponível: sem preenchimento e não clicável.
- **"Acendem":** classe `landing-celula-acende` com `animationDelay` de baixo para cima (80 ms por andar).
- **Legenda:** acima da imagem, só quando a vista ativa tem célula com unidade. Mostra o rótulo discreto
  `Situação de hoje`, seguido de Disponível · Reservada · Vendida.
- **Estado `aberto`:** passa a ser `` `lazer:${id}` | `unidade:${id}` | null ``. Um cartão por vez; Esc fecha qualquer um
  e devolve o foco.
- **`CartaoDaUnidade`:** mesmo lugar e estilo do `CartaoDoLazer`, com `role="dialog" aria-label="Unidade 302"`.
  - Mostra a tipologia, `"<m²> privativos"`, `rotuloDoAndar` e o rótulo da situação.
  - Mostra o preço em BRL só se `preco != null && situacao === 'disponivel'`.

- [ ] **Step 1: Testes que falham** em `LandingVistas.test.tsx`. Use uma vista com uma fachada de cantos no quadrado
  unitário e 1 andar × 3 colunas `['u1','u2','u3']`, com u1 disponível (preço 500000), u2 vendida e u3 reservada:
  - Renderiza 3 `polygon[role=button]`, com `aria-label` `Unidade 101, Disponível`, `Unidade 102, Vendida` e `Unidade 103, Reservada`.
  - Mostra `Situação de hoje`.
  - Clicar em u1 abre o dialog `Unidade 101`, com tipologia, `"75 m² privativos"`, `"1º andar"` e `"R$ 500.000,00"`.
  - Clicar em u2 abre o cartão sem nenhum `R$` (vendida, sem preço).
  - Enter na célula com foco abre o cartão; Esc fecha e o foco volta à célula.
  - **(RF 1)** Célula com id que não veio em `unidades` não é desenhada, e a página não quebra.
  - **(RF 2)** Fachada de cantos cruzados não desenha nada nem mostra `Situação de hoje`.
  - **(RF 4)** Vista com ponto de lazer e fachada: abrir a unidade e depois o ponto deixa só o cartão do lazer; o ponto
    com `area_id` igual ao `unit_id` não abre a unidade.
  - Com movimento reduzido, nenhuma célula tem a classe `landing-celula-acende`.
- [ ] **Step 2:** `LandingDaOportunidade.test.tsx`: com `unidades_da_fachada` na resposta, a célula aparece.
- [ ] **Step 3: Rodar e ver falhar.** `npx vitest run __tests__/components/LandingVistas.test.tsx __tests__/components/LandingDaOportunidade.test.tsx`
  - Expected: FAIL.
- [ ] **Step 4: Implementar.**
- [ ] **Step 5: Rodar e ver passar.** O mesmo comando.
  - Expected: PASS.
  - Depois, `bash scripts/check-ui-standard.sh` nos arquivos tocados.
- [ ] **Step 6: Commit** `Landing E3: unidades acesas na fachada com o cartão da unidade`.

### Task 4: O editor da fachada em Editar Oportunidade

**Files:**
- Create: `components/investor/MarcarFachada.tsx`
- Modify: `components/investor/CampoDasVistas.tsx`:
  - carrega torres e unidades com `empreendimentoService.listTowers` + `listAllUnitsForEmpreendimento`, no mesmo
    efeito das áreas;
  - ganha o botão "Marcar fachada", com motivo quando desligado;
  - em `adicionar`, já com `fachadas: []`.
- Modify (mocks): `__tests__/components/CampoDasVistas.test.tsx`, `__tests__/components/OportunidadeCapaEnviada.test.tsx`
  passam a mockar `listTowers` e `listAllUnitsForEmpreendimento`.
- Test: `__tests__/components/MarcarFachada.test.tsx`

**Interfaces:**
- Consumes: Task 2 inteira.
- Produces: `MarcarFachada: React.FC<{ vista: VistaDaLanding; torres: { id: string; nome: string }[]; unidades: (UnidadeDoEditor & { tower_id: string })[]; onFachadas: (f: FachadaDaVista[]) => void }>`.

**Desenho:**
- **Botão** "Marcar fachada" ao lado de "Marcar lazer".
  - Motivos quando desligado, com o mesmo padrão: imagem, empreendimento, erro, carregando, e
    `Cadastre as torres em Empreendimento › Torres e Unidades.`
  - O motivo aparece no `title` e na tela.
- **Painel:**
  - abas `Fachada 1…n` e o botão "Adicionar fachada";
  - campos da fachada escolhida: `Torre` (select), `Do andar`, `Até o andar`, `Unidades por andar` (number, `h-9`);
  - botão "Tirar fachada".
- **Fachada nova:**
  - torre = a 1ª;
  - andares = o mínimo e o máximo `floor` das unidades dela;
  - colunas = o maior número de unidades num andar;
  - `celulas = celulasPelaOrdem(...)`; `cantos: []`.
- **Mudar torre, andares ou colunas:** refaz `celulas` pela ordem e mostra `As trocas desta fachada foram refeitas pela ordem.` **(RF 3)**
- **Cantos (padrão da E2):**
  - Com menos de 4, o clique na imagem põe o próximo canto, e o texto guia: `Clique o canto superior esquerdo da fachada (1 de 4).`
  - Cada canto é um botão numerado (`aria-label="Canto superior esquerdo"`). Clicar nele o escolhe, e o próximo clique na imagem o move.
  - "Refazer cantos" limpa os cantos.
- **Grade:** com 4 cantos válidos, um SVG sobre a imagem desenha `celulasDaFachada`. Cada célula é
  `role="button"`, com `aria-label="3º andar, posição 2: 304"` (ou `: vazia`) e o nome no centro.
  - Clicar numa célula a escolhe; clicar noutra troca as duas (`trocarCelulas`); clicar na mesma solta.
  - Esse é o "arrastar ajusta" do desenho, no mesmo gesto de escolher e clicar da E2.
- **Cantos que se cruzam:** mostra `motivoDaFachada` em âmbar e não desenha a grade.
- **Salvar:** `motivoDasVistas`, que já inclui as fachadas, desliga o Salvar do formulário. Não há código novo no `OpportunityForm`: `landingParaSalvar` já espalha `...v`.
  - Conferir com um teste que salvar mantém `fachadas`.

- [ ] **Step 1: Testes que falham** em `MarcarFachada.test.tsx`:
  - **Fixture:** Torre A com as unidades do caso da Task 2 e Torre B com 2 unidades no andar 1; o
    `getBoundingClientRect` da imagem é mockado em 100×100 na origem.
  - "Adicionar fachada" cria a fachada da Torre A: `Do andar` = 0, `Até o andar` = 3, `Unidades por andar` = 4, `cantos` = [].
  - 4 cliques em (10,10), (90,10), (90,90), (10,90):
    - `onFachadas` recebe os cantos `[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}]`;
    - aparecem 16 células, com `3º andar, posição 1: 303`;
    - o texto guia muda a cada canto.
  - Clicar `3º andar, posição 1: 303` e depois `Térreo, posição 3: vazia` troca: `celulas[0][0] = null` e `celulas[3][2] = '303'`.
  - **(RF 3)** Depois de uma troca, mudar `Unidades por andar` para 2:
    - a grade é refeita pela ordem: 4 linhas × 2, `[['303','304'],[null,null],['101','102'],['002','004']]`;
    - aparece `As trocas desta fachada foram refeitas pela ordem.`
  - Escolher `Torre B` refaz a grade com as unidades da Torre B.
  - Escolher o canto 2 e clicar em (50,50) move só o canto 2.
  - **(RF 2)** Cantos cruzados: aparece o motivo e nenhuma célula é desenhada.
  - "Tirar fachada" chama `onFachadas([])`.
- [ ] **Step 2: Testes no editor da vista** (`CampoDasVistas.test.tsx`):
  - "Marcar fachada" desligado sem empreendimento, com o motivo visível;
  - sem torres, mostra `Cadastre as torres em Empreendimento › Torres e Unidades.`
- [ ] **Step 3: Teste no formulário** (`OportunidadeCapaEnviada.test.tsx`): uma oportunidade com vista e fachada
  gravadas, salva sem mexer, chega a `onSave` com a mesma `fachadas`.
- [ ] **Step 4: Rodar e ver falhar.** `npx vitest run __tests__/components/MarcarFachada.test.tsx __tests__/components/CampoDasVistas.test.tsx __tests__/components/OportunidadeCapaEnviada.test.tsx`
  - Expected: FAIL.
- [ ] **Step 5: Implementar.**
- [ ] **Step 6: Rodar e ver passar.** O mesmo comando.
  - Expected: PASS.
  - Depois, `bash scripts/check-ui-standard.sh components/investor/MarcarFachada.tsx components/investor/CampoDasVistas.tsx`
    e `bash scripts/check-org-selector-guard.sh`.
- [ ] **Step 7: Commit** `Landing E3: editor da fachada (4 cantos, grade pela ordem, trocar células)`.

### Task 5: Verificação, localhost e publicação

- [ ] **Step 1: Suíte da landing e do portal.** `npx vitest run __tests__/landing* __tests__/components/Landing* __tests__/components/CampoDasVistas.test.tsx __tests__/components/MarcarFachada.test.tsx __tests__/components/OportunidadeCapaEnviada.test.tsx`,
  depois `npm run -s typecheck` e `npm run -s verificar:build`.
  - Expected: tudo verde.
- [ ] **Step 2: Pedir autorização ao usuário** para:
  - (a) aplicar `aplicar_20271205100000_landing_fachadas.sql`;
  - (b) gravar no Garden (opp `8eef782f…`) uma vista "Fachada" com a foto Pexels 18414294 pelo endereço, e a
    fachada da Torre B (andares -2 a 3, 4 por andar) marcada pelo editor no localhost.
- [ ] **Step 3: Teste no localhost.** Vite na porta 5199, a partir da frente, com o link do Garden:
  - as unidades acendem;
  - o cartão abre: reservada sem preço, vendida sem preço, disponível com preço;
  - "Situação de hoje" aparece;
  - redimensionar mantém as células sobre a fachada;
  - celular em 390 px.
  - O usuário aprova.
- [ ] **Step 4: Revisão final** (opus) e um passe de correções.
- [ ] **Step 5: Publicar.**
  - PR com o modelo do skill `pr`.
  - Com CI todo verde (`gh pr checks N | grep -qE $'\t(fail|pending)\t'` vazio): `gh pr ready N && gh pr merge N --squash --delete-branch --match-head-commit <sha>`.
  - Depois, `DOMINIO=https://orcacloud.pages.dev bash scripts/conferir-producao.sh "Situação de hoje"`, uma vez.
- [ ] **Step 6: Fechar.** Atualizar a memória `project_landing_da_oportunidade.md` e fechar a frente com
  `bash scripts/fechar-frente.sh landing-e3 --sem-publicar`, depois de provar diff zero contra o merge.

## Decisões do agente (para o usuário conferir)

- **Pede confirmação: "situação de hoje" ganha um 4º valor.** O D13 diz "o resto disponível". Aqui, unidade não
  vendável (`is_vendavel = false`) ou com status fora dos três (locada, indisponível) aparece como **Indisponível**:
  sem destaque e sem preço. Anunciar como disponível uma unidade que não está à venda enganaria quem lê. Se for
  errado, custa uma linha no CASE.
- **Ordem no andar:** `sort_order` e depois o nome, para as três opções de `ordem_das_unidades_na_planta`. "Pela
  posição" e "arrastado na planta" dependem da planta baixa, que a fachada não conhece. O D9 já prevê que "o ajuste
  manual cobre o que a ordem errar". No Garden, a Torre A tem quase tudo com `sort_order = 0`; o nome desempata (101,
  102, 103, 104).
- **Grade explícita gravada**, em vez de só as trocas. A landing não refaz a ordem, e o que o gestor viu é o que sai.
  Unidade nova depois disso só entra quando o gestor mexer na fachada.
- **"Arrastar ajusta células"** vira escolher e clicar para trocar, o mesmo gesto dos pontos de lazer. Funciona no
  teclado e no toque.
- **Sem RPC nova:** as unidades vêm dentro de `fn_landing_resposta`, o miolo que os dois caminhos por token
  (link e portal) já usam. É o mesmo recorte do D10, sem duplicar a checagem de token.
