// Tela dos anúncios da conta nova: Entrar → Lista → Anúncio. Servidor: backend/CONTRATO.md. Regras: logica.js.
// A senha fica só na memória desta aba (some ao fechar ou recarregar). Nada é enviado ao Mercado Livre daqui:
// "Pedir envio" só marca o pedido; "Aprovar envio" é o ok interno (igual ao ok no chat). O envio sai só quando o
// operador avisa no chat e o Mac roda `nw enviar`. Falha de envio: aviso no sininho, X no campo e "Pedir reenvio".
import { API as API_REAL } from './config.js?v=202612172200';
import {
  juntarPartes, listaFamilias, textoSituacao, validarLocal, camposIguais, textoPedido,
  resumoEnvio, textoSeloCartao, textoErro, textoFaltam, textoStatus, editavel, listaFechada, opcaoJunto, textoResultado, textoSku,
  listaSino, textoSino, gruposDaAba, textoLimite, apareceNaBusca, NOTA_OCULTO,
  duvidasAbertas, duvidasDe, listaDuvidasSino, textoTipoDuvida, textoSeloDuvidas,
} from './logica.js?v=202612172200';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = LOCAL ? '/api-teste' : API_REAL;  // teste local: backend/teste/servidor.mjs
const app = document.getElementById('app');
const $ = id => document.getElementById(id);

const h = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) if (f != null && f !== false) e.append(f.nodeType ? f : String(f));
  return e;
};
const montar = (...xs) => app.replaceChildren(...xs.flat(2).filter(x => x != null && x !== false));

function guardado(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function guardar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
const novoAparelho = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''));
const DISP = guardado('nw_aparelho') || (() => { const d = novoAparelho(); guardar('nw_aparelho', d); return d; })();

let senha = guardado('nw_senha') || '';  // como no app da Toy: fica no aparelho até tocar em Sair ou a senha vencer
const VAZIO = () => ({ dados: null, rascunhos: [], pedidos: [], avisos: [], duvidas: [], gerado_em: '' });
let estado = VAZIO();
let aberto = null;  // { familia: cartão, aba: índice, mudar, grupos: {mlb: ids dos grupos abertos} }

const quando = iso => {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
};

let tempoAviso = 0;
function avisar(texto) {
  const a = $('aviso'); a.textContent = texto; a.hidden = false;
  clearTimeout(tempoAviso); tempoAviso = setTimeout(() => { a.hidden = true; }, 4000);
}

async function post(acao, corpo = {}) {
  if (!API) throw new Error('sem_servidor');
  let j;
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ acao, senha, dispositivo: DISP, ...corpo }) });
    j = await r.json();
  } catch (e) { throw new Error('rede'); }
  if (['senha', 'bloqueado', 'vencida'].includes(j.erro)) { sair(); telaEntrar(textoErro(j.erro)); throw new Error('saiu'); }
  if (j.erro) throw new Error(j.erro);
  return j;
}

async function carregar() {
  const j = await post('listar');
  estado = { dados: juntarPartes(j.partes), rascunhos: j.rascunhos || [], pedidos: j.pedidos || [], avisos: j.avisos || [],
    duvidas: j.duvidas || [], gerado_em: j.gerado_em };
  if (aberto) {  // o cartão aberto volta com os dados novos
    const c = familias().find(x => x.mlbs[0] === aberto.familia.mlbs[0]);
    if (c) aberto.familia = c; else aberto = null;
  }
  pintarSino();
}

const familias = () => listaFamilias(estado.dados, estado.rascunhos, estado.pedidos);

function sair() { senha = ''; guardar('nw_senha', ''); try { localStorage.removeItem('nw_senha'); } catch (e) {} estado = VAZIO(); aberto = null; pintarSino(); }
$('sair').onclick = () => { sair(); telaEntrar(); };
$('voltar').onclick = () => { if (history.state && history.state.anuncio) history.back(); else telaLista(); };
window.addEventListener('popstate', () => {
  const m = document.querySelector('.modal'); if (m) { m.remove(); return; }
  if (senha && estado.dados) { aberto = null; telaLista(); }
});

