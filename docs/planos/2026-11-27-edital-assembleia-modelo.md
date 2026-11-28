# Edital de assembleia como modelo editável do gerador de documentos

## Pedido original

Sessão `bef90ec4-4d31-470b-a193-71ce97673653` · 26–27/11/2026.

> avalie esse edital de convocação :

(seguido do texto colado pelo usuário: "EDITAL DE CONVOCAÇÃO — ASSEMBLEIA GERAL DE INSTALAÇÃO DO CONDOMÍNIO E ELEIÇÃO DE SÍNDICO", com cabeçalho, data/local, ordem do dia em 6 blocos, participação e voto, disposições gerais e assinatura, campos entre colchetes)

> Pode reescrever

(reescrito num Claude Doc: https://claude.ai/artifact/Bjf8u7PMXcoiTSLwD5EyNp)

> vi que criou com campos entre colchetes para preenchimento automatico pelo sistema . Aonde este modelo ficara salvo?

(resposta: os colchetes eram para preencher à mão; o doc está só no claude.ai. Opções: A = reescrever o edital automático no código; B = levar o edital para o gerador de modelos com variáveis da assembleia)

> opcao B

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 27/11 | O edital precisa ser emitido? | **Emitir como documento numerado** (numeração própria, GED com QR, aprovação/assinatura como os ofícios) |
| 27/11 | Onde se edita o modelo | **Dentro do Condomínio** — atalho na aba Assembleias que abre o MESMO editor dos ofícios |
| 27/11 | A síndica usa o modelo? | **Sim, o mesmo modelo** da organização |
| 27/11 | Convocar exige edital emitido? | **Sim** |
| 27/11 | Edital emitido trava a assembleia? | **Sim; para mudar, cancela o edital e emite outro** |
| 27/11 | Pasta do GED | **`Condomínios/<condomínio>/Editais/<ano>`** |
| 28/11 | Cabeçalho/rodapé do edital (revisão da E3) | **"O condomínio"** — cabeçalho com `{{condominio.nome}}` e `{{condominio.endereco_completo}}`; rodapé sem `empresa.*` (só a numeração de página/QR que o motor já põe) |
| 28/11 | Os 4 campos livres (convocante, qualidade, entrega, contato) | **"Formulário antes de emitir"** — ficam campos livres no modelo; E4 (gestor) e E5 (síndica) mostram uma caixa "Dados do edital" com os 4, sugeridos com o que o app souber |
| 28/11 | Redação reescrita em volta dos campos livres (convocante/qualidade/entrega) | **"Servem, seguir"** — as frases ficam como estão |
| 28/11 | (por analogia, coordenador — revisão E1b) Mudar a assembleia ou a pauta com o edital em rascunho | **Em aprovação = recusa** (`edital_em_aprovacao`); **aprovado = volta a rascunho** (a versão sobe; a assinatura anterior deixa de valer) e o **assunto acompanha o título** — como o texto alterado depois da aprovação (decisão "edital emitido trava a assembleia", aplicada ao rascunho); vale para gestor e síndico |
| 28/11 | (por analogia, coordenador — revisão E1b) Mover a assembleia para outro condomínio com edital | **Recusa enquanto houver edital não cancelado** (`edital_impede_mudar_predio`, "cancele o edital antes"); a emissão confere, depois do lock, que org e condomínio do edital são os da assembleia (`edital_invalido`) — decisão "organização = a que opera o condomínio" |
| 28/11 | (por analogia, coordenador — revisão E1b) Modelo de um tipo em documento de outro | **Fechado**: o tipo do modelo é o tipo do documento (INSERT e troca de modelo, qualquer escritor); pela API, `tipo_documental` e `assembleia_id` não mudam — decisão "ofícios não mudam de comportamento" + "o edital é o documento da assembleia" |
| 28/11 | (por analogia, coordenador — revisão E4) Contato sugerido quando a org do condomínio (e a matriz) não tem telefone nem e-mail | **O do síndico com mandato** (telefone e e-mail do cadastro dele) — "o app já tem a informação" |
| 28/11 | (por analogia, coordenador — revisão E4) Síndico sem datas de mandato | **Conta como vigente**, como o app já faz (`mandatoVigente`) |
| 28/11 | (por analogia, coordenador — revisão E4) Modelo de edital com bloco de assinaturas | **Mostra a pendência e não emite pela tela da assembleia** (ela não tem seletor de signatários) |
| 28/11 | (por analogia, coordenador — revisão E4) Nome do condomínio na pasta do GED | **`Condomínios/<nome do condomínio nos documentos>/Editais/<ano>`** — razão social, senão o cadastro (`nomeDoCondominioNosDocumentos`, o mesmo do edital e da ata). Conferido em 28/11: o GED não tinha pasta de condomínio (7 pastas no banco, nenhuma "Condomínio…" nem com nome de empreendimento) |
| 28/11 | (revisão da E5) A síndica publica o PDF de qualquer edital emitido? E fica marcado que foi pelo portal? | **"Só o dela, e marcado"** — a síndica só publica o PDF do edital que ELA emitiu pelo portal; o edital emitido pela administradora só a administradora publica. No GED e na validação pública aparece "publicado pelo Portal do Síndico — <nome>" |
| 28/11 | (coordenador, dentro de "Só o dela, e marcado" — re-revisão da E5) De onde vem a marca da validação pública? | **Calculada no `doc_gen_validar`**: "Emitido pelo Portal do Síndico — <nome>", só para edital de assembleia, do evento `EDITAL_EMITIDO` com papel SINDICO do documento (nome = cadastro do síndico). Nada lido de metadados do GED (que membro edita: forjava a marca num ofício ou a apagava); no GED a marca fica só como informação. Página pública: rótulo "Emitido por" |

## Contexto

Hoje o edital da assembleia sai de um texto fixo no código (`utils/assembleiaTextos.ts › montarEdital` + `services/assembleiaPdf.ts › baixarEditalPdf`, jsPDF). O usuário aprovou um edital redigido no Claude Docs e pediu (opção **B**) que o edital vire um **modelo editável dentro do app**, preenchido sozinho pela assembleia. Decisões dele (27/11):

1. **Emitir como documento numerado** (numeração própria, arquivo no GED com QR de validação, aprovação/assinatura como os ofícios).
2. **Editar a partir do Condomínio** — atalho na aba Assembleias que abre o MESMO editor dos ofícios, filtrado em modelos de edital.
3. **A síndica usa o mesmo modelo** da organização.

Base existente (origin/main): gerador `docGen` dos Ofícios — modelos TipTap com variáveis (`services/docGen/catalogoCampos.ts › GRUPOS_DOC`), tabelas dinâmicas (`services/docGen/tabelasDinamicas.ts › FONTES_TABELA`), contexto (`services/docGen/resolverContexto.ts › montarContexto`), render pdfmake PDF/A (`services/docGen/motorRender.ts`, `pdf.ts`), prévia (`previa.ts`), emissão (`services/docGen/emissao.ts` + RPC `doc_gen_emitir` em `aplicar_20271010000500_oficio_tramitacao.sql`). Hoje tudo é `tipo_documental = 'OFICIO'` (CHECK nas 2 tabelas; `types/docGen.ts:11`; `doc_gen_emitir` fixa `doc_type='OFICIO'` e `fn_next_document_seq(...,'OFICIO',...)`; `ModeloEditorTela.tsx:133` grava `'OFICIO'`). Emissão exige `assunto` e `destinatario_snapshot` — o tipo `MANUAL` já existe, então "Condôminos do <condomínio>" cabe sem mudar essa trava.

Execução segue as regras do projeto: frente nova (`nova-frente.sh edital-assembleia`), plano vivo em `docs/planos/2026-11-27-edital-assembleia-modelo.md` com o pedido literal, subagente por tarefa com revisão, migrations novas aplicadas à mão (nunca `db push`), PR com todos os jobs verdes, merge meu, aplicar/publicar só com autorização.

## Desenho

- **Tipo novo** `EDITAL_ASSEMBLEIA` em `doc_gen_modelos`/`doc_gen_documentos` (CHECK nos dois) e em `DocGenTipoDocumental`.
- **Numeração própria** `doc_type = 'EDITAL_ASSEMBLEIA'` (CHECK de `document_numbering_settings` re-declarado com a lista inteira; `DocType` + `catalog.ts` com padrão `ED-nnn/ano`). `doc_gen_emitir` recriado para usar o tipo do documento (OFICIO segue igual), repetindo REVOKE/GRANT.
- **Vínculo** `doc_gen_documentos.assembleia_id uuid` (FK SET NULL, índice). O edital da assembleia = o documento não cancelado mais recente dela.
- **Organização** = a da operação do condomínio (`fn_org_do_condominio` / `orgDoCondominio`): o modelo, o número e o GED são dessa org.
- **Destinatário** sintético `{tipo:'MANUAL', nome:'Condôminos do <condomínio>'}`; **assunto** = "Convocação — <título da assembleia>".
- **GED**: pasta `Condomínios/<condomínio>/Editais/<ano>` (variante de `gedPastas.ts`), `tipo_documento: 'Edital de assembleia'`. Também vira linha em `condominio_documentos` categoria nova **`EDITAL`** (visível no portal), ligada a `condominio_assembleias.edital_documento_id` (coluna nova, FK SET NULL).
- **Convocar exige edital emitido** (confirmado 27/11): `_assembleia_convocar` passa a recusar sem edital emitido (HINT `sem_edital`). O texto do aviso no mural (`textoConvocacao`) continua como está.
- **Edital trava a assembleia**: com edital emitido, o rascunho não muda (a trava da A1 ganha essa regra); mudar = cancelar o edital (documento CANCELADO) e emitir outro.

## Tarefas

### Task E1: Banco (`supabase/migrations/aplicar_<prefixo livre>_edital_assembleia.sql` + `scripts/teste-edital-assembleia.sql`)
- CHECKs de `tipo_documental`, `doc_type`, `condominio_documentos.categoria` (+ `EDITAL`); colunas `doc_gen_documentos.assembleia_id`, `condominio_assembleias.edital_documento_id`.
- `doc_gen_emitir` pelo tipo (OFICIO inalterado — prova de regressão do ofício no SQL).
- `_assembleia_convocar` exige edital emitido; trava do rascunho com edital emitido.
- RPCs do síndico (porta `fn_sindico_resolver(...,'sessao')`, mesmo padrão da B1): `sindico_portal_edital_contexto(p_token,p_client_id,p_assembleia)` (modelo ativo + versão + layout + fonte da org + dados de empresa/condomínio/assembleia), `sindico_portal_edital_criar` e `sindico_portal_edital_emitir` (cria o documento e reserva o número pelo mesmo núcleo do `doc_gen_emitir`).
- Prova: ofício continua numerando OF-…; edital numera ED-…/ano; convocar sem edital recusa; síndico de outro prédio/anon/sem sessão recusa.

### Task E2: Variáveis, tabelas e contexto (`catalogoCampos.ts`, `tabelasDinamicas.ts`, `resolverContexto.ts`, `previa.ts`)
- Grupo `assembleia.*`: titulo, tipo, primeira_convocacao, segunda_convocacao, local, link, forma (de `formaDaAssembleia`), instrucoes_voto (`INSTRUCOES_VOTO`), regra_instalacao, regra_impedimento, convocante, data_emissao. Grupo `condominio.*` (nome/razão social, CNPJ, endereço) a partir de `utils/condominioIdentidade.ts`.
- Fontes de tabela: `assembleia_pauta` (#, item, forma de voto, quórum — de `ItemAssembleia`), `assembleia_candidaturas` (cargo → opções dos itens ESCOLHA), `assembleia_informativos` (lista).
- `ContextoDoc.assembleia` carregado por `montarContexto` quando `doc.assembleia_id`; `contextoDeExemplo` com uma assembleia de exemplo (prévia sem `[[…]]`).
- Testes Vitest: cada variável e fonte com fixture; regra de fuso (Brasília) igual a `dataHoraBrasilia`.

### Task E3: Modelo padrão e editor a partir do Condomínio (`components/oficios/ModeloEditorTela.tsx`, `ModelosList.tsx`, `EscolherModeloSheet.tsx`, `components/condominio/AssembleiasTab.tsx`)
- `ModeloEditorTela`/`ModelosList` recebem `tipo` (padrão OFICIO: Ofícios inalterados); Ofícios mostram só OFICIO.
- `CONTEUDO_PADRAO_EDITAL` (TipTap) = o edital aprovado no Claude Docs, com os campos entre colchetes trocados por variáveis/tabelas; "Criar modelo do edital a partir do padrão" quando a org não tem modelo ativo.
- Aba Assembleias: botão "Modelo do edital" → editor com `tipo='EDITAL_ASSEMBLEIA'`, org = `orgDoCondominio(e)`.
- Testes: editor grava o tipo recebido; Ofícios não listam editais; atalho abre o editor certo.

### Task E4: Emissão pela assembleia (gestor) (`services/docGen/emissaoEdital.ts` novo sobre `emissao.ts`, `condominioAssembleiaService.ts`, `AssembleiaDetalheView.tsx`)
- `OperacoesAssembleia` ganha `edital(id)` (situação + documento) e `emitirEdital(id)`; gestor: cria o rascunho do documento a partir do modelo ativo, respeita aprovação/assinatura do modelo, emite (número), gera o PDF pdfmake, arquiva no GED, cria a linha `EDITAL` em `condominio_documentos` e liga em `edital_documento_id`.
- Tela: seção "Edital e ata" mostra a situação (sem modelo → atalho; rascunho; em aprovação; emitido ED-nnn/ano); "Convocar" desligado com o motivo até o edital estar emitido; "Baixar edital" baixa o PDF emitido. `baixarEditalPdf`/`montarEdital` (jsPDF) saem, com os testes ajustados.
- Caixa **"Dados do edital"** antes de emitir (decisão 28/11, "Formulário antes de emitir"): os 4 campos livres do modelo (`convocante`, `qualificacao`, `entrega`, `contato`), sugeridos com o que o app souber (ex.: organização operadora, contato dela, data de hoje), gravados no `conteudo` do rascunho; emitir continua bloqueado enquanto algum estiver vazio (`validarDocumento`).
- Testes da tela (fake ops) e do serviço.

### Task E5: Síndica (`services/sindicoPortalService.ts › operacoesDoSindico`, `supabase/functions/sindico-portal-documentos`)
- `operacoesDoSindico.edital/emitirEdital` pelas RPCs da E1; o PDF é gerado no navegador com o contexto da RPC e enviado pela função, que passa a aceitar `categoria='EDITAL'`, arquiva também no GED (service_role, org do banco) e liga ao documento numerado.
- Caixa **"Dados do edital"** no portal (decisão 28/11, a mesma da E4): os 4 campos livres sugeridos com o que o app souber. ✅ A porta já existe (E1b, 28/11): `sindico_portal_edital_salvar(p_token, p_client_id, p_documento, p_conteudo jsonb, p_versao int)` na migration da E1 — `p_versao` = a `edital.versao` lida no contexto (versão diferente → HINT `edital_versao_desatualizada`, recarregar); grava `{ "<campo>": <doc TipTap> }` por merge (só os campos enviados), sobe `versao` e grava a versão, evento `EDITAL_SALVO`; só edital RASCUNHO, fora de aprovação, de assembleia RASCUNHO do prédio do síndico; campos = os `campoLivre` do modelo; nós aceitos: parágrafo, título, listas, texto, quebra de linha; marcas negrito/itálico/sublinhado/tachado; até 2.000 caracteres por campo. HINTs novos `edital_nao_editavel`, `edital_conteudo_invalido`, `edital_versao_desatualizada` (frases em `condominioAssembleiaService.FRASE_DO_HINT`). Rascunho APROVADO com texto mudado volta a RASCUNHO (fn_doc_gen_congelar, como no app). O gestor (E4) grava pelo `docGenDocumentoService.salvar` (RLS de sempre) — não precisa de porta.
- Decisões do coordenador (28/11, E1b): (a) antes de gravar sobre um edital APROVADO, a tela **avisa** que alterar o devolve a RASCUNHO (precisa de nova aprovação da administradora); (b) os 4 campos usam um **editor limitado ao que a porta aceita** — parágrafo, título, listas, quebra de linha, negrito/itálico/sublinhado/tachado; **sem variáveis e sem links** (a porta recusa).
- Decisão do coordenador (28/11, E1b r3): a porta recebe **só os campos editados**; se o campo gravado pelo gestor tiver link, variável ou outra forma fora da gramática da porta, o portal mostra esse campo **sem permitir editar** e diz por quê ("editado pela administração com formatação que o portal não altera") — nunca descarta em silêncio. A gramática aceita o que o TipTap v3 grava (orderedList `{start, type:null}`, hardBreak com as marcas do texto, `textAlign: null`).
- Testes: portas do síndico (argumentos exatos), função (regras puras), tela no portal com `accent="portal"`.

### Task E6: Aplicar, publicar, provar (com autorização do usuário)
- Ensaio + aplicar a migration, provas SQL; publicar a função; PR com todos os jobs verdes; merge; conferir o SHA servido.
- Prova em produção em condomínio de teste (padrão das fases A/B): criar modelo a partir do padrão, editar uma frase, emitir pelo gestor (ED-001/2026 no GED e no portal), convocar; repetir pela síndica de teste; limpar por script.

## Arquivos críticos

`supabase/migrations/aplicar_20271010000500_oficio_tramitacao.sql` (doc_gen_emitir a recriar) · `types/docGen.ts` · `services/documentNumbering/{types,catalog}.ts` · `services/docGen/{catalogoCampos,tabelasDinamicas,resolverContexto,previa,emissao,gedPastas}.ts` · `components/oficios/{ModeloEditorTela,ModelosList,EscolherModeloSheet,EditorRico}.tsx` · `utils/assembleiaTextos.ts` (fonte dos textos que viram variáveis) · `services/assembleiaPdf.ts` (edital jsPDF sai; ata fica) · `components/condominio/{AssembleiaDetalheView,AssembleiasTab}.tsx` · `services/{condominioAssembleiaService,sindicoPortalService}.ts` · `supabase/functions/sindico-portal-documentos/`.

## Verificação

- SQL: `scripts/teste-edital-assembleia.sql` (BEGIN…ROLLBACK) via `montar-ensaio.sh` → `TUDO OK`; provas da A/B e dos ofícios continuam `TUDO OK`.
- Vitest: docGen (variáveis, fontes, contexto, prévia), editor por tipo, tela da assembleia, portal do síndico, função; `npm run typecheck`; `check-ui-standard.sh` 0.
- Produção (E6): edital emitido com número ED-…, PDF no GED com QR que valida, visível no portal do condômino, convocar só depois; mesmo caminho pela síndica.

## Estado

- [ ] E1 · [ ] E2 · [ ] E3 · [ ] E4 · [ ] E5 · [ ] E6
- E1b (28/11, só banco): migration da E1 rebaseada sobre a `aplicar_20271128410000_docgen_aprovacao_trava` (aplicada, PR #802) — núcleo da emissão e porta do síndico leem a exigência do DOCUMENTO (`exige_aprovacao/exige_assinatura`, cópia do modelo na criação), não do modelo; `doc_gen_emitir` repete o GRANT a `service_role`; versão 1 sem `exige_*`; porta nova `sindico_portal_edital_salvar` (+ `_edital_campo_texto`). Provas: edital TUDO OK (1× e 2×), `teste-docgen-aprovacao-trava.sql` montado com a migration do edital TUDO OK, A/B (conduzir, estrutura, portal, síndico) TUDO OK. Migration continua NÃO aplicada.
- E1b r2 (28/11, revisão adversarial): decisões por analogia acima (acompanhar a assembleia, não mudar de prédio, tipo do modelo = tipo do documento — `fn_doc_gen_trava_entrada` recriada da viva da 410000 com os 2 acréscimos); `_doc_gen_emitir_nucleo` ganha `p_org` (reconfere depois do lock); `_edital_campo_texto(jsonb, text, integer)` com gramática estrita e limite de 64 KB depois do merge; deadlock cancelar × emitir adiado (documentado no cabeçalho).
- E1b r3 (28/11, re-revisão): o edital anda no máximo uma vez por transação e só com mudança real; a pauta do síndico (RPC recriada da viva da B1) e a do gestor (`salvarItens`) não reescrevem pauta igual à gravada; gramática aceita o getJSON real do TipTap v3; excluir assembleia com edital em aprovação é recusado. Mudança real de pauta pelo gestor ainda são 2 transações (apagar, inserir) → a versão sobe 2× — uma porta de pauta do gestor fecharia isso (E4).
- E4 (28/11, só TS — gestor): `services/docGen/editalDaAssembleia.ts` (regras puras: situação, caixa "Dados do edital", sugestões, motivos de Emitir/Convocar) e `services/docGen/emissaoEdital.ts` (criar pela RPC → gravar os campos livres pelo `docGenDocumentoService.salvar` com a versão lida → `doc_gen_emitir` → GED `Condomínios/<condomínio>/Editais/<ano>`, "Edital de assembleia" → linha EDITAL visível no portal com `doc_gen_documento_id` → `condominio_assembleia_vincular_edital`; refazer só o que falta). `emissao.ts` numera e arquiva pelo TIPO (ofício igual). `OperacoesAssembleia` ganha `edital/gravarDadosDoEdital/emitirEdital/enviarEditalParaAprovacao/retirarEditalDaAprovacao/cancelarEdital` (opcionais: o síndico entra na E5). Tela: Convocar desligado com o motivo à vista; "Baixar edital" = PDF publicado; jsPDF do edital saiu. Fila de aprovação rotula o edital pelo tipo. Pauta do gestor: pauta igual + assembleia travada recusa com a frase da trava. **Registrado, sem porta nova:** mudança real da pauta pelo gestor ainda são 2 transações (apagar, inserir) — a versão do edital em rascunho sobe 2×.
- E4 r2 (28/11, coordenador): `doc_gen_emitir(uuid, jsonb, integer DEFAULT NULL)` e `sindico_portal_edital_emitir(text, uuid, uuid, integer DEFAULT NULL)` (assinaturas antigas com DROP; ACL repetida) — `p_versao` conferido no núcleo depois do lock (HINT `edital_versao_desatualizada`); NULL = como antes (ofício). **E5:** passar a `edital.versao` lida (ou a devolvida por `sindico_portal_edital_salvar`). Excluir rascunho do edital: DELETE com `status = RASCUNHO` e `approval_status <> PENDENTE`; sem evento na linha do tempo (o app não escreve em `condominio_assembleia_eventos`).
- ⚠️ **NÃO reaplicar `aplicar_20271128410000_docgen_aprovacao_trava.sql` depois da migration do edital**: ela recria `fn_doc_gen_trava_entrada` sem as regras (a) tipo do modelo = tipo do documento e (b) tipo/assembleia imutáveis pela API. O ROLLBACK da 410000 fica incompleto depois desta (recriar a função a partir da migration do edital).
- E5 (28/11, só TS + Edge Function NÃO publicada — síndica): `services/docGen/editalDoSindico.ts` (tudo pelas RPCs `sindico_portal_edital_*`, nada de tabela; o mesmo `EditalDaAssembleia` do gestor com `portaDoSindico`; PDF no navegador com o contexto da RPC, mesmo motor pdfmake) e `operacoesDoSindico.edital/gravarDadosDoEdital/emitirEdital`. Caixa "Dados do edital" no portal com o editor limitado à gramática da porta (`EditorDoCampoLivre` + `extensoesDoCampoLivre.ts`; item de lista = `parágrafo (lista)*`; espelho da gramática em `campoLivreDoSindico.caracteresNaPorta`, conferido com os casos da prova SQL); campo da administração fora da gramática aparece sem edição, com o motivo; só os campos editados vão à porta; emitir passa a versão lida. Edge `sindico-portal-documentos`: `finalidade=edital` (contexto do banco com a credencial do síndico → confere edital EMITIDO desta assembleia → service_role arquiva no GED `Condomínios/<condomínio>/Editais/<ano>`, "Edital de assembleia", congelado, registrado no documento numerado com UPDATE condicional → linha EDITAL visível no portal com `doc_gen_documento_id`, 23505 relê) e `{acao:'fonte_do_edital'}` (URLs assinadas da fonte do modelo — bucket privado). Logo: data URL no cadastro da organização, vem no contexto. Convocar nasce desligado ("Conferindo o edital…") até a 1ª leitura do edital. **E6 publica a função.**
- E5 r1 (28/11, revisão da E5): decisão do usuário **"Só o dela, e marcado"** (tabela de decisões) — o contexto do síndico devolve `emissao = {papel, por_voce}` (evento EDITAL_EMITIDO); a Edge recusa (409) publicar edital que não foi emitido pela síndica da sessão; GED com `publicado_por: "Portal do Síndico — <nome>"` e `doc_gen_validar.publicado_por` (a página pública mostra "Publicado por"). Corrida cancelar × publicar fechada no banco: gatilho `_condominio_documento_do_edital` (PDF só de documento emitido, FOR SHARE) e `fn_doc_gen_congelar` (recriada da viva) recusa GED em documento CANCELADO — HINT `edital_nao_publicavel`. Origem da validação no GED = `FRONTEND_URL`; teto de 64 KB no JSON da função; erro da fonte tratado; rascunho sumido com versão lida → `edital_versao_desatualizada`; campo travado nunca recebe sugestão; listas até 2 níveis no editor. Ensaios: edital 1× e 2×, 410000 montada com o edital, A/B ×4 — TUDO OK.
- E5 r2 (28/11, re-revisão): a marca da validação pública passou a ser calculada (`doc_gen_validar.emitido_pelo_portal`, do evento EDITAL_EMITIDO papel SINDICO, só edital) — o `metadados ->> 'publicado_por'` saiu da validação; a página pública diz "Emitido por". Prova: ofício com metadado forjado sem marca; edital da síndica com a marca mesmo com o metadado apagado; edital da administradora sem marca. Edge: JSON sem Content-Length lido em stream e cortado ao passar de 64 KB (`lerAteTeto`). Ensaios: edital 1× e 2×, 410000 montada com o edital, A/B ×4 — TUDO OK.
