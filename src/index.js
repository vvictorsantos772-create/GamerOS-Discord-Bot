'use strict';

require('dotenv').config();
const http = require('http');
const {
  Client, GatewayIntentBits, Events, SlashCommandBuilder, PermissionFlagsBits,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const { createPix, getPaymentStatus } = require('./mp');
const { issueKey } = require('./licenseServer');

// ----------------- Configuração (vem do .env) -----------------
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID || '';
const MP_TOKEN = process.env.MP_ACCESS_TOKEN;
const SERVER_URL = process.env.LICENSE_SERVER_URL;
const BOT_API_KEY = process.env.BOT_API_KEY;
// Link para baixar o app, enviado junto com a chave na entrega. Não é segredo (download é público;
// o app só funciona com chave). Pode ser sobrescrito pela variável de ambiente DOWNLOAD_URL.
const DOWNLOAD_URL = process.env.DOWNLOAD_URL || 'https://drive.google.com/file/d/1dpD46JzHsE5Z4NTFIrCDGDybwDzqNVET/view?usp=sharing';
// Link do INSTALADOR GamerOS (Lite/Gamer/Extreme). Não é segredo (só funciona com chave).
// Pode ser sobrescrito pela variável de ambiente INSTALLER_DOWNLOAD_URL.
const INSTALLER_DOWNLOAD_URL = process.env.INSTALLER_DOWNLOAD_URL || 'https://drive.google.com/file/d/11LH8UvDOjo1wGu_lk17CeJRqIamB8S78/view?usp=sharing';
const PAYER_DOMAIN = process.env.PAYER_EMAIL_DOMAIN || 'gameros.app';
const VERIFIED_ROLE_NAME = process.env.VERIFIED_ROLE_NAME || 'Membro';

const PLANS = {
  basico: { label: 'Básico', plan: 'free', price: Number(process.env.PRICE_BASICO || 30), blurb: 'Otimização completa, monitor, limpeza e privacidade (sem clipes/GIF).' },
  pro: { label: 'Pro', plan: 'pro', price: Number(process.env.PRICE_PRO || 40), blurb: 'Tudo do Básico + clipagem/gravação e GIF no painel.' },
  // Instalador GamerOS (produto separado; aplica o GamerOS sobre o Windows oficial). A chave só abre a versão comprada.
  oslite: { label: 'OS Lite', plan: 'os-lite', installer: true, price: Number(process.env.PRICE_OS_LITE || 5), blurb: 'Windows leve e limpo para o dia a dia: tira propagandas, apps inúteis e telemetria básica.' },
  osgamer: { label: 'OS Gamer', plan: 'os-gamer', installer: true, price: Number(process.env.PRICE_OS_GAMER || 10), blurb: 'Windows otimizado para jogos e live. Não mexe em nada do FiveM.' },
  osextreme: { label: 'OS Extreme', plan: 'os-extreme', installer: true, price: Number(process.env.PRICE_OS_EXTREME || 15), blurb: 'FPS máximo: desliga tudo que não for usado (Xbox, impressora, serviços extras).' },
};

// Só o token do Discord é obrigatório para LIGAR o bot. O pagamento (Mercado Pago) e a entrega
// (servidor de licenças) são checados na hora da compra — assim dá para ligar o bot e ver o painel
// enquanto você ainda está configurando o Mercado Pago.
if (!DISCORD_TOKEN) { console.error('Falta DISCORD_TOKEN. Copie .env.example para .env e preencha.'); process.exit(1); }
const vendaPronta = !!(MP_TOKEN && SERVER_URL && BOT_API_KEY);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const brl = (n) => 'R$ ' + Number(n).toFixed(2).replace('.', ',');

// ----------------- UI (painel de vendas) -----------------
function panelEmbed() {
  return new EmbedBuilder()
    .setTitle('🎮 GamerOS Panel ULTRA — Loja')
    .setColor(0xff1f3d)
    .setDescription('Escolha seu plano. O pagamento é por **Pix** e a **chave chega na hora** na sua DM.')
    .addFields(
      { name: `Básico — ${brl(PLANS.basico.price)}`, value: PLANS.basico.blurb },
      { name: `Pro — ${brl(PLANS.pro.price)}`, value: PLANS.pro.blurb },
      { name: 'Importante', value: 'Cada chave trava em **1 PC** (não pode repassar). Pagamento único, acesso vitalício.' },
    );
}

function buttonsRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('buy_basico').setLabel(`Comprar Básico (${brl(PLANS.basico.price)})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('buy_pro').setLabel(`Comprar Pro (${brl(PLANS.pro.price)})`).setStyle(ButtonStyle.Success),
  );
}

function osEmbed() {
  return new EmbedBuilder()
    .setTitle('🖥️ Instalador GamerOS — Lite · Gamer · Extreme')
    .setColor(0xff7043)
    .setDescription('Instale o Windows **oficial** e rode o instalador GamerOS: ele otimiza o sistema inteiro de uma vez (com ponto de restauração).')
    .addFields(
      { name: `OS Lite — ${brl(PLANS.oslite.price)}`, value: PLANS.oslite.blurb },
      { name: `OS Gamer — ${brl(PLANS.osgamer.price)}`, value: PLANS.osgamer.blurb },
      { name: `OS Extreme — ${brl(PLANS.osextreme.price)}`, value: PLANS.osextreme.blurb },
      { name: 'Seguro para competitivo', value: 'Nenhuma versão mexe em **Vanguard (Valorant)**, **anti-cheat da GC (CS2)**, Isolamento de Núcleo/VBS/HVCI, TPM ou Secure Boot. Produto separado do GamerOS Panel. A chave trava em **1 PC**.' },
    );
}

function osButtonsRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('buy_oslite').setLabel(`OS Lite (${brl(PLANS.oslite.price)})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('buy_osgamer').setLabel(`OS Gamer (${brl(PLANS.osgamer.price)})`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('buy_osextreme').setLabel(`OS Extreme (${brl(PLANS.osextreme.price)})`).setStyle(ButtonStyle.Danger),
  );
}

// Loja completa: painel (Básico/Pro) + instalador (Lite/Gamer/Extreme).
// Os botões do instalador só aparecem quando existe o link de download (INSTALLER_DOWNLOAD_URL).
// produto: 'painel' (Básico/Pro), 'instalador' (Lite/Gamer/Extreme) ou 'tudo' (as duas lojas numa mensagem).
function shopMessage(produto = 'tudo') {
  const painel = { embeds: [panelEmbed()], components: [buttonsRow()] };
  if (produto === 'painel' || !INSTALLER_DOWNLOAD_URL) return painel;
  const instalador = { embeds: [osEmbed()], components: [osButtonsRow()] };
  if (produto === 'instalador') return instalador;
  return { embeds: [...painel.embeds, ...instalador.embeds], components: [...painel.components, ...instalador.components] };
}

function errEmbed(msg) {
  return new EmbedBuilder().setColor(0xff4d4d).setDescription('⚠️ ' + msg);
}

// ----------------- Verificação (ganha cargo ao clicar) -----------------
// Acha o cargo de membro verificado; cria se não existir (precisa da permissão "Gerenciar Cargos").
async function ensureVerifiedRole(guild) {
  let role = guild.roles.cache.find((r) => r.name === VERIFIED_ROLE_NAME);
  if (!role) {
    role = await guild.roles.create({
      name: VERIFIED_ROLE_NAME,
      color: 0x39d98a,
      mentionable: false,
      reason: 'Cargo de membro verificado (GamerOS)',
    });
  }
  return role;
}

function verifyPanel() {
  const embed = new EmbedBuilder()
    .setTitle('✅ Verificação')
    .setColor(0x39d98a)
    .setDescription('Bem-vindo(a)! Clique em **Verificar** para liberar o acesso ao servidor (incluindo a loja).');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('verify').setLabel('✅ Verificar').setStyle(ButtonStyle.Success),
  );
  return { embeds: [embed], components: [row] };
}

