# A SPE é a Organização do Empreendimento

## Pedido original

Sessão de 30/11/2026, tarde (plano da captação `docs/planos/2026-11-28-portal-investidor-captacao.md`, item 28).
Depois de eu indicar caminhos errados para "cadastrar a SPE", o usuário escreveu:

> "Nada disto.
> Em empreendimento > visão geral > formulario Organização: define qual é a SPE. Essa é a fonte. estudo e oportunidade deve puxar essa informacao"

Decisões do usuário na mesma sessão:

- Seção SPE do Empreendimento: "Sim, mostra a Organização (Recomendado)".
- Sócios e integralizado: "Cadastro nasce da Organização (Recomendado)".
- Os 7 outros empreendimentos da organização do Garden: "Sim, são dessa SPE".
- Organização que não é SPE (Alpa, pessoa física): "A Organização, seja qual for (Recomendado)".

Depois do item 4 no ar, sobre o card "Estrutura jurídica" (que ainda lia a SPE pela Empresa do Empreendimento):

> "3. corrigir inconsistencia"

## O que existe hoje (conferido em 30/11)

- A Organização do Garden é "Construção do Edifício Garden Cambuhy SPE" (CNPJ 60.897.254/0001-86), com 8
  empreendimentos; a Alpa Construtora tem 11; Altair Pereira da Rosa (pessoa física), 4.
- A mesma informação era digitada em 4 lugares sem ligação: Empreendimento › Organização; Empreendimento › seção
  SPE (razão social, CNPJ, nome fantasia — só o Garden tinha razão social, ninguém tinha CNPJ); Estudo › Premissas ›
  "CNPJ da SPE"; Oportunidade › "SPE da captação" (cadastro `spe_entities`, vazio).
- `spe_entities` (sócios, chamadas de capital, distribuição) alimenta a barra de captação do portal pela
  `investor_opportunities.spe_entity_id` (vitrine, resumo do portal, relatório mensal, 7 funções do banco).
- O estudo só vincula Empreendimento da mesma organização (`carregarVinculos`), e a oportunidade só publica estudo da
  mesma organização (`fn_investor_opportunity_versao_valida`): a Organização da oportunidade é a do Empreendimento.

## Desenho (minha decisão, o usuário pode corrigir)

As colunas continuam e viram **espelho** gravado pelo banco — o mesmo desenho da matriz → organização
(`fn_org_campos_da_matriz`). Assim os ~10 leitores de `spe_razao_social`/`spe_cnpj` (condomínio, gerador de
documentos, Sala de Crédito, ficha) e as 7 funções que leem `spe_entity_id` seguem certos sem mudar.

## Itens

### 1. Banco — migration (com autorização)

**O que muda:** `aplicar_20271130930000_spe_e_a_organizacao_do_empreendimento.sql`:
- `spe_entities`: uma por organização (UNIQUE); nome e CNPJ = os da organização.
- empreendimento: `spe_razao_social`/`spe_cnpj`/`spe_nome_fantasia` = nome, CNPJ e nome fantasia da matriz da
  Organização; todo empreendimento garante a SPE da sua organização.
- estudo vinculado: `cnpj` = CNPJ da organização.
- oportunidade: `spe_entity_id` = SPE da organização dela.
- nome/CNPJ da organização e nome fantasia da matriz propagam.
- preenche o que existe (23 empreendimentos, 1 oportunidade), sem mexer no `updated_at` dos empreendimentos.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; no banco, 3 SPEs (uma por organização com
empreendimento), os 23 empreendimentos com a razão social da Organização, a oportunidade do Garden com a SPE.

### 2. Empreendimento › Visão geral › seção SPE só lê — 🔧

**O que muda:** razão social, CNPJ e nome fantasia em campos só-leitura com a Organização escolhida; a ficha não grava
mais esses campos (`utils/empreendimentoFicha.ts`).

**Como sei que terminou:** `__tests__/components/SpeEAOrganizacao.test.tsx` (a seção mostra a Organização, só leitura).

### 3. Estudo › Premissas › "CNPJ da SPE" só lê com Empreendimento vinculado — 🔧

**O que muda:** campo só-leitura + "SPE: <Organização> — a Organização do Empreendimento <nome>". Sem vínculo, segue
digitado.

**Como sei que terminou:** mesmo teste (com e sem vínculo).

### 4. Oportunidade › "SPE da captação" só lê; cadastro de SPE sem criar nem excluir — 🔧

**O que muda:** o campo mostra a SPE da Organização (sem escolha). Gestão de SPEs (Portais › Portal do Investidor ›
um investidor › aba SPE): sai "Nova SPE" e excluir; ficam obra, capital social, sócios e chamadas de capital; rótulos
sem caixa alta. Mensagem do "Tornar sócio" sem o caminho que não existe.

**Como sei que terminou:** `SpeEAOrganizacao.test.tsx` (oportunidade) e `SpeManagerErroNaTela.test.tsx` (sem criar
nem excluir; obra e capital gravam).

### 5. Card "Estrutura jurídica" lê a SPE pela Organização — 🔧

**O que muda:** o cadastro de incorporação mostrado (e o "Usar o cadastro da SPE") é o da **matriz da Organização**
do estudo, não mais o da Empresa do Empreendimento (`company_id`, que segue sendo o regime das Locações). Organização
sem matriz (pessoa física) diz que não há cadastro.

**Como sei que terminou:** `__tests__/components/ImovibEstruturaJuridica.test.tsx` (lê a matriz, não o Empreendimento;
sem matriz diz por quê).

## Fora do escopo

- Mover a Gestão de SPEs para fora da tela de um investidor.
- Apagar as colunas espelhadas.

## Status

30/11/2026: **4 de 5 itens no ar; o item 5 com código e teste** (sem migration).
Itens 1 a 4: Migration do item 1 testada com ROLLBACK e aplicada com o "migration autorizada"
do usuário. No banco: 7 gatilhos; 23 de 23 empreendimentos com a razão social e o CNPJ da Organização (`updated_at`
intacto); 3 SPEs (Garden SPE, Alpa, Altair — esta sem CNPJ); a oportunidade do Garden com a SPE "Construção do Edifício
Garden Cambuhy SPE"; funções novas só com EXECUTE de postgres/service_role.
Renomeada de `aplicar_20271130920000_…` para `aplicar_20271130930000_…` depois de aplicada: o número colidiu com
`aplicar_20271130920000_oportunidade_capa_midias.sql` (#878), que chegou antes ao main (trava `migrationsPrefixo`).
