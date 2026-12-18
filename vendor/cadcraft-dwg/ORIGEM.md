# Origem desta pasta

Leitor e gravador de DWG **cc-dwg**, copiado do projeto CadCraft, licença **Apache-2.0** (ver `LICENSE` e `NOTICE`
nesta pasta, que acompanham a cópia sem alteração).

| | |
|---|---|
| Repositório | https://github.com/getcadcraft/cadcraft |
| Caminho de origem | `app/dwg/` |
| Commit | `828900a57feb118917d9d0c29edc8beadbd75e89` |
| Copiado em | 16/12/2026 |
| Plano | `docs/planos/2026-12-16-cadcraft-copiar-e-bibliotecas.md` (item A1) |

## O que foi copiado e o que mudou

- Os 35 arquivos `.js` desta pasta são **byte a byte** os do commit acima. Nenhum foi alterado. Se um dia algum for,
  a alteração leva um comentário `ORCACLOUD:` na linha e entra na lista abaixo (Apache-2.0, seção 4b).
- **Não foram copiados** 4 arquivos que nem `read.js` nem `write.js` importam: `model-pack.js` (gera código com
  `new Function`), `read-async.js` (carrega os módulos por `fetch` para o worker deles; o nosso worker é do Vite),
  `proxy-graphics.js` e `dynblock-write.js`.
- `read.d.ts` é **nosso**: só declara os tipos da parte que o app usa, para o TypeScript não inferir 800 KB de
  JavaScript.
- **A1b (18/12/2026), exportar DWG:** entrou `dxf-model.js`, copiado **byte a byte** de `app/dxf-model.js` do MESMO
  commit (SHA-256 `18de77d46b42d68362bc0cf5c364bc368122ae2c01685d759eaaa9aa08cb1887`). Ele lê o DXF ASCII para o
  modelo que `writeDwg` grava. Não importa nada, e foi auditado como os outros (sem rede, disco, `eval` nem DOM).
  `write.d.ts` e `dxf-model.d.ts` são **nossos**, só com a parte que o app usa (`utils/dxfParaDwg.ts`).

Alterações nos arquivos copiados: nenhuma.

## Auditoria feita antes de copiar (16/12/2026)

- Sem acesso a rede nem a disco: nenhum `fetch`, `XMLHttpRequest`, `WebSocket`, `require`, `fs` nos 35 arquivos.
- Sem dependência externa: todo `import` é relativo, dentro desta pasta.
- Todo arquivo traz `SPDX-License-Identifier: Apache-2.0`.

## Nome e marca

"CadCraft" é marca registrada da The Data Design Group, Inc. (ver `TRADEMARKS.md`); a licença não dá direito ao
nome. **Nenhum texto da tela do OrçaCloud cita CadCraft nem cc-dwg**: a tela diz só "convertido no seu navegador".

## Prova com arquivos reais

Os 11 DWG reais (AC1015, AC1027, AC1032; o maior com 5,8 MB e 29.460 entidades, lido em 1,7 s) foram convertidos por
este leitor e pelo libredwg (o conversor anterior, no servidor), e os dois DXF foram lidos pelo `lerDxf` (Planta) e
pelo `lerDxfTopografia`. Resultado: segmentos, arcos, inserções, recusas e topografia **idênticos** nos 11. Os textos
diferem em 58 casos, todos acentuação que o libredwg estraga ("PROPRIET�RIO") e este leitor acerta. Os arquivos
reais ficam fora do repositório (repositório público).
