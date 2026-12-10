# Polícia Federal | Central de Registro — Painel administrativo

Bot Discord exclusivo da Polícia Federal, com configuração feita por menus e botões dentro do Discord.

## O que o bot faz
- `/painel-admin` ou `/painel-admin`: abre o painel administrativo (somente administradores do servidor).
- Identifica e salva automaticamente o ID do servidor em que o comando foi usado.
- Vincula cargos existentes às seis patentes: Cadete, Agente de Informação, Agente Júnior, Agente Sênior, Agente Especial e Agente Formado.
- Permite escolher o canal de análise e publicar o painel de registro em um canal selecionado.
- Permite escolher cargos autorizados a aprovar/reprovar e um cargo complementar opcional.
- Permite editar o prefixo de cada patente e o formato do apelido no próprio Discord.
- Formulário de registro com QRA e passaporte.
- Aprovação/reprovação com motivo, atribuição de cargo, apelido automático e DM ao candidato.
- Impede mais de uma solicitação pendente por pessoa no mesmo servidor.
- Salva configurações e solicitações em `data/hdpol-data.json`.

## Instalação
1. Crie a aplicação em https://discord.com/developers/applications e adicione um bot.
2. Copie o token e configure-o como variável privada `DISCORD_TOKEN` na hospedagem. Não compartilhe o token.
3. Convide o bot usando os escopos `bot` e `applications.commands`.
4. Permissões necessárias: Manage Roles, Manage Nicknames, Send Messages, Embed Links, Read Message History e Use Application Commands.
5. Na página Bot do Developer Portal, ative **Server Members Intent**.
6. No servidor, deixe o cargo do bot acima dos seis cargos de patente e de qualquer cargo que ele precise atribuir.
7. Instale as dependências com `npm install` e execute `npm start`.

## Configuração dentro do Discord
1. Use `/painel-admin` no servidor (precisa ser administrador).
2. Clique em **Configurar patentes** e vincule cada patente a um cargo existente. Repita para as seis patentes. ****.
3. Escolha o **Canal de análise**.
4. Escolha a **Equipe aprovadora** (se nenhum cargo for selecionado, somente administradores podem aprovar).
5. Opcionalmente escolha o **Cargo complementar**.
6. Edite os **Prefixos** e o **Formato do apelido**.
7. Clique em **Publicar registro** e selecione o canal público.

Formato de apelido padrão: `{prefix} | {qra} | {passaporte}`. O Discord limita apelidos a 32 caracteres. Os placeholders obrigatórios são `{prefix}`, `{qra}` e `{passaporte}`.

## Observações importantes
- O bot precisa ter Manage Roles e Manage Nicknames e seu cargo deve estar acima dos cargos gerenciados.
- A seleção de cargos existentes é feita no painel; não precisa informar IDs de cargos/canais no código.
- O token do bot continua sendo necessário para autenticação. O ID do servidor é detectado automaticamente pelo comando `/painel-admin`.
- O armazenamento inicial é um arquivo JSON local. Confirme que a hospedagem mantém os arquivos persistentes entre reinicializações; para produção com exigência maior de durabilidade, migre para banco de dados persistente.
- `Agente Formado` está configurado como uma das seis patentes selecionáveis, conforme a lista informada.

## Render
Crie um Web Service Node, build `npm install`, start `npm start`, health check `/health`. Configure DISCORD_TOKEN em Environment Variables. O servidor HTTP escuta PORT automaticamente. Não configure Interactions Endpoint URL no Discord: esta versão usa Gateway.
O plano gratuito pode suspender o serviço após inatividade e perder o JSON local. Não é adequado para operação contínua ou registros importantes. Para persistência use hospedagem com disco persistente e configure DATA_DIR para o caminho montado; para operação contínua use instância sem suspensão. Não publique o canal de análise para todos: restrinja-o à equipe autorizada. Teste com uma conta sem privilégios antes de abrir o registro.

## Atualização V3
Substitua os arquivos no GitHub e aguarde o deploy. Abra /painel-admin novamente e publique um novo painel público; exclua o antigo manualmente. O nome da aplicação no Discord Developer Portal deve ser alterado manualmente. Aprovações podem concluir sem alterar apelido quando o Discord não permite.

## V3.1 — Academia de Formação
Use `/hdpol` como administrador. Configure canal do painel, canal de presença e cargos de instrutor (opcional), depois publique. O participante informa QRA e cursos, seleciona o instrutor e a presença é publicada automaticamente, sem aprovação. Recruta e Agente em Formação foram adicionados às patentes existentes. Nenhum cargo é criado automaticamente. Rascunhos de presença expiram em 15 minutos. O armazenamento local continua sujeito às limitações do Render gratuito.