async function safeEdit(interaction, payload) {
  try { await interaction.editReply(payload); } catch { /* token da interação pode ter expirado (15 min) */ }
}

// ----------------- Fluxo de compra -----------------
async function startPurchase(interaction, planKey) {
  const plan = PLANS[planKey];
  if (!vendaPronta) {
    return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [errEmbed('A loja ainda está em configuração (pagamento por Pix). Volte em breve. 🙂')] });
  }
  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  } catch (e) {
    console.error('Não consegui confirmar o clique a tempo (interação expirada):', e.message);
    return; // interação morta: nada a responder
  }

  const externalRef = `discord-${interaction.user.id}-${Date.now()}`;
  const email = `comprador-${interaction.user.id}@${PAYER_DOMAIN}`;

  let pix;
  try {
    pix = await createPix({ accessToken: MP_TOKEN, amount: plan.price, description: `GamerOS ${plan.label}`, email, externalRef, expiresMinutes: 20 });
  } catch (e) {
    return interaction.editReply({ embeds: [errEmbed('Não consegui gerar o Pix agora: ' + e.message)] });
  }
  if (!pix.qrCode) return interaction.editReply({ embeds: [errEmbed('O Mercado Pago não retornou o Pix. Tente de novo.')] });

  const files = [];
  const embed = new EmbedBuilder()
    .setTitle(`Pix — GamerOS ${plan.label}`)
    .setColor(0xff1f3d)
    .setDescription(`Valor: **${brl(plan.price)}**\n\nEscaneie o QR ou use o **Pix copia-e-cola** abaixo. Assim que o pagamento cair, sua **chave** chega aqui e na sua DM.`)
    .addFields({ name: 'Pix copia-e-cola', value: '```' + pix.qrCode + '```' })
    .setFooter({ text: 'Aguardando pagamento... (esta janela vale ~12 min)' });
  if (pix.qrBase64) {
    files.push(new AttachmentBuilder(Buffer.from(pix.qrBase64, 'base64'), { name: 'pix.png' }));
    embed.setImage('attachment://pix.png');
  }
  await interaction.editReply({ embeds: [embed], files });

  // Verifica o pagamento a cada 6s por ~12 min.
  const deadline = Date.now() + 12 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(6000);
    let status;
    try { status = await getPaymentStatus(MP_TOKEN, pix.id); } catch { continue; }
    if (status === 'approved') return deliver(interaction, plan, pix.id);
    if (['cancelled', 'rejected', 'refunded'].includes(status)) {
      return safeEdit(interaction, { embeds: [errEmbed(`Pagamento ${status}. Rode **/comprar** de novo se quiser tentar outra vez.`)], files: [] });
    }
  }
  return safeEdit(interaction, { embeds: [errEmbed('Não detectei o pagamento no tempo. Se você já pagou, aguarde 1 min e fale com o vendedor com o comprovante. Senão, rode **/comprar** de novo.')], files: [] });
}

