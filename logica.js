// Regras puras da tela dos anúncios (sem página, sem rede). Testes: logica.test.mjs.
// Dados publicados: {anuncios:[{mlb, titulo, foto, status, familia, sku, sku_trocar, campos, faltam, faltam_incompleto}]}
// (nw/montar.py). Fase 2: todos os campos da categoria, sem filtro; cada versão (MLB) com os próprios valores.
// Fase 3: a tela do anúncio em 4 grupos (gruposDaAba), cada grupo na ordem da prioridade de indexação
// (campo.prioridade, de nw/prioridade.json; sem ela, a ordem de sempre).

const FALTA = ['vazio', 'obrigatorio_vazio'];
const ORDEM = { obrigatorio_vazio: 0, vazio: 1, preenchido: 2, so_leitura: 3 };
const FECHADOS = ['list', 'boolean'];  // string e number têm só sugestões: aceitam valor novo
// Estados de pedido que viram aviso no sininho, X no campo e "Pedir reenvio" (mesma lista do Code.gs).
export const FALHAS = ['recusado', 'enviado_nao_confere', 'mudou_no_ml', 'falha'];

// Último pedido de cada MLB + atributo (é ele que diz se o campo está com X).
function ultimos(pedidos) {
  const m = new Map();
  for (const p of pedidos || []) m.set(p.mlb + ':' + p.atributo, p);
  return [...m.values()];
}

export function juntarPartes(partes) {
  if (!partes || !partes.length) return { anuncios: [] };
  let d;
  try { d = JSON.parse(partes.join('')); } catch (e) { throw new Error('dados'); }
  if (!d || !Array.isArray(d.anuncios)) throw new Error('dados');
  return d;
}

// Campo vazio que dá para mudar (mesma regra de nw/montar.py falta).
const faltando = c => editavel(c) && FALTA.includes(c.situacao);

// Um cartão por família (ordem em que aparecem). Faltam = campos que faltam, sem contar 2 vezes o mesmo campo.
// falhas = campos cujo último envio falhou (X no cartão).
export function listaFamilias(dados, rascunhos, pedidos) {
  const cartoes = [], porFam = {};
  for (const a of (dados && dados.anuncios) || []) {
    let c = a.familia != null ? porFam[a.familia] : null;
    if (!c) {
      c = { familia: a.familia ?? null, titulo: a.titulo, foto: a.foto, status: a.status, mlbs: [], anuncios: [],
        faltam: 0, incompleto: false, gravados: 0, pedidos: 0, aprovados: 0, falhas: 0, _ids: new Set() };
      cartoes.push(c);
      if (a.familia != null) porFam[a.familia] = c;
    }
    c.mlbs.push(a.mlb); c.anuncios.push(a);
    if (a.faltam_incompleto) c.incompleto = true;
    if (a.status !== 'active') c.status = a.status;  // pausado em um da família aparece no cartão
    for (const x of a.campos || []) if (faltando(x)) c._ids.add(x.id);
  }
  for (const c of cartoes) {
    c.faltam = c._ids.size; delete c._ids;
    for (const r of rascunhos || []) {
      if (!c.mlbs.includes(r.mlb)) continue;
      if (r.estado === 'pedido') c.pedidos++; else c.gravados++;
    }
    c.aprovados = ultimos(pedidos).filter(p => c.mlbs.includes(p.mlb) && p.estado === 'aprovado').length;
    c.falhas = ultimos(pedidos).filter(p => c.mlbs.includes(p.mlb) && FALHAS.includes(p.estado)).length;
  }
  return cartoes;
}

export function textoFaltam(cartao) {
  if (cartao.incompleto) return 'Faltam ? campos';
  if (!cartao.faltam) return 'Tudo completo';
  return cartao.faltam === 1 ? 'Falta 1 campo' : `Faltam ${cartao.faltam} campos`;
}

export function textoStatus(s) {
  return { active: 'Ativo', paused: 'Pausado', closed: 'Encerrado', under_review: 'Em revisão', inactive: 'Inativo' }[s] || s || '';
}

const rascunhoDe = (rascunhos, mlb, id) => (rascunhos || []).find(r => r.mlb === mlb && r.atributo === id);