function topo(titulo, { voltar = false, logado = true } = {}) {
  $('titulo').textContent = titulo; $('voltar').hidden = !voltar; $('sair').hidden = !logado; $('sino').hidden = !logado;
}

// ---------- Sininho: falhas de envio não vistas + dúvidas dos robôs sem resposta ----------
function pintarSino() {
  const n = estado.avisos.length, d = duvidasAbertas(estado.duvidas).length, b = $('sino');
  b.querySelector('.n').textContent = n + d ? String(n + d) : '';
  b.setAttribute('aria-label', textoSino(n, d));
}
$('sino').onclick = () => abrirSino();

function abrirSino() {
  const itens = listaSino(estado.avisos, estado.dados);
  const duvs = listaDuvidasSino(estado.duvidas, estado.dados);
  const fechar = () => { m.remove(); };
  const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) fechar(); } },
    h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Avisos' },
      h('h2', {}, 'Avisos'),
      !itens.length && !duvs.length && h('p', { class: 'sub' }, 'Nenhuma falha de envio e nenhuma dúvida.'),
      itens.length > 0 && h('p', { class: 'peq' }, 'Toque no aviso para abrir o anúncio. O valor continua gravado.'),
      itens.map(it => h('button', { type: 'button', class: 'aviso-sino', onclick: () => { fechar(); verAviso(it); } },
        h('span', { class: 'x', 'aria-hidden': 'true' }, '✕'),
        h('span', {}, h('b', {}, it.texto), h('span', { class: 'peq onde' }, it.onde)))),
      duvs.length > 0 && h('h3', { class: 'sino-sub' }, 'Dúvidas dos robôs'),
      duvs.map(it => it.aqui
        ? h('div', { class: 'aviso-sino' }, h('span', { class: 'q', 'aria-hidden': 'true' }, '?'),
            h('span', { class: 'cresce' }, h('b', {}, it.texto), h('span', { class: 'peq onde' }, it.onde),
              caixaResposta(it.id, () => { fechar(); abrirSino(); })))
        : h('button', { type: 'button', class: 'aviso-sino', onclick: () => { fechar(); verDuvida(it); } },
            h('span', { class: 'q', 'aria-hidden': 'true' }, '?'),
            h('span', {}, h('b', {}, it.texto), h('span', { class: 'peq onde' }, it.onde)))),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'sec', onclick: fechar }, 'Fechar'))));
  $('aviso').hidden = true;
  document.body.append(m);
}

// Toque no aviso: marca como visto (sai do sininho) e abre o anúncio na versão do campo.
async function verAviso(it) {
  estado.avisos = estado.avisos.filter(a => a.id !== it.pedido_id); pintarSino();
  try { await post('visto', { pedido_id: it.pedido_id }); } catch (x) { if (x.message === 'saiu') return; }
  const c = familias().find(f => f.mlbs.includes(it.mlb));
  if (!c) { avisar('Este anúncio não está na lista agora.'); return; }
  if (!aberto) history.pushState({ anuncio: 1 }, '');
  aberto = { familia: c, aba: c.mlbs.indexOf(it.mlb), mudar: new Set(), grupos: {}, abrirCampo: it.atributo };
  telaAnuncio(true);
}

// Toque numa dúvida do sininho: abre o anúncio na versão dela (o bloco de dúvidas fica no topo).
function verDuvida(it) {
  const c = familias().find(f => f.mlbs.includes(it.mlb));
  if (!c) { avisar('Este anúncio não está na lista agora.'); return; }
  if (!aberto) history.pushState({ anuncio: 1 }, '');
  aberto = { familia: c, aba: c.mlbs.indexOf(it.mlb), mudar: new Set(), grupos: {} };
  telaAnuncio(true);
}

