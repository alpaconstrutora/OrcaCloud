# Modelos de processo: um cadastro só, com o uso de cada organização

## Pedido original

> Quando puder procure o que mais também pode ser unificado

> Sim

> Inicie

(O "Sim" responde à lista do que unificar: tipos de ambiente e resto da Planta, depois os modelos de processo, depois os demais cadastros. Plano da 1ª etapa: `2026-12-18-catalogo-da-ferramenta.md`.)

## O que havia

- 50 modelos: 12 iguais, copiados em 4 organizações, e 2 de teste arquivados. Mesmas etapas, prazos e gatilhos nas 4.
- Os 4 condomínios não têm modelo nenhum. Se a união fosse só juntar as linhas, o primeiro título vencido deles abriria processo sozinho.
- Dono, responsável e escalado são pessoas, departamentos ou cargos: pertencem a uma organização, não ao modelo.

## O que muda

- **O modelo é um só:** nome, categoria, gatilho, etapas, tipo, prazo e condição. Só o acesso total altera.
- **O uso é de cada organização:** usa ou não, dono, valor mínimo, e, por etapa, responsável e escalado. Qualquer membro dela ajusta, como hoje.
- Organização que não usa o modelo não abre processo por evento. As 4 de hoje continuam usando os 12; os condomínios continuam sem usar.
- Processos já abertos seguem iguais, ligados ao modelo que fica.
- "Novo gatilho" nas Torres liga o modelo que já existe para o evento, em vez de criar outro.

## Publicação (ordem obrigatória)

1. `aplicar_20271219100000_processos_uso_por_organizacao.sql`: cria as duas tabelas de uso. Só acrescenta; o site antigo não nota.
2. Site novo no ar.
3. Republicar as funções que usam `services/processMotor.ts`: `process-overdue-sweep`, `reconciliation-engine`, `pedido-recebimento`, `asaas-webhook`, `asaas-payment`, `asaas-status-sync`.
4. `aplicar_20271219200000_processos_modelo_unico.sql`: une os modelos e tira as colunas. Aborta sem mudar nada se as cópias tiverem ficado diferentes. Cópia de segurança em `backup_interno.*_20271219`.

O código novo funciona entre os passos 1 e 4; só criar modelo novo espera o passo 4. Aba aberta com o site antigo precisa recarregar: nela, um evento deixaria de abrir processo.

## Ensaio

Os dois passos juntos, com ROLLBACK: 50 → 14 modelos, 1.354 processos e 2.700 etapas com o mesmo modelo e a mesma etapa, 48 usos ligados, nenhum título vencido pronto para abrir processo repetido.
