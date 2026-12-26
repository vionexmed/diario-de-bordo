/* Visita diária ao banco, chamada pela Vercel (vercel.json → crons).
   O plano gratuito do Supabase pausa projeto parado há 7 dias. Aqui é uma leitura
   de verdade da tabela, sem gravar nada, e a resposta não leva dado nenhum:
   o endereço é público. A chave é a mesma publicável de src/js/banco.js. */
var URL_BASE = 'https://ckvtxdtjmwhzdnrhdceq.supabase.co';
var CHAVE = 'sb_publishable_BeQcFDpseOWftgfUaGRhiQ_xWLVky8-';

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    var r = await fetch(URL_BASE + '/rest/v1/rpc/diario_ler', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'apikey': CHAVE, 'Authorization': 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
      body: '{}'
    });
    var linhas = r.ok ? await r.json() : [];
    if (!linhas.length) throw new Error('banco respondeu ' + r.status + ', ' + linhas.length + ' linhas');
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('visita ao banco falhou:', e.message);   // aparece nos logs da Vercel
    res.status(500).json({ ok: false });
  }
};