async function deliver(interaction, plan, paymentId) {
  let key;
  try {
    const r = await issueKey({ serverUrl: SERVER_URL, botApiKey: BOT_API_KEY, plan: plan.plan, name: interaction.user.tag, paymentRef: paymentId });
    key = r.key;
  } catch (e) {
    return safeEdit(interaction, { embeds: [errEmbed(`Pagamento confirmado, mas falhei ao gerar a chave: ${e.message}\nGuarde este código e mostre ao vendedor: **${paymentId}**`)], files: [] });
  }

  const dm = new EmbedBuilder()
    .setTitle(`✅ Compra confirmada — GamerOS ${plan.label}`)
    .setColor(0x39d98a)
    .setDescription('Obrigado pela compra! Aqui está a sua chave de acesso:')
    .addFields(
      { name: `Chave ${plan.label}`, value: '```' + key + '```' },
    );
  if (plan.installer) {
    dm.addFields({ name: 'Como usar', value: '1. Instale/formate com o **Windows oficial** (10 ou 11).\n2. Abra o **GamerOS-Instalador.exe** (clique em **Sim** no aviso de administrador).\n3. Cole a chave e clique em **Ativar**. Ele mostra tudo o que vai mudar.\n4. Clique em **Aplicar** (cria ponto de restauração antes) e reinicie no final. A chave trava neste PC.' });
    dm.addFields({ name: '📥 Baixar o instalador', value: INSTALLER_DOWNLOAD_URL || 'O vendedor vai te mandar o link do instalador em instantes.' });
  } else {
    dm.addFields({ name: 'Como ativar', value: '1. Abra o **GamerOS Panel ULTRA**.\n2. Na tela de ativação (ou em **Configurações → Licença**), cole a chave.\n3. Clique em **Ativar**. A chave trava neste PC.' });
  }
  if (!plan.installer && DOWNLOAD_URL) dm.addFields({ name: '📥 Baixar o app', value: `${DOWNLOAD_URL}\n\nBaixe o .zip, **extraia a pasta** e abra o **GamerOSPanel.exe** de dentro dela. Se o Windows mostrar "app desconhecido", clique em **Mais informações → Executar assim mesmo** (é o seu próprio app, não é vírus).` });

  let dmOk = true;
  try { await interaction.user.send({ embeds: [dm] }); } catch { dmOk = false; }

  const done = new EmbedBuilder().setColor(0x39d98a).setTitle('✅ Pagamento confirmado!')
    .setDescription(dmOk ? 'Sua chave foi enviada na sua **DM**. 🎉' : 'Sua DM está fechada — segue a chave aqui (guarde com você):');
  if (!dmOk) done.addFields({ name: `Chave ${plan.label}`, value: '```' + key + '```' });
  return safeEdit(interaction, { embeds: [done], files: [] });
}

