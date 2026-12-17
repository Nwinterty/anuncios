// Modo noturno: segue o aparelho; o botão da lua/sol troca e fica guardado neste aparelho.
// Carregado no <head> sem defer para a página já abrir na cor certa.
(function () {
  var CHAVE = 'nw_tema', raiz = document.documentElement;
  var sistema = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  function escolhido() { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } }
  function escuro() { var t = escolhido(); return t ? t === 'escuro' : !!(sistema && sistema.matches); }
  function aplicar() {
    var d = escuro();
    raiz.setAttribute('data-tema', d ? 'escuro' : 'claro');
    var b = document.getElementById('bt-tema');
    if (b) { b.textContent = d ? '☀️' : '🌙'; b.setAttribute('aria-label', d ? 'Modo claro' : 'Modo noturno'); b.title = b.getAttribute('aria-label'); }
  }
  aplicar();
  if (sistema && sistema.addEventListener) sistema.addEventListener('change', aplicar);
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('bt-tema');
    if (b) b.onclick = function () { try { localStorage.setItem(CHAVE, escuro() ? 'claro' : 'escuro'); } catch (e) {} aplicar(); };
    aplicar();
  });
})();