// Caixa "Responder": grava a resposta; a dúvida sai do sininho e o robô lê pelo Mac (nw duvidas).
const respostasDigitadas = {};  // o texto ainda não enviado sobrevive quando a tela é remontada
function caixaResposta(id, depois) {
  const t = h('textarea', { rows: '2', maxlength: '2000', 'aria-label': 'Sua resposta', placeholder: 'Sua resposta',
    oninput: () => { respostasDigitadas[id] = t.value; } });
  t.value = respostasDigitadas[id] || '';
  const b = h('button', { type: 'button', onclick: async () => {
    const resposta = t.value.trim();
    if (!resposta) { avisar(textoErro('resposta')); return; }
    b.disabled = true;
    try { await post('responder_duvida', { id, resposta }); delete respostasDigitadas[id]; await carregar(); avisar('Resposta gravada.'); depois(); }
    catch (x) {
      b.disabled = false;
      if (x.message !== 'saiu') avisar(x.message === 'estado' ? 'Esta dúvida já foi resolvida. Toque em Atualizar.' : textoErro(x.message));
    }
  } }, 'Responder');
  return h('div', { class: 'resposta' }, t, b);
}

// Bloco "Dúvidas dos robôs" no topo do anúncio: as de todas as versões da família.
function blocoDuvidas(fam) {
  const ds = duvidasDe(fam.mlbs, estado.duvidas);
  if (!ds.length) return null;
  const varios = fam.mlbs.length > 1;
  const nome = d => {
    const a = fam.anuncios.find(x => x.mlb === d.mlb);
    const c = a && d.atributo && (a.campos || []).find(x => x.id === d.atributo);
    return [varios ? `Versão ${fam.mlbs.indexOf(d.mlb) + 1}` : null, c ? c.nome : d.atributo || null].filter(Boolean).join(' · ');
  };
  return h('div', { class: 'card duvidas' },
    h('h2', {}, 'Dúvidas dos robôs'),
    ds.map(d => h('div', { class: 'duvida' },
      h('div', {}, h('span', { class: 'selo ' + (d.tipo === 'duvida' ? 'esp' : 'falta') }, textoTipoDuvida(d.tipo)),
        ' ', h('span', { class: 'peq' }, [nome(d), quando(d.em)].filter(Boolean).join(' · '))),
      h('p', {}, d.texto),
      d.estado === 'respondida'
        ? h('p', { class: 'peq' }, 'Sua resposta: ', h('b', {}, d.resposta), ' · Esperando o robô.')
        : caixaResposta(d.id, () => telaAnuncio()))));
}

// ---------- Entrar ----------
function telaEntrar(msg = '') {
  topo('Anúncios', { logado: false });
  const campo = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'current-password', maxlength: '8', 'aria-label': 'Senha', id: 'senha' });
  const erro = h('p', { class: 'erro', role: 'alert' }, msg || (API ? '' : textoErro('sem_servidor')));
  const bt = h('button', { type: 'submit', class: 'largo' }, 'Entrar');
  const form = h('form', { class: 'entrar', onsubmit: async e => {
    e.preventDefault();
    const s = campo.value.trim();
    if (!s) { erro.textContent = 'Digite a senha.'; return; }
    bt.disabled = true; bt.textContent = 'Entrando…'; erro.textContent = '';
    senha = s;
    try { await carregar(); guardar('nw_senha', senha); telaLista(); } catch (x) {
      if (x.message === 'saiu') return;
      senha = ''; erro.textContent = textoErro(x.message); bt.disabled = false; bt.textContent = 'Entrar';
    }
  } }, h('h1', {}, 'Entrar'), h('label', { for: 'senha' }, 'Senha'), campo, erro, bt);
  montar(form);
  campo.focus();
}