// ----------------- Bot -----------------
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  const commands = [
    new SlashCommandBuilder().setName('comprar').setDescription('Comprar GamerOS (Panel Básico/Pro ou Instalador Lite/Gamer/Extreme).').toJSON(),
    new SlashCommandBuilder().setName('vender').setDescription('Publicar a loja neste canal (apenas admins).')
      .addStringOption((o) => o.setName('produto').setDescription('Qual loja publicar neste canal (padrão: as duas)')
        .addChoices(
          { name: 'GamerOS Panel (Básico / Pro)', value: 'painel' },
          { name: 'Instalador GamerOS (Lite / Gamer / Extreme)', value: 'instalador' },
          { name: 'As duas juntas', value: 'tudo' },
        ))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).toJSON(),
    new SlashCommandBuilder().setName('setup-verificacao').setDescription('Publicar o painel de verificação neste canal (apenas admins).')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).toJSON(),
  ];
  try {
    if (GUILD_ID) await c.application.commands.set(commands, GUILD_ID);
    else await c.application.commands.set(commands);
    console.log(`Comandos registrados (${GUILD_ID ? 'servidor ' + GUILD_ID : 'global'}).`);
  } catch (e) { console.error('Falha ao registrar comandos:', e.message); }
  console.log(`Bot online como ${c.user.tag}. Loja pronta.`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'comprar') {
        await interaction.reply({ flags: MessageFlags.Ephemeral, ...shopMessage() });
      } else if (interaction.commandName === 'vender') {
        try {
          if (!interaction.channel) throw new Error('canal indisponível para o bot');
          await interaction.channel.send(shopMessage(interaction.options.getString('produto') || 'tudo'));
        } catch (e) {
          console.error('vender (publicar painel):', e.message);
          await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [errEmbed(`Não consegui publicar a loja NESTE canal (${e.message}).\nNas configurações do canal → **Permissões**, dê ao cargo **GamerOS Loja**: **Ver canal**, **Enviar mensagens**, **Inserir links** e **Anexar arquivos**. Ou rode o /vender em outro canal.`)] });
          return;
        }
        await interaction.reply({ flags: MessageFlags.Ephemeral, content: '✅ Painel de vendas publicado neste canal.' });
      } else if (interaction.commandName === 'setup-verificacao') {
        let role;
        try {
          role = await ensureVerifiedRole(interaction.guild);
        } catch (e) {
          console.error('setup-verificacao (cargo):', e.message);
          await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [errEmbed('Não consegui criar/achar o cargo. Preciso da permissão **Gerenciar Cargos** e meu cargo precisa estar **acima** do cargo de membro. (' + e.message + ')')] });
          return;
        }
        try {
          await interaction.channel.send(verifyPanel());
        } catch (e) {
          console.error('setup-verificacao (publicar painel):', e.message);
          await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [errEmbed(`O cargo **${role.name}** está pronto, mas não consegui publicar o painel NESTE canal. Me dê permissão de **Enviar Mensagens** e **Inserir Links** aqui, ou rode o /setup-verificacao em outro canal.`)] });
          return;
        }
        await interaction.reply({ flags: MessageFlags.Ephemeral, content: '✅ Painel de verificação publicado neste canal.' });
      }
    } else if (interaction.isButton()) {
      if (interaction.customId === 'buy_basico') await startPurchase(interaction, 'basico');
      else if (interaction.customId === 'buy_pro') await startPurchase(interaction, 'pro');
      else if (interaction.customId === 'buy_oslite') await startPurchase(interaction, 'oslite');
      else if (interaction.customId === 'buy_osgamer') await startPurchase(interaction, 'osgamer');
      else if (interaction.customId === 'buy_osextreme') await startPurchase(interaction, 'osextreme');
      else if (interaction.customId === 'verify') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const role = await ensureVerifiedRole(interaction.guild);
          if (interaction.member.roles.cache.has(role.id)) {
            await interaction.editReply('Você já está verificado! ✅ Use **/comprar** quando quiser.');
          } else {
            await interaction.member.roles.add(role);
            await interaction.editReply(`✅ Verificado! Cargo **${role.name}** liberado. Agora você vê a loja — use **/comprar**.`);
          }
        } catch (e) {
          console.error('Erro na verificação:', e.message);
          await interaction.editReply('❌ Não consegui te dar o cargo. Avise o admin: o bot precisa da permissão **Gerenciar Cargos** e o cargo dele tem que ficar **acima** do cargo de membro na lista.');
        }
      }
    }
  } catch (e) {
    console.error('Erro na interação:', e.message);
    try {
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [errEmbed('Algo deu errado. Tente de novo em instantes.')] });
      }
    } catch { /* interação já perdida */ }
  }
});

// Redes de proteção: um erro isolado nunca derruba o bot.
client.on('error', (e) => console.error('Erro no cliente Discord:', e?.message || e));
client.on('shardError', (e) => console.error('Erro de conexão (shard):', e?.message || e));
process.on('unhandledRejection', (e) => console.error('Rejeição não tratada:', e?.message || e));

// Mini servidor HTTP: o Render (web service grátis) exige uma porta aberta, e é o endereço que o
// UptimeRobot "cutuca" a cada ~10 min para o serviço não dormir.
const KEEPALIVE_PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('GamerOS Loja: bot online.');
}).listen(KEEPALIVE_PORT, () => console.log('Keep-alive HTTP na porta', KEEPALIVE_PORT));

client.login(DISCORD_TOKEN);
