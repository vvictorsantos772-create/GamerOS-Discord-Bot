'use strict';

// Integração mínima com o Mercado Pago (Pix) usando a API oficial. Sem SDK: só fetch (Node 18+).
const MP_BASE = 'https://api.mercadopago.com';

/**
 * Cria uma cobrança Pix. Retorna o id do pagamento e os dados do QR (copia-e-cola + imagem base64).
 * @param {{accessToken:string, amount:number, description:string, email:string, externalRef:string, expiresMinutes?:number}} o
 */
async function createPix(o) {
  const expiration = new Date(Date.now() + (o.expiresMinutes || 30) * 60000);
  const res = await fetch(`${MP_BASE}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${o.accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `${o.externalRef}-${Date.now()}`,
    },
    body: JSON.stringify({
      transaction_amount: Number(o.amount),
      description: o.description,
      payment_method_id: 'pix',
      external_reference: o.externalRef,
      date_of_expiration: expiration.toISOString(),
      payer: { email: o.email },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Mercado Pago recusou (HTTP ${res.status}).`);
  }
  const tx = (data.point_of_interaction && data.point_of_interaction.transaction_data) || {};
  return {
    id: String(data.id),
    status: data.status,
    qrCode: tx.qr_code || null,
    qrBase64: tx.qr_code_base64 || null,
    ticketUrl: tx.ticket_url || null,
  };
}

/** Consulta o status de um pagamento. Status "approved" = pago. */
async function getPaymentStatus(accessToken, id) {
  const res = await fetch(`${MP_BASE}/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Mercado Pago erro ${res.status}.`);
  return String(data.status || 'unknown');
}

module.exports = { createPix, getPaymentStatus };
