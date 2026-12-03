import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import { ligarBarraDeRolagemProxima } from './utils/barraDeRolagemProxima';
import { limparTokenWhatsappLegado } from './lib/whatsappLegado';

// Barra de rolagem alarga quando o cursor se aproxima (utils/barraDeRolagemProxima.ts).
ligarBarraDeRolagemProxima();

// Token do WhatsApp que ficava em texto puro no localStorage (achado F75, 18/11/2026):
// apagado ANTES de qualquer tela montar, sem ir a lugar nenhum. Hoje ele mora no
// servidor, por organização (lib/whatsappLegado.ts).
limparTokenWhatsappLegado();
import App from './App';
import { queryClient } from './lib/queryClient';
import { ConfirmProvider } from './components/ui/confirm';
import { ToastProvider } from './components/ui/toast';
import { reloadOnceForChunkError } from './utils/chunkLoadError';
import { CACHE_STORAGE_LEGADO, limparDoCachePublicoOsBucketsPrivados } from './lib/cacheDoStorage';
import { CACHE_NAVEGACAO_LEGADO } from './lib/cacheDeNavegacao';
import { criarChecagemEspacada } from './lib/checagemEspacada';

// Chunk de um deploy anterior sumiu do servidor (aba aberta durante a publicação):
// o Vite avisa por este evento em QUALQUER import dinâmico — inclusive os que não
// passam por um ErrorBoundary (ex.: import dentro de um onClick). Recarregar pega o
// index.html novo; a trava por janela de tempo impede loop.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForChunkError()) event.preventDefault();
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ConfirmProvider>
    </QueryClientProvider>
  </React.StrictMode>
);

// PWA auto-update: quando um service worker novo (skipWaiting/clientsClaim) assume o
// controle, a aba aberta segue rodando o JS antigo até recarregar. Aqui forçamos um
// reload único nesse momento — assim o usuário pega o deploy novo sem unregister manual.
// O guard `hadController` evita o reload na primeira instalação (claim inicial).
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  /* Trava ANTI-LOOP. A `reloading` abaixo é variável de módulo: some a cada
     recarga. E `hadController` passa a ser true depois do primeiro reload. Ou
     seja, nada impedia o segundo, o terceiro, o enésimo — bastava o
     `controllerchange` disparar de novo, o que acontece toda vez que um SW
     novo assume. Com mais de um deploy em circulação (CDN servindo versões
     diferentes entre requisições), a checagem periódica achava "versão nova" a
     cada rodada e a aba entrava em recarga perpétua.

     `sessionStorage` sobrevive à recarga na mesma aba — é o único lugar onde a
     trava tem efeito. Um auto-reload por janela de tempo, no máximo. */
  const RELOAD_AT_KEY = 'orca_sw_reload_at';
  const MIN_RELOAD_INTERVAL_MS = 5 * 60 * 1000;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;

    const last = Number(sessionStorage.getItem(RELOAD_AT_KEY) || 0);
    if (Date.now() - last < MIN_RELOAD_INTERVAL_MS) {
      // Atualização fica para a próxima navegação. Melhor servir JS de um
      // deploy atrás do que prender o usuário num ciclo de recargas.
      console.warn('[PWA] Versão nova detectada, recarga automática suprimida (proteção anti-loop).');
      return;
    }

    sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now()));
    reloading = true;
    window.location.reload();
  });
  // Limpeza única do cache legado de REST do Supabase (removido do vite.config).
  // O SW novo é NetworkOnly nessas rotas e não usa mais esse cache; apagamos as
  // entradas antigas para não deixar dado velho ocupando storage.
  if ('caches' in window) {
    caches.delete('supabase-api-cache').catch(() => {});
    // Idem o cache legado do Storage, que guardava arquivo PRIVADO (ver
    // lib/cacheDoStorage.ts). O SW novo não grava mais nele.
    caches.delete(CACHE_STORAGE_LEGADO).catch(() => {});
    // Idem o cache de navegação antigo, chaveado pela URL inteira: guardava o
    // `?token=` dos links de portal (ver lib/cacheDeNavegacao.ts). O SW novo grava
    // em outro cache, sem query.
    caches.delete(CACHE_NAVEGACAO_LEGADO).catch(() => {});
    // Arquivo de `documents`/`organization-assets` guardado quando os buckets
    // eram públicos (lib/cacheDoStorage.ts).
    void limparDoCachePublicoOsBucketsPrivados();
  }
  // Tabs abertas por muito tempo: checa atualização do SW periodicamente (e ao voltar o foco).
  navigator.serviceWorker.ready.then((reg) => {
    // Só com a aba visível e no máximo 1× a cada 5 min — ver lib/checagemEspacada.ts.
    const check = criarChecagemEspacada(() => reg.update().catch(() => {}), 5 * 60 * 1000);
    /* 30 min, não 60s. A cada checagem que encontra SW novo o controle troca e
       a aba recarrega — a cada minuto isso transforma qualquer sequência de
       deploys em recarga contínua. A checagem por `visibilitychange` abaixo já
       cobre o caso real (usuário volta para a aba depois de um tempo). */
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
  }).catch(() => {});
}
/* Carimbo do build — ver o comentário em `vite.config.ts`.
   Fica no `window` porque `scripts/publicar-producao.sh` prova a publicação
   procurando este SHA dentro do arquivo que o site entrega, e uma constante só
   usada em `console.log` some no tree-shaking. Também serve para responder
   "qual versão está no ar?" pelo console do navegador. */
declare const __BUILD_COMMIT__: string;
(window as unknown as Record<string, string>).__BUILD_COMMIT__ = __BUILD_COMMIT__;
