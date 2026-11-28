'use strict';

// Pede uma chave ao SEU servidor de licenças (endpoint protegido pela BOT_API_KEY).
// paymentRef = id do pagamento no Mercado Pago → o servidor é idempotente (não gera 2 chaves do mesmo pagamento).
//
// O servidor grátis (Render) pode estar "dormindo" e demorar/retornar 502 ao acordar. Por isso tentamos
// várias vezes, com pausa, dando tempo dele acordar. Em erro 4xx (ex.: chave errada) não insiste.
async function issueKey({ serverUrl, botApiKey, plan, name, paymentRef }) {
  const url = `${serverUrl.replace(/\/+$/, '')}/api/bot/issue`;
  const body = JSON.stringify({ plan, name, paymentRef, note: 'Venda pelo Discord' });

  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${botApiKey}`, 'Content-Type': 'application/json' },
          body,
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok) return data; // { key, plan, reused? }

      // 5xx (servidor acordando/instável) ou 429 (limite): vale tentar de novo. 4xx: erro real, para já.
      if (res.status >= 500 || res.status === 429) {
        lastErr = new Error(data.error || `Servidor erro ${res.status}`);
      } else {
        throw new Error(data.error || `Servidor erro ${res.status}`);
      }
    } catch (e) {
      lastErr = e; // rede/timeout/abort → tenta de novo
    }

    if (attempt < 6) await new Promise((r) => setTimeout(r, 6000)); // espera o servidor acordar (~30s no total)
  }
  throw lastErr || new Error('Servidor de licenças indisponível.');
}

module.exports = { issueKey };
