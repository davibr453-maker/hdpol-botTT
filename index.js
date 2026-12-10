require('dotenv').config();
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  ChannelSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, ChannelType,
  MessageFlags, PermissionFlagsBits
} = require('discord.js');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

if (!process.env.DISCORD_TOKEN) {
  console.error('Configure DISCORD_TOKEN nas variáveis privadas da hospedagem.');
  process.exit(1);
}

const BRAND = 'Polícia Federal | Central de Registro';
const RANKS = [
  { value: "recruta", label: "Recruta", defaultPrefix: "REC" },
  { value: "agente_formacao", label: "Agente em Formação", defaultPrefix: "AEF" },
  { value: 'cadete', label: 'Cadete', color: 0x7F8C8D, defaultPrefix: 'CAD' },
  { value: 'agente_informacao', label: 'Agente de Informação', color: 0x3498DB, defaultPrefix: 'AINF' },
  { value: 'agente_junior', label: 'Agente Júnior', color: 0x2ECC71, defaultPrefix: 'AJ' },
  { value: 'agente_senior', label: 'Agente Sênior', color: 0x1F8B4C, defaultPrefix: 'AS' },
  { value: 'agente_especial', label: 'Agente Especial', color: 0x9B59B6, defaultPrefix: 'AE' },
  { value: 'agente_formado', label: 'Agente Formado', color: 0xD4AC0D, defaultPrefix: 'AF' },
];
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'hdpol-data.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify({ guilds: {}, applications: {} }, null, 2));
function readDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch (error) { throw new Error('Falha ao ler armazenamento', { cause: error }); }
}
function writeDB(db) { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db, null, 2)); fs.renameSync(tmp, DB_FILE); }
function defaultConfig(guildId) {
  return {
    guildId, reviewChannelId: null, registrationChannelId: null,
    reviewerRoleIds: [], baseRoleId: null,
    ranks: Object.fromEntries(RANKS.map(r => [r.value, { roleId: null, prefix: r.defaultPrefix }])),
    nicknameFormat: '{prefix} | {qra} | {passaporte}',
    configuredAt: new Date().toISOString()
  };
}
function getConfig(guildId, db = readDB()) {
  if (!db.guilds[guildId]) db.guilds[guildId] = defaultConfig(guildId);
  const cfg = db.guilds[guildId];
  for (const r of RANKS) {
    if (!cfg.ranks) cfg.ranks = {};
    if (!cfg.ranks[r.value]) cfg.ranks[r.value] = { roleId: null, prefix: r.defaultPrefix };
    if (!cfg.ranks[r.value].prefix) cfg.ranks[r.value].prefix = r.defaultPrefix;
  }
  return cfg;
}
function clean(value, max = 80) { return String(value || '').trim().replace(/[\r\n\t]/g, ' ').slice(0, max); }
function makeId() { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }
function rankByValue(value) { return RANKS.find(r => r.value === value); }
function isAdmin(member) { return !!member && member.permissions.has(PermissionFlagsBits.Administrator); }
function canReview(member, cfg) {
  return isAdmin(member) || cfg.reviewerRoleIds.some(id => member.roles.cache.has(id));
}
function nicknameFor(cfg, rankValue, qra, passport) {
  const rank = rankByValue(rankValue);
  const prefix = cfg.ranks[rankValue]?.prefix || rank.defaultPrefix;
  return cfg.nicknameFormat
    .replaceAll('{prefix}', prefix).replaceAll('{qra}', qra).replaceAll('{passaporte}', passport)
    .slice(0, 32);
}
function adminEmbed(cfg) {
  const rankLines = RANKS.map(r => {
    const item = cfg.ranks[r.value];
    const roleText = item.roleId ? `<@&${item.roleId}>` : 'Não vinculado';
    return `• **${r.label}** — prefixo \`${item.prefix}\` — ${roleText}`;
  }).join('\n');
  return new EmbedBuilder().setColor(0x25304A).setTitle('Polícia Federal | Painel Administrativo')
    .setDescription('Configure o sistema diretamente por este painel. As alterações ficam salvas automaticamente.')
    .addFields(
      { name: 'Cargos e prefixos', value: rankLines },
      { name: 'Canal de análise', value: cfg.reviewChannelId ? `<#${cfg.reviewChannelId}>` : 'Não definido', inline: true },
      { name: 'Canal de registro', value: cfg.registrationChannelId ? `<#${cfg.registrationChannelId}>` : 'Não definido', inline: true },
      { name: 'Equipe aprovadora', value: cfg.reviewerRoleIds.length ? cfg.reviewerRoleIds.map(id => `<@&${id}>`).join(', ') : 'Somente administradores', inline: false },
      { name: 'Cargo complementar', value: cfg.baseRoleId ? `<@&${cfg.baseRoleId}>` : 'Nenhum', inline: true }
    ).setFooter({ text: 'Polícia Federal • Configuração salva no armazenamento do bot' });
}
function adminRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('admin:create_roles').setLabel('Configurar patentes').setStyle(ButtonStyle.Success).setEmoji('🛡️'),
      new ButtonBuilder().setCustomId('admin:review_channel').setLabel('Canal de análise').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('admin:registration_channel').setLabel('Publicar registro').setStyle(ButtonStyle.Primary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('admin:reviewers').setLabel('Equipe aprovadora').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('admin:base_role').setLabel('Cargo complementar').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('admin:prefix').setLabel('Editar prefixos').setStyle(ButtonStyle.Secondary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('admin:nickname_format').setLabel('Formato do apelido').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('admin:refresh').setLabel('Atualizar painel').setStyle(ButtonStyle.Secondary).setEmoji('🔄')
    )
  ];
}
function registrationPayload() {
  const embed = new EmbedBuilder().setColor(0xD69A35).setTitle('Polícia Federal | Central de Registro')
    .setDescription('Inicie seu registro para selecionar a patente/cargo e preencher seu QRA e passaporte. A solicitação será enviada para aprovação da equipe responsável.')
    .addFields({ name: 'Formato do nome', value: '`PREFIXO | QRA | PASSAPORTE`' }, { name: 'Aprovação', value: 'Os cargos só serão aplicados após a confirmação da equipe responsável.' })
    .setFooter({ text: BRAND });
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('registration:start').setLabel('Iniciar registro').setStyle(ButtonStyle.Primary)
  )] };
}
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const commands = [
  new SlashCommandBuilder().setName('hdpol').setDescription('Configura a presença da Academia de Formação.').setDMPermission(false).toJSON(),
  new SlashCommandBuilder().setName('painel-admin').setDescription('Abre o painel administrativo da Polícia Federal.').setDMPermission(false).toJSON()
];
async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
}
client.once('ready', async () => {
  console.log(`Polícia Federal conectado como ${client.user.tag}`);
  try { await registerCommands(); console.log('Comandos globais registrados.'); }
  catch (e) { console.error('Falha ao registrar comandos:', e); }
});