// ---------- Lista ----------
function telaLista() {
  topo('Anúncios');
  window.scrollTo(0, 0);
  const cartoes = familias();
  const quantos = n => (n === 1 ? '1 mudança gravada' : `${n} mudanças gravadas`);
  montar(
    h('p', { class: 'sub' }, estado.gerado_em ? `Dados de ${quando(estado.gerado_em)}` : ''),
    !cartoes.length && h('div', { class: 'card' }, 'Nenhum anúncio ainda.'),
    cartoes.map(c => h('button', { type: 'button', class: 'cartao', onclick: () => abrir(c) },
      h('img', { class: 'foto', src: c.foto || '', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }),
      h('span', { class: 'info' },
        h('span', { class: 'tit' }, c.titulo || c.mlbs[0]),
        h('span', { class: 'meta' },  // uma linha: o mais importante primeiro (falha, o que falta)
          c.falhas > 0 && h('span', { class: 'selo falta' }, '✕ ' + (c.falhas === 1 ? '1 falha' : `${c.falhas} falhas`)),
          textoSeloDuvidas(duvidasAbertas(duvidasDe(c.mlbs, estado.duvidas)).length) &&
            h('span', { class: 'selo esp' }, textoSeloDuvidas(duvidasAbertas(duvidasDe(c.mlbs, estado.duvidas)).length)),
          h('span', { class: 'selo ' + (c.incompleto || c.faltam ? 'falta' : 'ok') }, textoFaltam(c)),
          h('span', { class: 'resto' }, [  // o resto em texto simples; o que não cabe termina em "…"
            c.status !== 'active' && textoStatus(c.status), c.mlbs.length > 1 && `${c.mlbs.length} versões`,
            c.pedidos > 0 && textoSeloCartao(c), c.gravados > 0 && quantos(c.gravados),
          ].filter(Boolean).join(' · ')))))),
    h('button', { type: 'button', class: 'sec largo', onclick: atualizar }, 'Atualizar'),
  );
}

async function atualizar() {
  try { await carregar(); aberto ? telaAnuncio() : telaLista(); avisar('Atualizado.'); }
  catch (x) { if (x.message !== 'saiu') avisar(textoErro(x.message)); }
}

function abrir(c) {
  aberto = { familia: c, aba: 0, mudar: new Set(), grupos: {} };
  history.pushState({ anuncio: 1 }, '');
  telaAnuncio(true);
}

// Faz a ação em cada versão, uma de cada vez, e segue mesmo se uma falhar (cada versão é separada no servidor).
async function emVersoes(fam, alvos, fazer) {
  const feitos = [], falhas = [];
  for (const x of alvos) {
    const nome = `Versão ${fam.mlbs.indexOf(x.mlb) + 1}`;
    try { await fazer(x); feitos.push(nome); } catch (e) {
      if (e.message === 'saiu') return null;
      falhas.push({ nome, erro: e.message });
    }
  }
  try { await carregar(); } catch (e) { if (e.message === 'saiu') return null; }
  return { feitos, falhas };
}

// ---------- Anúncio ----------
function telaAnuncio(doTopo = false) {
  const y = window.scrollY;
  const fam = aberto.familia, varios = fam.anuncios.length > 1;
  const a = fam.anuncios[Math.min(aberto.aba, fam.anuncios.length - 1)];
  const iguais = camposIguais(fam.anuncios);
  const grupos = gruposDaAba(a, estado.rascunhos, estado.pedidos);
  const total = grupos.reduce((n, g) => n + g.campos.length, 0);
  // abertos de cada versão: na 1ª vez, os que a lógica abre (Faltam e o grupo com falha); depois, o que a pessoa tocou
  const abertos = aberto.grupos[a.mlb] || (aberto.grupos[a.mlb] = new Set(grupos.filter(g => g.aberto).map(g => g.id)));
  if (aberto.abrirCampo) {  // veio do sininho: abre o grupo do campo que falhou
    const g = grupos.find(x => x.campos.some(c => c.id === aberto.abrirCampo));
    if (g) abertos.add(g.id);
    aberto.abrirCampo = null;
  }
  const sku = textoSku(a);
  const msgTopo = aberto.msgTopo; aberto.msgTopo = null;  // mensagem aparece uma vez
  topo('Anúncio', { voltar: true });
  montar(
    msgTopo && h('p', { class: 'card erro', role: 'alert' }, msgTopo),
    blocoDuvidas(fam),
    barraEnvio(fam),
    pedidosEsperando(fam),
    varios && h('div', { class: 'abas', role: 'tablist' }, fam.anuncios.map((x, i) =>
      h('button', { type: 'button', role: 'tab', class: 'aba' + (i === aberto.aba ? ' on' : ''), 'aria-selected': String(i === aberto.aba),
        onclick: () => { aberto.aba = i; telaAnuncio(true); } }, `Versão ${i + 1}`))),
    h('div', { class: 'cabeca' },
      h('img', { class: 'foto grande', src: a.foto || '', alt: '', referrerpolicy: 'no-referrer' }),
      h('div', {}, h('b', {}, a.titulo || a.mlb), h('div', { class: 'peq' }, a.mlb + (a.status !== 'active' ? ' · ' + textoStatus(a.status) : '')),
        sku && h('div', { class: 'peq' }, 'SKU: ', h('b', {}, sku.sku)))),
    sku && sku.aviso && h('p', { class: 'nota' }, sku.aviso),
    a.faltam_incompleto && h('p', { class: 'nota' }, 'A contagem pode estar incompleta: uma leitura do Mercado Livre falhou.'),
    !total && h('p', { class: 'sub' }, 'Nada para mostrar aqui.'),
    total > 0 && grupos.map(g => grupoCampos(fam, a, g, varios, iguais, abertos)),
  );
  window.scrollTo(0, doTopo ? 0 : y);
}

