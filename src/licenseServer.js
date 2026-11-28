'use strict';

// Pede uma chave ao SEU servidor de licenças (endpoint protegido pela BOT_API_KEY).
// paymentRef = id do pagamento no Mercado Pago → o servidor é idempotente (não gera 2 chaves do mesmo pagamento).
async function issueKey({ serverUrl, botApiKey, plan, name, paymentRef }) {
  const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/api/bot/issue`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${botApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ plan, name, paymentRef, note: 'Venda pelo Discord' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Servidor de licenças erro ${res.status}.`);
  return data; // { key, plan, reused? }
}

module.exports = { issueKey };