// Rascunho de um campo que não veio nos dados publicados (ex.: oculto gravado pelo Claude com `nw gravar`):
// vira um campo para a pessoa ver o que vai ser pedido. Hoje = o valor do ML quando gravou (base).
function campoDoRascunho(r) {
  const base = r.base == null || r.base === '' ? null : String(r.base);
  return { id: r.atributo, nome: r.atributo, valor_hoje: base, situacao: base == null ? 'vazio' : 'preenchido',
    tipo: null, aceitos: [], ids_aceitos: {}, max: null, unidades: [], proposta: null, nota: null,
    explicacao: 'Este campo ainda não aparece na lista da página. Ele aparece completo na próxima atualização.',
    foraDaLista: true };
}

// Campos de uma aba (um anúncio): todos, os que faltam (os que contam em "Faltam") primeiro.
// falhou = o último envio do campo falhou (X); reenvio = dá para "Pedir reenvio" do mesmo valor
// (o valor gravado não mudou depois da falha e não está esperando o ok).
// Rascunho de campo que não está nos dados publicados também aparece (nunca vai a "Pedir envio" sem ser visto).
export function camposDaAba(anuncio, rascunhos, pedidos) {
  const saida = [];
  const ids = new Set((anuncio.campos || []).map(c => c.id));
  const extras = (rascunhos || []).filter(r => r.mlb === anuncio.mlb && !ids.has(r.atributo))
    .filter((r, i, l) => l.findIndex(x => x.atributo === r.atributo) === i).map(campoDoRascunho);
  for (const c of [...(anuncio.campos || []), ...extras]) {
    const r = rascunhoDe(rascunhos, anuncio.mlb, c.id);
    const meus = (pedidos || []).filter(p => p.mlb === anuncio.mlb && p.atributo === c.id);
    const ult = meus.length ? meus[meus.length - 1] : null;
    const falhou = !!ult && FALHAS.includes(ult.estado);
    saida.push({
      ...c,
      desejado: r ? r.valor : (c.proposta ?? ''),
      estadoRascunho: r ? (r.estado === 'pedido' ? 'pedido' : 'gravado') : (c.proposta != null ? 'proposta' : ''),
      por: r ? r.por || '' : '',
      mudou: !!r && !c.foraDaLista && String(r.base ?? '') !== String(c.valor_hoje ?? ''),
      pedido: ult,
      falhou,
      reenvio: falhou && (!r || (r.estado !== 'pedido' && r.valor === ult.valor)),
    });
  }
  const chave = c => (faltando(c) ? 0 : 10) + (ORDEM[c.situacao] ?? 9);
  return saida.map((c, i) => [c, i]).sort((x, y) => chave(x[0]) - chave(y[0]) || x[1] - y[1]).map(x => x[0]);
}

// ---------- Fase 3: grupos da tela do anúncio ----------
export const GRUPOS = [
  { id: 'faltam', titulo: 'Faltam' },
  { id: 'sugestao', titulo: 'Preenchidos com sugestão de mudança' },
  { id: 'preenchidos', titulo: 'Preenchidos' },
  { id: 'so_ver', titulo: 'O Mercado Livre não deixa mudar' },
];

export const NOTA_OCULTO = 'Não aparece no formulário do Mercado Livre. Depois de preenchido, aparece na ficha do produto, no começo.';

// Campo já saído de camposDaAba (tem desejado e estadoRascunho). Sugestão = proposta nossa ou rascunho
// (gravado ou em pedido) com valor diferente do de hoje num campo preenchido.
export function grupoDoCampo(c) {
  if (!editavel(c)) return 'so_ver';
  if (faltando(c)) return 'faltam';
  const sugere = !!c.estadoRascunho && String(c.desejado ?? '').trim() !== ''
    && String(c.desejado ?? '') !== String(c.valor_hoje ?? '');
  return sugere ? 'sugestao' : 'preenchidos';
}

const ordemDe = c => {
  const o = c.prioridade && c.prioridade.ordem;
  return Number.isInteger(o) ? o : Infinity;
};

// Ordem da prioridade de indexação; sem ordem vai depois; empate fica na ordem de entrada. Não mexe na lista.
export function ordenarPorPrioridade(campos) {
  return (campos || []).map((c, i) => [c, i]).sort((x, y) => (ordemDe(x[0]) - ordemDe(y[0])) || x[1] - y[1]).map(x => x[0]);
}