// Grupo da tela do anúncio: o título (com a contagem) abre e fecha a lista.
function grupoCampos(fam, a, g, varios, iguais, abertos) {
  const abre = abertos.has(g.id), lista = 'g-' + g.id;
  return h('section', { class: 'grupo' + (abre ? ' on' : '') },
    h('button', { type: 'button', class: 'grupo-bt', 'aria-expanded': String(abre), 'aria-controls': lista,
      onclick: () => { if (abre) abertos.delete(g.id); else abertos.add(g.id); telaAnuncio(); } },
      h('span', { class: 'seta-g', 'aria-hidden': 'true' }, abre ? '▾' : '▸'),
      h('span', { class: 'nome-g' }, g.titulo),
      h('span', { class: 'n-g' + (g.id === 'faltam' && g.campos.length ? ' falta' : '') }, String(g.campos.length))),
    abre && h('div', { id: lista },
      !g.campos.length && h('p', { class: 'sub vazio-g' }, 'Nenhum campo aqui.'),
      g.campos.map(c => cartaoCampo(fam, a, c, varios && iguais.has(c.id)))));
}

function barraEnvio(fam) {
  const porVersao = fam.anuncios.map((a, i) => ({ a, i, itens: resumoEnvio(a, estado.rascunhos, estado.pedidos) })).filter(x => x.itens.length);
  const n = porVersao.reduce((s, x) => s + x.itens.length, 0);
  if (!n) return null;
  return h('div', { class: 'card barra-envio' },
    h('p', {}, n === 1 ? '1 mudança gravada, ainda não pedida.' : `${n} mudanças gravadas, ainda não pedidas.`),
    h('button', { type: 'button', class: 'largo', onclick: () => confirmarEnvio(fam, porVersao) }, 'Pedir envio'));
}

function nomeCampo(fam, mlb, id) {
  const a = fam.anuncios.find(x => x.mlb === mlb), c = a && a.campos.find(x => x.id === id);
  return c ? c.nome : id;
}

// Pedidos ainda não enviados: "Aprovar envio" (confirma antes) e "Cancelar". O aprovado espera o aviso no chat.
function pedidosEsperando(fam) {
  const ps = estado.pedidos.filter(p => (p.estado === 'pedido' || p.estado === 'aprovado') && fam.mlbs.includes(p.mlb));
  if (!ps.length) return null;
  const versao = mlb => (fam.anuncios.length > 1 ? `Versão ${fam.mlbs.indexOf(mlb) + 1}: ` : '');
  const falta = ps.some(p => p.estado === 'pedido');
  return h('div', { class: 'card' },
    h('b', { class: 'estado esp' }, falta ? 'Esperando o seu ok' : 'Aprovado. Avise no chat para eu enviar.'),
    ps.map(p => h('div', { class: 'linha-pedido' },
      h('span', {}, versao(p.mlb), h('b', {}, nomeCampo(fam, p.mlb, p.atributo)), ': ', p.valor,
        p.estado === 'aprovado' && h('span', { class: 'peq aprovado' }, ' · Aprovado')),
      h('span', { class: 'bts' },
        p.estado === 'pedido' && h('button', { type: 'button', onclick: () => confirmarAprovar(fam, p) }, 'Aprovar envio'),
        h('button', { type: 'button', class: 'sec', onclick: () => cancelar(p) }, 'Cancelar')))));
}