const attendanceDrafts = new Map();
const privateReply = (i, content) => i.reply({content, flags: MessageFlags.Ephemeral, allowedMentions:{parse:[]}});
function academyConfig(db, guildId) {
  const cfg = getConfig(guildId, db);
  return cfg.academy ||= {panelChannelId:null, logChannelId:null, instructorRoles:[]};
}
function academyPanel(cfg) {
  return {embeds:[new EmbedBuilder().setColor(0x248046).setTitle('Polícia Federal | HDPOL').setDescription('Academia de Formação • Administração de presença').addFields({name:'Canal do painel',value:cfg.panelChannelId?`<#${cfg.panelChannelId}>`:'Não definido'},{name:'Canal de presença',value:cfg.logChannelId?`<#${cfg.logChannelId}>`:'Não definido'},{name:'Cargos de instrutor',value:cfg.instructorRoles.map(x=>`<@&${x}>`).join(', ')||'Qualquer membro humano'})],components:[new ActionRowBuilder().addComponents(...[['panel','Canal do painel'],['log','Canal de presença'],['roles','Instrutores'],['publish','Publicar painel']].map(([id,label])=>new ButtonBuilder().setCustomId('academy:admin:'+id).setLabel(label).setStyle(id==='publish'?ButtonStyle.Success:ButtonStyle.Secondary)))]};
}
async function handleAcademy(i) {
  const command=i.isChatInputCommand() && i.commandName==='hdpol';
  if (!command && !i.customId?.startsWith('academy:')) return false;
  if (!i.guild) {await privateReply(i,'Use no servidor.');return true;}
  const id=i.customId||'';
  if (command || id.startsWith('academy:admin:')) {
    if (!isAdmin(i.member)) {await privateReply(i,'Somente administradores podem configurar a academia.');return true;}
    const db=readDB(), cfg=academyConfig(db,i.guildId);
    if(command){writeDB(db);await i.reply({...academyPanel(cfg),flags:MessageFlags.Ephemeral});return true;}
    const action=id.split(':')[2];
    if(i.isButton() && ['panel','log'].includes(action)) {
      await i.reply({content:'Selecione o canal:',components:[new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId('academy:admin:set_'+action).addChannelTypes(ChannelType.GuildText))],flags:MessageFlags.Ephemeral});
    } else if(i.isChannelSelectMenu() && ['set_panel','set_log'].includes(action)) {
      cfg[action==='set_panel'?'panelChannelId':'logChannelId']=i.values[0];writeDB(db);await i.update({content:'Canal salvo.',...academyPanel(cfg)});
    } else if(i.isButton() && action==='roles') {
      await i.reply({content:'Selecione os cargos autorizados de instrutor (vazio = qualquer membro humano).',components:[new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId('academy:admin:set_roles').setMinValues(0).setMaxValues(10))],flags:MessageFlags.Ephemeral});
    } else if(i.isRoleSelectMenu() && action==='set_roles') {
      cfg.instructorRoles=i.values.filter(x=>x!==i.guildId);writeDB(db);await i.update({content:'Instrutores salvos.',...academyPanel(cfg)});
    } else if(i.isButton() && action==='publish') {
      if(!cfg.panelChannelId||!cfg.logChannelId){await privateReply(i,'Configure os dois canais primeiro.');return true;}
      await i.deferReply({flags:MessageFlags.Ephemeral});
      const ch=await i.guild.channels.fetch(cfg.panelChannelId);
      await ch.send({embeds:[new EmbedBuilder().setColor(0x248046).setTitle('Polícia Federal | Central de Presença').setDescription('Academia de Formação\nRegistre seu QRA, os cursos realizados e o instrutor responsável.').setFooter({text:'HDPOL • Academia de Formação'})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('academy:start').setLabel('Marcar presença').setStyle(ButtonStyle.Success).setEmoji('📋'))]});
      await i.editReply('Painel publicado.');
    }
    return true;
  }
  const cfg=academyConfig(readDB(),i.guildId);
  if(!cfg.logChannelId){await privateReply(i,'Canal de presença ainda não configurado.');return true;}
  if(i.isButton() && id==='academy:start') {
    await i.showModal(new ModalBuilder().setCustomId('academy:form').setTitle('Registro de presença').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qra').setLabel('QRA').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('courses').setLabel('Cursos realizados').setStyle(TextInputStyle.Paragraph).setMaxLength(900).setRequired(true))));
  } else if(i.isModalSubmit() && id==='academy:form') {
    const qra=clean(i.fields.getTextInputValue('qra')), courses=i.fields.getTextInputValue('courses').trim();
    if(!qra||!courses){await privateReply(i,'Preencha todos os campos.');return true;}
    for(const [k,v] of attendanceDrafts) if(v.expires<Date.now()) attendanceDrafts.delete(k);
    const key=makeId(); attendanceDrafts.set(key,{qra,courses,user:i.user.id,guild:i.guildId,expires:Date.now()+900000});
    await i.reply({content:'Selecione o instrutor responsável:',components:[new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId('academy:instructor:'+key).setPlaceholder('Marcar instrutor'))],flags:MessageFlags.Ephemeral});
  } else if(i.isUserSelectMenu() && id.startsWith('academy:instructor:')) {
    const key=id.split(':')[2], draft=attendanceDrafts.get(key);
    if(!draft||draft.user!==i.user.id||draft.guild!==i.guildId||draft.expires<Date.now()||draft.busy){await privateReply(i,'Registro expirado ou em processamento.');return true;}
    draft.busy=true;
    try {
      await i.deferUpdate();
      const instructor=await i.guild.members.fetch(i.values[0]);
      if(instructor.user.bot||instructor.id===i.user.id||(cfg.instructorRoles.length&&!cfg.instructorRoles.some(r=>instructor.roles.cache.has(r)))) {await i.editReply({content:'Instrutor inválido. Selecione outro membro autorizado.'});return true;}
      const channel=await i.guild.channels.fetch(cfg.logChannelId);
      await channel.send({content:`Instrutor: <@${instructor.id}>`,allowedMentions:{parse:[],users:[instructor.id]},embeds:[new EmbedBuilder().setColor(0x248046).setTitle('📋 Registro de Presença').addFields({name:'QRA',value:draft.qra},{name:'Cursos realizados',value:draft.courses},{name:'Instrutor',value:`<@${instructor.id}>`},{name:'Participante',value:`<@${i.user.id}>`},{name:'Status',value:'Presença registrada automaticamente • Autodeclaração'}).setTimestamp().setFooter({text:'Polícia Federal | HDPOL • Academia de Formação'})]});
      attendanceDrafts.delete(key);await i.editReply({content:'✅ Presença registrada com sucesso!',components:[]});
    } catch(e){console.error('Presença:',e);await i.editReply({content:'Não foi possível concluir. Confira o canal de presença antes de tentar novamente.'}).catch(()=>{});} finally {draft.busy=false;}
  }
  return true;
}