// Os 4 grupos, sempre nesta ordem (grupo vazio também vem, com 0). Começa aberto: "Faltam" e o grupo que
// tem campo cujo último envio falhou (X).
export function gruposDaAba(anuncio, rascunhos, pedidos) {
  const campos = camposDaAba(anuncio, rascunhos, pedidos);
  return GRUPOS.map(g => {
    const meus = ordenarPorPrioridade(campos.filter(c => grupoDoCampo(c) === g.id));
    return { ...g, aberto: g.id === 'faltam' || meus.some(c => c.falhou), campos: meus };
  });
}

export const apareceNaBusca = c => !!(c && c.prioridade && c.prioridade.indexa === 'sim');

// Linha do tamanho: letras que contam na busca (prioridade.limite_util) ao lado do máximo do Mercado Livre.
export function textoLimite(c) {
  const util = c.prioridade && Number.isInteger(c.prioridade.limite_util) ? c.prioridade.limite_util : null;
  const max = c.max && !listaFechada(c) ? c.max : null;
  if (util && max) return `Até ${util} letras contam na busca. O Mercado Livre aceita até ${max}.`;
  if (util) return `Até ${util} letras contam na busca.`;
  if (max) return `Até ${max} letras.`;
  return null;
}

export function textoSituacao(s) {
  return { obrigatorio_vazio: 'Falta (obrigatório)', vazio: 'Falta', preenchido: 'Preenchido', so_leitura: 'O Mercado Livre não deixa mudar' }[s] || s;
}

export const editavel = c => c.situacao !== 'so_leitura' && c.tipo !== 'picture_id' && !c.so_ver;
// Valores aceitos (DOC_ML.md, "Valores aceitos"): list e boolean com valores = só a lista; o resto deixa escrever.
export const listaFechada = c => FECHADOS.includes(c.tipo) && (c.aceitos || []).length > 0;

const NUM = /^-?\d+(?:[.,]\d+)?$/;