function confirmarAprovar(fam, p) {
  const fechar = () => { m.remove(); };
  const bt = h('button', { type: 'button' }, 'Aprovar');
  bt.onclick = async () => {
    bt.disabled = true; bt.textContent = 'Aprovando…';
    try { await post('aprovar', { pedido_id: p.id }); } catch (x) {
      fechar(); if (x.message === 'saiu') return;
      aberto.msgTopo = textoErro(x.message);
      try { await carregar(); } catch (z) { if (z.message === 'saiu') return; }
      telaAnuncio(true); return;
    }
    fechar();
    try { await carregar(); } catch (z) { if (z.message === 'saiu') return; }
    telaAnuncio(); avisar('Aprovado. Avise no chat para eu enviar.');
  };
  const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) fechar(); } },
    h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Aprovar envio' },
      h('h2', {}, 'Aprovar este envio?'),
      fam.anuncios.length > 1 && h('b', {}, `Versão ${fam.mlbs.indexOf(p.mlb) + 1}`),
      h('div', { class: 'mudanca' }, h('b', {}, nomeCampo(fam, p.mlb, p.atributo)), h('div', {},
        h('span', { class: 'seta' }, p.base || 'vazio'), ' → ', h('b', {}, p.valor))),
      h('p', { class: 'nota' }, 'Nada sai agora. Depois de aprovar, avise no chat: eu envio ao Mercado Livre.'),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'sec', onclick: fechar }, 'Voltar'), bt)));
  $('aviso').hidden = true;
  document.body.append(m);
  bt.focus();
}

async function reenviar(c) {
  try { await post('reenviar', { pedido_id: c.pedido.id }); await carregar(); telaAnuncio(); avisar('Reenvio pedido. Falta aprovar.'); }
  catch (x) {
    if (x.message === 'saiu') return;
    aberto.msgTopo = textoErro(x.message);
    try { await carregar(); } catch (z) { if (z.message === 'saiu') return; }
    telaAnuncio(true);
  }
}

function confirmarEnvio(fam, porVersao) {
  const varios = fam.anuncios.length > 1;
  const fechar = () => { m.remove(); };
  const bt = h('button', { type: 'button' }, 'Pedir envio');
  bt.onclick = async () => {
    bt.disabled = true; bt.textContent = 'Pedindo…';
    const r = await emVersoes(fam, porVersao.map(x => x.a), x => post('pedir_envio', { mlb: x.mlb }));  // um pedido por anúncio
    fechar();
    if (!r) return;
    // a tela volta com os dados novos: a barra só oferece o que ainda falta pedir
    if (r.falhas.length) aberto.msgTopo = textoResultado({ ok: 'Pedido feito', falhou: 'não foi pedida' }, r.feitos, r.falhas);
    telaAnuncio(true);
    if (!r.falhas.length) avisar('Pedido feito. Falta aprovar.');
  };
  const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) fechar(); } },
    h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Pedir envio' },
      h('h2', {}, 'Vai mudar no Mercado Livre'),
      porVersao.map(x => [
        varios && h('b', {}, `Versão ${x.i + 1}`),
        x.itens.map(it => h('div', { class: 'mudanca' }, h('b', {}, it.nome), h('div', {},
          h('span', { class: 'seta' }, it.antes || 'vazio'), ' → ', h('b', {}, it.depois)))),
      ]),
      varios && porVersao.length > 1 && h('p', { class: 'peq' }, 'Cada versão é mudada separada no Mercado Livre.'),
      h('p', { class: 'nota' }, 'Nada sai agora. Depois você aprova aqui ou no chat.'),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'sec', onclick: fechar }, 'Voltar'), bt)));
  $('aviso').hidden = true;  // o aviso não pode cobrir os botões da janela
  document.body.append(m);
  bt.focus();
}

