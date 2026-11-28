# Bot de vendas do GamerOS — passo a passo

O bot vende **Básico (R$ 30)** e **Pro (R$ 40)** por **Pix** e entrega a chave na hora, na DM do cliente.
Ele conversa com o seu servidor de licenças (já no ar) para gerar as chaves.

> Você vai precisar de 3 coisas: o **token do bot** (Discord), o **Access Token** (Mercado Pago) e um
> lugar para **rodar o bot 24h**. Siga na ordem.

## Passo 1 — Criar o bot no Discord

1. Entre em https://discord.com/developers/applications e clique em **New Application**. Dê um nome (ex.: "GamerOS Loja").
2. No menu lateral, clique em **Bot** → **Reset Token** → **Copy**. Esse é o seu `DISCORD_TOKEN`. (Guarde; não mostre a ninguém.)
   - Não precisa ligar nenhum "Privileged Intent".
3. Convide o bot para o seu servidor: menu **OAuth2** → **URL Generator**:
   - Em **Scopes**, marque `bot` e `applications.commands`.
   - Em **Bot Permissions**, marque: **Send Messages**, **Embed Links**, **Attach Files**.
   - Copie a URL gerada embaixo, abra no navegador e escolha o seu servidor.
4. (Recomendado) Pegue o **ID do seu servidor**: no Discord, Configurações → Avançado → ligue **Modo Desenvolvedor**.
   Depois clique com o botão direito no nome do servidor → **Copiar ID do Servidor**. Esse é o `DISCORD_GUILD_ID`.

## Passo 2 — Mercado Pago (Pix)

1. Tenha uma conta no Mercado Pago com **Pix configurado** (chave Pix no app do Mercado Pago).
2. Entre em https://www.mercadopago.com.br/developers → **Suas integrações** → **Criar aplicação**.
3. Abra a aplicação → **Credenciais de produção** → copie o **Access Token** (começa com `APP_USR-...`).
   Esse é o seu `MP_ACCESS_TOKEN`.

> Enquanto estiver testando, você pode usar as **credenciais de teste** (e um comprador de teste) para não
> mexer com dinheiro real. Para vender de verdade, use as de **produção**.

## Passo 3 — Ligar o segredo no servidor (uma vez)

O bot só gera chaves se tiver o mesmo segredo que o servidor. No **Render** (seu servidor de licenças),
abra o serviço → **Environment** → adicione:

| Nome | Valor |
|---|---|
| `BOT_API_KEY` | (a chave que o desenvolvedor te passou — a mesma vai no `.env` do bot) |

Salve e espere o redeploy.

## Passo 4 — Configurar o bot

1. Nesta pasta, copie `.env.example` para `.env` e preencha:
   - `DISCORD_TOKEN`, `DISCORD_GUILD_ID` (passo 1)
   - `MP_ACCESS_TOKEN` (passo 2)
   - `LICENSE_SERVER_URL` = `https://gameros-licencas.onrender.com`
   - `BOT_API_KEY` = a mesma do passo 3
   - `PRICE_BASICO=30`, `PRICE_PRO=40`
   - `DOWNLOAD_URL` = link para baixar o app (opcional)
2. Instale e rode (precisa do Node 18+):
   ```
   npm install
   npm start
   ```
3. No seu servidor do Discord, digite **/vender** num canal para publicar a lojinha (botões Básico/Pro).
   Qualquer pessoa pode clicar e comprar; a chave chega na DM dela.

## Passo 5 — Deixar o bot ligado 24h

Rodando no seu PC, o bot só funciona com o PC ligado. Para ficar sempre no ar:

| Onde | Observação |
|---|---|
| **Render (Background Worker)** | ~US$ 7/mês, sempre ligado. Suba esta pasta no GitHub e crie um "Background Worker". Start: `npm start`. |
| **Railway / Fly.io** | Têm camada inicial; depois ~US$ 5/mês. |
| **Seu PC / mini PC** | Grátis, mas precisa ficar ligado. |

As variáveis do `.env` você coloca nas "Environment Variables" do serviço (nunca suba o `.env` para o GitHub).

## Teste rápido (sem dinheiro real)
Use as credenciais de **teste** do Mercado Pago no `MP_ACCESS_TOKEN`, rode o bot, clique em **Comprar**,
e pague o Pix com um **usuário de teste** do Mercado Pago. A chave de teste será gerada e entregue na DM.