// Mesmas regras do envio (nw/envio.py validar), só para avisar antes de gravar. null = pode gravar.
export function validarLocal(c, valor) {
  const v = String(valor ?? '').trim();
  if (c.situacao === 'so_leitura') return 'O Mercado Livre não deixa mudar este campo.';
  if (c.so_ver) return 'O SKU não muda por aqui.';
  if (c.tipo === 'picture_id') return 'Este campo é uma foto. Não dá para mudar aqui.';
  if (!v) return 'Escreva um valor.';
  if (c.max && v.length > c.max) return `Muito longo. Até ${c.max} letras.`;
  if (listaFechada(c) && !c.aceitos.includes(v)) return 'Este valor não está na lista do Mercado Livre.';
  if (c.tipo === 'number' && !NUM.test(v)) return 'Escreva só o número.';
  if (c.tipo === 'number_unit') {
    const m = v.match(/^(-?\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return 'Comece com o número. Exemplo: 10 cm';
    if (!m[2]) return 'Falta a medida. Exemplo: 10 ' + ((c.unidades || [])[0] || 'cm');
    if ((c.unidades || []).length && !c.unidades.includes(m[2])) return 'Medida não aceita. Use: ' + c.unidades.join(', ');
  }
  return null;
}

// Campos que existem nos anúncios da família com o mesmo valor hoje (vazio conta) e que dá para mudar.
export function camposIguais(anuncios) {
  if (!anuncios || anuncios.length < 2) return new Set();
  const mapas = anuncios.map(a => new Map((a.campos || []).map(c => [c.id, c])));
  const iguais = new Set();
  for (const [id, c] of mapas[0]) {
    if (!editavel(c)) continue;
    if (mapas.every(m => m.has(id) && editavel(m.get(id)) && (m.get(id).valor_hoje ?? null) === (c.valor_hoje ?? null))) iguais.add(id);
  }
  return iguais;
}

export function textoPedido(p) {
  if (p.estado === 'recusado') {
    if (!p.mensagem) return 'Recusado';
    // recusa do ML já vem como linha curta ("O Mercado Livre não aceitou: ..."); o texto técnico fica só no registro
    return p.mensagem.startsWith('O Mercado Livre não aceitou') ? p.mensagem : 'Recusado: ' + p.mensagem;
  }
  if (p.estado === 'enviado_nao_confere') return p.depois ? 'Enviado, mas o Mercado Livre mostra: ' + p.depois : 'Enviado, mas não deu para conferir no Mercado Livre';
  if (p.estado === 'falha') return 'Falha de envio: ' + (p.mensagem || 'sem motivo');
  return { pedido: 'Esperando o seu ok', aprovado: 'Aprovado. Avise no chat para eu enviar.', enviado: 'Enviado',
    mudou_no_ml: 'Mudou no Mercado Livre', cancelado: 'Cancelado' }[p.estado] || p.estado;
}

// Linha do sininho: "Falha de envio: <motivo>" (o motivo é a linha curta que o Mac mandou).
export function textoAviso(p) {
  if (p.estado === 'enviado_nao_confere') return 'Falha de envio: ' + textoPedido(p);
  if (p.estado === 'mudou_no_ml' && !p.mensagem) return 'Falha de envio: Mudou no Mercado Livre';
  return 'Falha de envio: ' + (p.mensagem || 'sem motivo');
}

// Avisos do sininho com onde foi: título do cartão, a versão (quando a família tem várias) e o nome do campo.
export function listaSino(avisos, dados) {
  const fams = listaFamilias(dados, []);
  return (avisos || []).map(p => {
    const fam = fams.find(f => f.mlbs.includes(p.mlb));
    const a = fam && fam.anuncios.find(x => x.mlb === p.mlb);
    const c = a && (a.campos || []).find(x => x.id === p.atributo);
    const onde = fam
      ? [fam.titulo || p.mlb, fam.mlbs.length > 1 ? `Versão ${fam.mlbs.indexOf(p.mlb) + 1}` : null, c ? c.nome : p.atributo]
      : [p.mlb, p.atributo];
    return { pedido_id: p.id, mlb: p.mlb, texto: textoAviso(p), onde: onde.filter(Boolean).join(' · ') };
  });
}

export function textoSino(n, d = 0) {
  const f = n ? (n === 1 ? '1 falha de envio' : `${n} falhas de envio`) : '';
  const q = d ? (d === 1 ? '1 dúvida dos robôs' : `${d} dúvidas dos robôs`) : '';
  if (!f && !q) return 'Avisos: nenhuma falha';
  return 'Avisos: ' + [f, q].filter(Boolean).join(' e ');
}

// ---------- Dúvidas dos robôs (fase 4): estado '' = aberta (no sininho), 'respondida' = esperando o robô ----------
export const duvidasAbertas = duvidas => (duvidas || []).filter(d => d.estado === '');

export const duvidasDe = (mlbs, duvidas) => (duvidas || []).filter(d => d.estado !== 'resolvida' && mlbs.includes(d.mlb));

export function textoTipoDuvida(t) { return { erro: 'Erro', problema: 'Problema' }[t] || 'Dúvida'; }

export function textoSeloDuvidas(n) { return !n ? '' : n === 1 ? '? 1 dúvida' : `? ${n} dúvidas`; }

export function listaDuvidasSino(duvidas, dados) {
  const fams = listaFamilias(dados, []);
  return duvidasAbertas(duvidas).map(d => {
    let onde = 'Geral', aqui = d.mlb === 'geral';
    if (d.mlb !== 'geral') {
      const fam = fams.find(f => f.mlbs.includes(d.mlb));
      if (!fam) aqui = true;  // anúncio fora da lista (novo ou número errado): responde na própria janela
      const a = fam && fam.anuncios.find(x => x.mlb === d.mlb);
      const c = a && d.atributo && (a.campos || []).find(x => x.id === d.atributo);
      onde = (fam ? [fam.titulo || d.mlb, fam.mlbs.length > 1 ? `Versão ${fam.mlbs.indexOf(d.mlb) + 1}` : null, c ? c.nome : d.atributo]
        : [d.mlb, d.atributo]).filter(Boolean).join(' · ');
    }
    return { id: d.id, mlb: d.mlb, atributo: d.atributo, texto: textoTipoDuvida(d.tipo) + ': ' + d.texto, onde, aqui };
  });
}

// O que vai no pedido de envio de um anúncio: rascunhos gravados (não os já pedidos), antes → depois.
export function textoSeloCartao(c) {
  if (!c.pedidos) return '';
  return c.aprovados >= c.pedidos ? 'Aprovado: avise no chat' : 'Esperando o seu ok';
}

// Rascunho cujo último pedido falhou fica de fora: o caminho dele é "Pedir reenvio" (a base nova), não "Pedir envio".
export function resumoEnvio(anuncio, rascunhos, pedidos) {
  const nomes = new Map((anuncio.campos || []).map(c => [c.id, c]));
  const falhou = new Set(ultimos(pedidos).filter(p => FALHAS.includes(p.estado)).map(p => p.mlb + ':' + p.atributo));
  return (rascunhos || []).filter(r => r.mlb === anuncio.mlb && r.estado !== 'pedido' && !falhou.has(r.mlb + ':' + r.atributo)).map(r => {
    const c = nomes.get(r.atributo);
    return { atributo: r.atributo, nome: c ? c.nome : r.atributo, antes: c ? c.valor_hoje ?? '' : r.base ?? '', depois: r.valor };
  });
}

export function textoErro(codigo) {
  return {
    senha: 'Senha errada.',
    bloqueado: 'Este aparelho está bloqueado. Peça para liberar no chat.',
    vencida: 'A senha venceu. Peça uma nova no chat.',
    em_pedido: 'Este campo já está esperando o seu ok.',
    outro_valor: 'O valor gravado mudou depois da falha. Use "Pedir envio".',
    sem_rascunho: 'Nada gravado para enviar.',
    rede: 'Sem internet. Tente de novo.',
    dados: 'Os dados vieram com defeito. Tente de novo mais tarde.',
    sem_servidor: 'A página ainda não está ligada ao servidor.',
    estado: 'Este pedido já foi enviado ou recusado.',
    pedido: 'Este pedido não existe mais. Toque em Atualizar.',
    duvida: 'Esta dúvida não existe mais. Toque em Atualizar.',
    resposta: 'Escreva a resposta.',
  }[codigo] || 'Deu erro. Tente de novo.';
}

// "Gravar igual nas versões" só quando nenhuma versão tem esse campo esperando o ok.
export function podeGravarJunto(anuncios, rascunhos, atributo) {
  const mlbs = (anuncios || []).map(a => a.mlb);
  return !(rascunhos || []).some(r => r.atributo === atributo && r.estado === 'pedido' && mlbs.includes(r.mlb));
}

// Caixa "Gravar igual nas versões": aparece quando o campo é igual nas versões; sempre começa desmarcada
// (cada versão tem os próprios valores; o operador marca se quiser).
export function opcaoJunto(anuncios, rascunhos, atributo, igual) {
  return { mostrar: !!igual, pode: !!igual && podeGravarJunto(anuncios, rascunhos, atributo), marcado: false };
}

// SKU no topo do anúncio. A ressalva usa o prefixo que está no próprio SKU (sku_trocar vem do nw/montar.py).
export function textoSku(anuncio) {
  if (!anuncio || !anuncio.sku) return null;
  const t = anuncio.sku_trocar;
  const aviso = Array.isArray(t) ? `SKU com ${anuncio.sku.slice(t[0], t[1]).toUpperCase()}: trocar nas próximas criações` : null;
  return { sku: anuncio.sku, aviso };
}

// Resultado de uma ação feita em várias versões: diz o que deu certo e o que não deu.
// verbos = {ok: 'Gravado', falhou: 'não gravou'}; feitos = ['Versão 1']; falhas = [{nome, erro}].
export function textoResultado(verbos, feitos, falhas) {
  const erros = (falhas || []).map(f => `A ${f.nome} ${verbos.falhou}: ${textoErro(f.erro)}`);
  if (!erros.length) return feitos.length > 1 ? `${verbos.ok} nas ${feitos.length} versões.` : `${verbos.ok}.`;
  if (!feitos.length) return falhas.length === 1 ? textoErro(falhas[0].erro) : erros.join(' ');
  return `${verbos.ok} na ${feitos.join(' e na ')}. ` + erros.join(' ');
}