async function cancelar(p) {
  try { await post('cancelar_pedido', { pedido_id: p.id }); await carregar(); telaAnuncio(); avisar('Pedido cancelado. O valor continua gravado.'); }
  catch (x) {
    if (x.message === 'saiu') return;
    aberto.msgTopo = textoErro(x.message);  // estado: já foi enviado ou recusado
    try { await carregar(); } catch (z) { if (z.message === 'saiu') return; }
    telaAnuncio(true);
  }
}

function classeSituacao(s) { return s === 'preenchido' ? 'selo ok' : s === 'so_leitura' ? 'selo' : 'selo falta'; }

function cartaoCampo(fam, a, c, igual) {
  const pode = editavel(c), emPedido = c.estadoRascunho === 'pedido';
  const id = 'v-' + a.mlb + '-' + c.id;
  const chave = a.mlb + ':' + c.id;
  const fechado = pode && c.situacao === 'preenchido' && !c.estadoRascunho && !aberto.mudar.has(chave);
  const prio = c.prioridade || {};
  // o grupo já diz a situação; o selo fica só para o obrigatório (no grupo Faltam)
  const partes = [
    h('div', { class: 'topo-campo' }, h('h3', {}, c.falhou && h('span', { class: 'x', 'aria-label': 'Falha de envio' }, '✕ '), c.nome),
      c.situacao === 'obrigatorio_vazio' && h('span', { class: classeSituacao(c.situacao) }, textoSituacao(c.situacao)),
      apareceNaBusca(c) && h('span', { class: 'selo busca' }, 'Aparece na busca')),
    h('div', { class: 'hoje' + (fechado ? ' com-bt' : '') }, h('span', { class: 'hoje-v' }, 'Hoje: ', c.valor_hoje ? h('b', {}, c.valor_hoje) : h('span', { class: 'sub' }, 'vazio')),
      fechado && h('button', { type: 'button', class: 'sec mudar', onclick: () => { aberto.mudar.add(chave); telaAnuncio(); } }, 'Mudar')),
    c.explicacao && h('p', { class: 'expl sub' }, c.explicacao),
    c.nota && h('p', { class: 'nota' }, c.nota),
    prio.nota && prio.nota !== c.nota && h('p', { class: 'peq' }, prio.nota),
    c.oculto && !c.so_ver && h('p', { class: 'peq' }, NOTA_OCULTO),
    (fechado || !pode) && prio.limite_util && h('p', { class: 'peq' }, textoLimite(c)),
  ];
  if (c.pedido && !['pedido', 'aprovado', 'cancelado'].includes(c.pedido.estado)) {
    const cls = c.pedido.estado === 'enviado' ? 'ok' : 'ruim';
    partes.push(h('p', { class: 'estado ' + cls }, 'Último envio: ' + textoPedido(c.pedido)));
    if (c.reenvio) partes.push(h('button', { type: 'button', class: 'largo reenvio', onclick: () => reenviar(c) }, 'Pedir reenvio'));
  }
  const cls = 'card campo' + (c.falhou ? ' falhou' : '');
  if (!pode) {
    if (c.tipo === 'picture_id' && c.situacao !== 'so_leitura') partes.push(h('p', { class: 'peq' }, 'É uma foto. Não dá para mudar aqui.'));
    if (c.so_ver) partes.push(h('p', { class: 'peq' }, 'O SKU não muda por aqui.'));
    return h('div', { class: cls }, partes);
  }
  if (fechado) return h('div', { class: cls }, partes);  // já preenchido: só abre se quiser mudar ("Mudar")
  const msg = aberto.msgCampo && aberto.msgCampo.chave === chave ? aberto.msgCampo : null;
  if (msg) aberto.msgCampo = null;  // mensagem aparece uma vez
  const desejado = msg ? msg.valor : c.desejado;  // depois de uma falha, o que foi digitado continua na caixa
  let caixa;
  if (listaFechada(c)) {
    caixa = h('select', { id, disabled: emPedido },
      h('option', { value: '' }, 'Escolha…'),
      c.aceitos.map(v => h('option', { value: v, selected: v === desejado }, v)));
  } else {
    const lista = c.aceitos && c.aceitos.length ? 'l-' + id : null;
    caixa = h('input', { id, type: 'text', value: desejado || '', list: lista, disabled: emPedido, autocomplete: 'off',
      inputmode: c.tipo === 'number' ? 'decimal' : null });
    if (lista) partes.push(h('datalist', { id: lista }, c.aceitos.map(v => h('option', { value: v }))));
  }
  const limites = [];
  if (textoLimite(c)) limites.push(textoLimite(c));
  if (c.unidades && c.unidades.length) limites.push('Medidas: ' + c.unidades.join(', ') + '.');
  if (!listaFechada(c) && c.aceitos && c.aceitos.length) limites.push('Toque na caixa para ver sugestões.');
  partes.push(h('label', { for: id }, 'Valor que você quer'), caixa, limites.length > 0 && h('p', { class: 'peq' }, limites.join(' ')));

  const junto = opcaoJunto(fam.anuncios, estado.rascunhos, c.id, igual);  // sempre começa desmarcada
  const juntoCx = junto.mostrar ? h('input', { type: 'checkbox', checked: junto.marcado, disabled: !junto.pode }) : null;
  if (junto.mostrar) partes.push(h('div', { class: 'junto' },
    h('label', { class: 'chk' }, juntoCx, `Gravar igual nas ${fam.anuncios.length} versões`),
    h('p', { class: 'peq' }, junto.pode ? 'Sem marcar, grava só nesta versão.'
      : 'Uma versão já está esperando o seu ok. Aqui grava só nesta.')));

  const est = c.estadoRascunho === 'gravado' && c.falhou ? ['ok', 'O valor continua gravado.']
    : c.estadoRascunho === 'gravado' ? ['ok', c.por === 'claude' ? 'Gravado pelo Claude. Falta pedir envio.' : 'Gravado. Falta pedir envio.']
    : c.estadoRascunho === 'pedido' ? ['esp', c.pedido && c.pedido.estado === 'aprovado' ? 'Aprovado. Avise no chat para eu enviar.' : 'Esperando o seu ok']
    : c.estadoRascunho === 'proposta' ? ['esp', 'Sugestão nossa. Ainda não gravada.'] : null;
  if (est) partes.push(h('p', { class: 'estado ' + est[0] }, est[1]));
  if (c.mudou) partes.push(h('p', { class: 'estado ruim' }, 'O valor no Mercado Livre mudou depois de gravar. Confira.'));
  const erro = h('p', { class: 'erro', role: 'alert' }, msg ? msg.texto : '');
  const bt = h('button', { type: 'button', class: 'largo', disabled: emPedido }, 'Gravar');
  bt.onclick = async () => {
    const valor = caixa.value.trim(), msg = validarLocal(c, valor);
    if (msg) { erro.textContent = msg; return; }
    erro.textContent = ''; bt.disabled = true; bt.textContent = 'Gravando…';
    const alvos = juntoCx && juntoCx.checked ? fam.anuncios : [a];
    const r = await emVersoes(fam, alvos, x => {  // um rascunho por anúncio
      const cx = x.campos.find(k => k.id === c.id);
      return post('gravar', { mlb: x.mlb, atributo: c.id, valor, base: (cx && cx.valor_hoje) || '' });
    });
    if (!r) return;
    const texto = textoResultado({ ok: 'Gravado', falhou: 'não gravou' }, r.feitos, r.falhas);
    if (r.falhas.length) aberto.msgCampo = { chave, texto, valor };  // o aviso fica no próprio campo, que volta com os dados novos
    telaAnuncio();
    if (!r.falhas.length) avisar(texto);
  };
  partes.push(erro, !emPedido && bt);  // em pedido: só aprovar ou cancelar (no quadro do topo)
  return h('div', { class: cls }, partes);
}

// Senha guardada: entra direto; se ela venceu ou mudou, o post() já leva de volta a "Entrar" com o motivo.
if (senha) carregar().then(telaLista).catch(x => { if (x.message !== 'saiu') { senha = ''; telaEntrar(textoErro(x.message)); } });
else telaEntrar();