client.on('interactionCreate', async interaction => {
  try {
    if (await handleAcademy(interaction)) return;
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName !== "painel-admin") return;
      if (!interaction.guild || !isAdmin(interaction.member)) {
        return interaction.reply({ content: 'Somente administradores do servidor podem abrir este painel.', flags: MessageFlags.Ephemeral });
      }
      const db = readDB();
      const cfg = getConfig(interaction.guildId, db); // O servidor é detectado automaticamente aqui.
      writeDB(db);
      await interaction.reply({ embeds: [adminEmbed(cfg)], components: adminRows(), flags: MessageFlags.Ephemeral });
      return;
    }

    if (interaction.isButton() && interaction.customId.startsWith('admin:')) {
      if (!interaction.guild || !isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito aos administradores.', flags: MessageFlags.Ephemeral });
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); writeDB(db);
      const action = interaction.customId.split(':')[1];
      if (action === 'refresh') return interaction.update({ embeds: [adminEmbed(cfg)], components: adminRows() });
      if (action === 'create_roles') {
        const menu = new StringSelectMenuBuilder().setCustomId('admin:rank_pick').setPlaceholder('Escolha uma patente').addOptions(RANKS.map(r => ({label:r.label,value:r.value,description:cfg.ranks[r.value].roleId ? 'Cargo vinculado' : 'Pendente de configuração'})));
        return interaction.reply({content:'Escolha uma patente para vincular a um cargo existente. Repita para as seis patentes.',components:[new ActionRowBuilder().addComponents(menu)],flags:MessageFlags.Ephemeral});
      }
      if (action === 'review_channel' || action === 'registration_channel') {
        const menu = new ChannelSelectMenuBuilder().setCustomId(`admin:channel:${action}`).setPlaceholder('Selecione um canal de texto').setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1);
        return interaction.reply({ content: action === 'review_channel' ? 'Escolha o canal privado onde a equipe analisará os pedidos:' : 'Escolha onde publicar o painel de registro:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'reviewers') {
        const menu = new RoleSelectMenuBuilder().setCustomId('admin:reviewers_select').setPlaceholder('Selecione cargos autorizados').setMinValues(0).setMaxValues(10);
        return interaction.reply({ content: 'Selecione os cargos que poderão aprovar e reprovar. Se deixar vazio, somente administradores poderão decidir:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'base_role') {
        const menu = new RoleSelectMenuBuilder().setCustomId('admin:base_role_select').setPlaceholder('Selecione um cargo complementar').setMinValues(1).setMaxValues(1);
        return interaction.reply({ content: 'Selecione o cargo adicional que será entregue a todo aprovado:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'prefix') {
        const menu = new StringSelectMenuBuilder().setCustomId('admin:prefix_rank').setPlaceholder('Escolha a patente para editar o prefixo').addOptions(RANKS.map(r => ({ label: r.label, value: r.value, description: `Prefixo atual: ${cfg.ranks[r.value].prefix}` })));
        return interaction.reply({ content: 'Escolha qual prefixo deseja alterar:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'nickname_format') {
        const modal = new ModalBuilder().setCustomId('admin:nickname_modal').setTitle('Formato do apelido');
        const field = new TextInputBuilder().setCustomId('format').setLabel('Modelo (máximo 32 caracteres finais)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(cfg.nicknameFormat);
        modal.addComponents(new ActionRowBuilder().addComponents(field));
        return interaction.showModal(modal);
      }
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith('admin:channel:')) {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); const channelId = interaction.values[0];
      const action = interaction.customId.split(':')[2];
      if (action === 'review_channel') cfg.reviewChannelId = channelId;
      if (action === 'registration_channel') cfg.registrationChannelId = channelId;
      db.guilds[interaction.guildId] = cfg; writeDB(db);
      if (action === 'registration_channel') {
        const channel = await interaction.guild.channels.fetch(channelId);
        await channel.send(registrationPayload());
        return interaction.update({ content: `Painel de registro publicado em ${channel}.`, components: [] });
      }
      return interaction.update({ content: `Canal de análise definido: <#${channelId}>.`, components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'admin:rank_pick') {
      if (!isAdmin(interaction.member)) return interaction.reply({content:'Acesso restrito.',flags:MessageFlags.Ephemeral});
      const rank = rankByValue(interaction.values[0]);
      const menu = new RoleSelectMenuBuilder().setCustomId(`admin:rank_role:${rank.value}`).setPlaceholder('Selecione o cargo existente').setMinValues(1).setMaxValues(1);
      return interaction.update({content:`Selecione o cargo existente para **${rank.label}**:`,components:[new ActionRowBuilder().addComponents(menu)]});
    }
    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith('admin:rank_role:')) {
      if (!isAdmin(interaction.member)) return interaction.reply({content:'Acesso restrito.',flags:MessageFlags.Ephemeral});
      const rank = rankByValue(interaction.customId.split(':')[2]);
      const role = await interaction.guild.roles.fetch(interaction.values[0]);
      if (!rank || !role || role.id === interaction.guildId || role.managed || !role.editable) return interaction.reply({content:'Cargo inválido ou acima do bot. Escolha um cargo comum que o bot possa gerenciar.',flags:MessageFlags.Ephemeral});
      if (role.permissions.has(PermissionFlagsBits.Administrator) || role.permissions.has(PermissionFlagsBits.ManageRoles)) return interaction.reply({content:'Por segurança, não vincule cargos com Administrador ou Gerenciar cargos ao registro público.',flags:MessageFlags.Ephemeral});
      const db = readDB(); const cfg = getConfig(interaction.guildId,db);
      if (RANKS.some(r => r.value !== rank.value && cfg.ranks[r.value].roleId === role.id)) return interaction.reply({content:'Este cargo já está vinculado a outra patente.',flags:MessageFlags.Ephemeral});
      cfg.ranks[rank.value].roleId = role.id; writeDB(db);
      return interaction.update({content:`**${rank.label}** vinculada a ${role}. Configure as demais patentes abaixo.`,embeds:[adminEmbed(cfg)],components:adminRows()});
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === 'admin:reviewers_select') {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); cfg.reviewerRoleIds = interaction.values.filter(id => id !== interaction.guildId);
      db.guilds[interaction.guildId] = cfg; writeDB(db);
      return interaction.update({ content: interaction.values.length ? `Equipe aprovadora atualizada: ${interaction.values.map(id => `<@&${id}>`).join(', ')}` : 'Equipe limpa. Somente administradores poderão aprovar/reprovar.', components: [] });
    }
    if (interaction.isRoleSelectMenu() && interaction.customId === 'admin:base_role_select') {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); cfg.baseRoleId = interaction.values[0];
      db.guilds[interaction.guildId] = cfg; writeDB(db);
      return interaction.update({ content: `Cargo complementar definido: <@&${cfg.baseRoleId}>.`, components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'admin:prefix_rank') {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const rank = rankByValue(interaction.values[0]); const db = readDB(); const cfg = getConfig(interaction.guildId, db);
      const modal = new ModalBuilder().setCustomId(`admin:prefix_modal:${rank.value}`).setTitle(`Prefixo: ${rank.label}`);
      const field = new TextInputBuilder().setCustomId('prefix').setLabel('Novo prefixo').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(10).setValue(cfg.ranks[rank.value].prefix);
      modal.addComponents(new ActionRowBuilder().addComponents(field));
      return interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('admin:prefix_modal:')) {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const rankValue = interaction.customId.split(':')[2]; const rank = rankByValue(rankValue);
      const prefix = clean(interaction.fields.getTextInputValue('prefix'), 10);
      if (!rank || !prefix) return interaction.reply({ content: 'Prefixo inválido.', flags: MessageFlags.Ephemeral });
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); cfg.ranks[rankValue].prefix = prefix;
      db.guilds[interaction.guildId] = cfg; writeDB(db);
      return interaction.reply({ content: `Prefixo de **${rank.label}** atualizado para \`${prefix}\`.`, flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId === 'admin:nickname_modal') {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'Acesso restrito.', flags: MessageFlags.Ephemeral });
      const format = clean(interaction.fields.getTextInputValue('format'), 80);
      if (!format.includes('{qra}') || !format.includes('{passaporte}') || !format.includes('{prefix}')) {
        return interaction.reply({ content: 'O formato precisa conter {prefix}, {qra} e {passaporte}.', flags: MessageFlags.Ephemeral });
      }
      const db = readDB(); const cfg = getConfig(interaction.guildId, db); cfg.nicknameFormat = format;
      db.guilds[interaction.guildId] = cfg; writeDB(db);
      return interaction.reply({ content: `Formato do apelido salvo: \`${format}\``, flags: MessageFlags.Ephemeral });
    }

    if (interaction.isButton() && interaction.customId === 'registration:start') {
      const db = readDB(); const cfg = getConfig(interaction.guildId, db);
      const options = RANKS.filter(r => cfg.ranks[r.value]?.roleId).map(r => ({ label: r.label, value: r.value }));
      if (!options.length) return interaction.reply({ content: 'O sistema ainda não foi configurado. Avise a administração.', flags: MessageFlags.Ephemeral });
      const menu = new StringSelectMenuBuilder().setCustomId('registration:rank').setPlaceholder('Escolha a patente/cargo').addOptions(options);
      return interaction.reply({ content: '**Polícia Federal — escolha a patente/cargo:**', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
    }
    if (interaction.isStringSelectMenu() && interaction.customId === 'registration:rank') {
      const rank = rankByValue(interaction.values[0]);
      const modal = new ModalBuilder().setCustomId(`registration:form:${rank.value}`).setTitle('Polícia Federal | Registro');
      const qra = new TextInputBuilder().setCustomId('qra').setLabel('QRA').setPlaceholder('Ex.: SAÍK SEVEN\'ONE').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40);
      const pass = new TextInputBuilder().setCustomId('passport').setLabel('Passaporte').setPlaceholder('Ex.: 36006').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20);
      modal.addComponents(new ActionRowBuilder().addComponents(qra), new ActionRowBuilder().addComponents(pass));
      return interaction.showModal(modal);
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith('registration:form:')) {
      const rankValue = interaction.customId.split(':')[2]; const rank = rankByValue(rankValue);
      const db = readDB(); const cfg = getConfig(interaction.guildId, db);
      if (!cfg.reviewChannelId) return interaction.reply({ content: 'A equipe ainda não configurou o canal de análise.', flags: MessageFlags.Ephemeral });
      const pending = Object.values(db.applications).some(a => a.guildId === interaction.guildId && a.userId === interaction.user.id && a.status === 'pending');
      if (pending) return interaction.reply({ content: 'Você já tem uma solicitação aguardando análise.', flags: MessageFlags.Ephemeral });
      const qra = clean(interaction.fields.getTextInputValue('qra'), 40);
      const passport = clean(interaction.fields.getTextInputValue('passport'), 20);
      if (!qra || !passport) return interaction.reply({ content: 'Preencha QRA e passaporte.', flags: MessageFlags.Ephemeral });
      const channel = await interaction.guild.channels.fetch(cfg.reviewChannelId).catch(() => null);
      if (!channel || !channel.isTextBased()) return interaction.reply({ content: 'Canal de análise inválido. Avise a administração.', flags: MessageFlags.Ephemeral });
      const id = makeId();
      const app = { id, guildId: interaction.guildId, userId: interaction.user.id, qra, passport, rank: rankValue, rankLabel: rank.label, status: 'pending', createdAt: new Date().toISOString() };
      const embed = new EmbedBuilder().setColor(0xD69A35).setTitle('Polícia Federal | Nova solicitação de registro')
        .setThumbnail(interaction.user.displayAvatarURL())
        .addFields(
          { name: 'Candidato', value: `${interaction.user} (\`${interaction.user.id}\`)` },
          { name: 'Corporação', value: 'Polícia Federal', inline: true },
          { name: 'Patente/Cargo', value: rank.label, inline: true },
          { name: 'QRA', value: qra, inline: true }, { name: 'Passaporte', value: passport, inline: true },
          { name: 'Apelido após aprovação', value: `\`${nicknameFor(cfg, rankValue, qra, passport)}\`` }
        ).setFooter({ text: `Solicitação ${id}` }).setTimestamp();
      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`application:approve:${id}`).setLabel('Aprovar').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`application:reject:${id}`).setLabel('Reprovar').setStyle(ButtonStyle.Danger)
      );
      const reviewMessage = await channel.send({ embeds: [embed], components: [buttons] });
      app.reviewMessageId = reviewMessage.id; app.reviewChannelId = channel.id;
      db.applications[id] = app; writeDB(db);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(0x3BA55C).setTitle('Polícia Federal | Registro enviado').setDescription('Sua solicitação foi enviada para aprovação da equipe responsável. Você será notificado quando houver uma decisão.').addFields({ name: 'Patente/Cargo', value: rank.label })], flags: MessageFlags.Ephemeral });
    }

    if (interaction.isButton() && interaction.customId.startsWith('application:')) {
      const [, action, id] = interaction.customId.split(':'); const db = readDB(); const app = db.applications[id];
      if (!app || app.guildId !== interaction.guildId || app.status !== 'pending') return interaction.reply({ content: 'Solicitação inexistente ou já analisada.', flags: MessageFlags.Ephemeral });
      const cfg = getConfig(app.guildId, db);
      if (!canReview(interaction.member, cfg)) return interaction.reply({ content: 'Você não tem permissão para analisar solicitações.', flags: MessageFlags.Ephemeral });
      if (action === 'approve') {
        const rank = rankByValue(app.rank); const roleId = cfg.ranks[app.rank]?.roleId;
        if (!roleId) return interaction.reply({ content: 'O cargo desta patente ainda não foi criado/configurado. Abra /painel-admin.', flags: MessageFlags.Ephemeral });
        const member = await interaction.guild.members.fetch(app.userId).catch(() => null);
        if (!member) return interaction.reply({ content: 'O candidato não está mais no servidor.', flags: MessageFlags.Ephemeral });
        const targetRole = await interaction.guild.roles.fetch(roleId).catch(() => null);
        const baseRole = cfg.baseRoleId ? await interaction.guild.roles.fetch(cfg.baseRoleId).catch(() => null) : null;
        const me = await interaction.guild.members.fetchMe();
        const fail = content => interaction.reply({content,flags:MessageFlags.Ephemeral});
        if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return fail('O bot não possui Gerenciar cargos.');
        if (!targetRole?.editable || targetRole.managed) return fail('O cargo da patente não existe ou está acima do bot.');
        if (cfg.baseRoleId && (!baseRole?.editable || baseRole.managed)) return fail('O cargo complementar não existe ou está acima do bot.');
        if ([targetRole,baseRole].filter(Boolean).some(r => r.permissions.has(PermissionFlagsBits.Administrator) || r.permissions.has(PermissionFlagsBits.ManageRoles))) return fail('Cargo de registro com permissões administrativas: revise a configuração.');
        const allRankIds = RANKS.map(r => cfg.ranks[r.value]?.roleId).filter(Boolean);
        const oldRoles = member.roles.cache.filter(r => allRankIds.includes(r.id) && r.id !== roleId && r.id !== cfg.baseRoleId);
        if (oldRoles.some(r => !r.editable)) return fail('Uma patente anterior do candidato está acima do bot e não pode ser removida.');
        await interaction.deferReply({flags:MessageFlags.Ephemeral});
        try {
          await member.roles.add([...new Set([roleId,cfg.baseRoleId].filter(Boolean))]);
          if (oldRoles.size) await member.roles.remove([...oldRoles.keys()]);
        } catch (e) { console.error(e); return interaction.editReply(`Falha ao aplicar cargos (Discord: ${e.code || 'erro desconhecido'}). Confira os cargos atuais do candidato antes de tentar novamente.`); }
        let nicknameOK = false;
        if (member.manageable && me.permissions.has(PermissionFlagsBits.ManageNicknames)) {
          try { await member.setNickname(nicknameFor(cfg, app.rank, app.qra, app.passport)); nicknameOK = true; } catch(e) { console.error('Apelido:',e); }
        }
        app.status = 'approved'; app.reviewerId = interaction.user.id; app.reviewedAt = new Date().toISOString(); app.nicknameUpdated = nicknameOK;
        const latest = readDB(); latest.applications[id] = app; writeDB(latest);
        const done = EmbedBuilder.from(interaction.message.embeds[0]).setColor(0x3BA55C).addFields({ name: 'Resultado', value: `Aprovado por ${interaction.user}\nApelido: ${nicknameOK ? "atualizado" : "não alterado; ajuste manual necessário"}` });
        await interaction.message.edit({ embeds: [done], components: [] });
        await member.send(`Sua solicitação para a Polícia Federal foi **aprovada**! Patente: **${rank.label}**.`).catch(() => {});
        return interaction.editReply(`Solicitação aprovada. Cargos atualizados para ${member}. ${nicknameOK ? "Apelido atualizado." : "O Discord não permitiu alterar o apelido; ajuste manualmente."}`);
      }
      if (action === 'reject') {
        const modal = new ModalBuilder().setCustomId(`application:reject_reason:${id}`).setTitle('Reprovar solicitação');
        const reason = new TextInputBuilder().setCustomId('reason').setLabel('Motivo da reprovação').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500);
        modal.addComponents(new ActionRowBuilder().addComponents(reason));
        return interaction.showModal(modal);
      }
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith('application:reject_reason:')) {
      const id = interaction.customId.split(':')[2]; const db = readDB(); const app = db.applications[id];
      if (!app || app.guildId !== interaction.guildId || app.status !== 'pending') return interaction.reply({ content: 'Solicitação inexistente ou já analisada.', flags: MessageFlags.Ephemeral });
      const cfg = getConfig(app.guildId, db);
      if (!canReview(interaction.member, cfg)) return interaction.reply({ content: 'Você não tem permissão para analisar solicitações.', flags: MessageFlags.Ephemeral });
      const reason = clean(interaction.fields.getTextInputValue('reason'), 500);
      app.status = 'rejected'; app.reason = reason; app.reviewerId = interaction.user.id; app.reviewedAt = new Date().toISOString(); writeDB(db);
      const channel = await interaction.guild.channels.fetch(app.reviewChannelId).catch(() => null);
      const message = channel ? await channel.messages.fetch(app.reviewMessageId).catch(() => null) : null;
      if (message) await message.edit({ embeds: [EmbedBuilder.from(message.embeds[0]).setColor(0xED4245).addFields({ name: 'Resultado', value: `Reprovado por ${interaction.user}\n**Motivo:** ${reason}` })], components: [] });
      const member = await interaction.guild.members.fetch(app.userId).catch(() => null);
      if (member) await member.send(`Sua solicitação para a Polícia Federal foi **reprovada**.\nMotivo: ${reason}`).catch(() => {});
      return interaction.reply({ content: 'Solicitação reprovada. O candidato será avisado por mensagem privada, se puder recebê-la.', flags: MessageFlags.Ephemeral });
    }
  } catch (error) {
    console.error('Erro em interação:', error);
    if (interaction.isRepliable() && interaction.deferred) await interaction.editReply('Ocorreu um erro. Consulte os logs e confira o estado do registro antes de repetir.').catch(() => {});
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'Ocorreu um erro. Confira as permissões do bot e avise a administração.', flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});
const server = http.createServer((req, res) => {
  if (!['/', '/health'].includes(req.url)) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(client.isReady() ? 200 : 503, {'Content-Type': 'application/json'});
  res.end(JSON.stringify({ service: 'Polícia Federal', ready: client.isReady() }));
});
server.listen(Number(process.env.PORT || 3000), '0.0.0.0');
client.login(process.env.DISCORD_TOKEN).catch(error => { console.error('Falha na conexão Discord:', error.message); process.exit(1); });
