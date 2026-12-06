# Acesso do tutor — fase 5

Contas de tutor são municipais; não há migração de contas antigas nem compartilhamento automático de solicitações por CPF.

## Schema

As tabelas e restrições do acesso do tutor (`tutor_profiles`, `auth_challenges`, `auth_rate_limits` e as regras de e-mail de `users`) fazem parte do esquema de `backend/src/db/migrations.js`, criado no boot.

O esquema mantém a unicidade global de `users.email` para contas internas e permite valor nulo somente para tutores. CPF e contatos do tutor ficam em `tutor_profiles`, com unicidade de CPF no município e FK de correspondência municipal.

O runtime continua usando o entrypoint `pg` existente, com queries parametrizadas, validação de município e transações explícitas nos repositories. Não presumir RLS automático ou Drizzle; nenhum ORM novo foi instalado nesta fase.

## Templates de autenticação

Todo e-mail sai por um único template do EmailJS. A conta e o template vêm das variáveis do servidor (`EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY` e `EMAILJS_PRIVATE_KEY`, esta obrigatória); sem qualquer uma delas o e-mail fica como não integrado. Na aba E-mail (Configurações > Integrações), cada município só liga ou desliga cada mensagem, e o ícone de olho ao lado mostra o texto dela com dados de exemplo. A recuperação de senha por e-mail vem ligada por padrão; as demais finalidades vêm desligadas e só ligam com a conta integrada. As finalidades de e-mail são estas:

| Finalidade | Uso |
| --- | --- |
| `password_reset` | Código de recuperação para o contato cadastral escolhido, inclusive ainda não confirmado |
| `verify_email` | Código enviado exclusivamente ao e-mail novo |
| `verify_phone` | Código enviado exclusivamente ao telefone novo (não tem e-mail) |
| `request_tracking` | Código de primeiro acesso enviado pelo canal escolhido ao contato do tutor que está na solicitação |
| `contact_changed` | Aviso de alteração ao contato anterior confirmado |

**Template geral no EmailJS.** O layout fica em [`docs/emailjs-template.html`](emailjs-template.html): brasão e logo no topo, remetente e município, título, saudação, parágrafos, código em destaque, dados, botão e contato no rodapé. Para criar o template:

- **Subject** `{{subject}}`, **To Email** `{{to_email}}`, **From Name** `{{sender_name}}`, **Use Default Email Address** marcado e **Reply To**, **Cc** e **Bcc** vazios. **Auto-Reply** desligado, nenhum anexo e **Save Contacts** desmarcado (senão o EmailJS guarda os e-mails dos tutores).
- Em **Content**, abra **Edit Content**, use o editor de código e cole o HTML. Use só `{{ }}`: o EmailJS escapa o texto, e `{{{ }}}` injetaria HTML.
- Cadastre o Template ID (aba **Settings**) na variável `EMAILJS_TEMPLATE_ID`.

O sistema escreve o conteúdo de cada mensagem em `backend/src/services/email-message.js` e envia sempre as mesmas variáveis do [catálogo](../shared/email-uses-contract.js): `subject`, `sender_name`, `title`, `greeting`, `paragraphs` (lista de textos), `details` (lista de `{ label, value }`), `code`, `action_url`, `action_label` e a identidade do município (`municipality_name`, `department_name`, `municipality_brasao_url`, `department_logo_url`, `municipality_contact` e `municipality_email`). O que a mensagem não usa vai vazio e o bloco fica fora do e-mail. O remetente é a secretaria, senão o município. Os links públicos do brasão e do logo dependem de `APP_PUBLIC_URL`.

**Aviso novo de e-mail.** Entra no catálogo `emailUses`, ganha o texto em `email-message.js` e é disparado no ponto do evento; o liga/desliga aparece sozinho na aba E-mail. Não há passo no EmailJS.

A recuperação de senha de equipe global (sem município) usa o mesmo template, sem interruptor e em nome da plataforma. Sem a conta integrada, o e-mail fica indisponível. Não editar `.env` para esta configuração.

WhatsApp reutiliza ativação, credenciais e cota municipais; o token vem da variável `WHATSAPP_TOKEN_...` escolhida para o município. Templates devem estar aprovados para a finalidade e corresponder aos componentes esperados pelo adapter:

- Aviso de contato: corpo com nome.
- Código: corpo com código e botão de autenticação/cópia com o mesmo código.

Confirmar o formato aceito pelo template configurado antes de qualquer teste real autorizado. Não usar template de agenda para enviar credenciais nem inserir senha/código no resolver de variáveis operacionais.

Mensagens de segurança não são avisos de agenda/documentos e não alteram o opt-out da solicitação. Os contatos do tutor que estão na solicitação vão para o perfil quando a conta nasce, no primeiro acesso, independentemente do acompanhamento operacional; só o contato que recebeu o código nasce confirmado. A recuperação pode usar os contatos ainda não confirmados; a conclusão correta confirma somente o contato utilizado.

**Contato do tutor e avisos.** O formulário público e o preenchido pela equipe são o mesmo componente e têm os mesmos quatro passos: Você, Animal, Agenda e Documentos (no balcão, os documentos são opcionais e não há termo do tutor). As perguntas do passo "Você" são cards grandes, sem resposta marcada, e cada resposta vira uma linha com "Alterar". No público o passo abre com "Como deseja solicitar?": "Primeira solicitação" segue no formulário e "Animal já cadastrado" abre o login do tutor (não há mais tela separada para essa escolha; "Solicitar procedimento", "Agendar castração" e o mutirão abrem o formulário direto). Depois vem "Esse animal tem alguém que cuida dele?". Os passos Animal, Agenda e Documentos falam com o tutor ("Agora, conte sobre o animal", "Escolha o melhor dia para o atendimento", "Quase lá! Faltam só os documentos"), com pouco texto nas caixas de anexo, e o formulário usa o azul do design system no lugar do verde. Com tutor, pede os dados do responsável e o contato: o celular é obrigatório e o e-mail é opcional (mas válido quando informado). Celular é número completo: 11 dígitos, DDD e o 9 (`shared/phone-contract.js`, a mesma regra do envio de SMS); o servidor também exige, quando o tutor é exigido, salvo para tutor logado (vale o perfil). A edição do tutor no atendimento também não deixa apagar o celular. O contato de um usuário da equipe nunca vem preenchido no formulário: só o de um tutor logado. Logo abaixo dos contatos vem "Quer receber avisos sobre esta solicitação?": o "Sim, quero" nomeia os canais usados (o celular só entra se o município usa canal de telefone) e fica travado enquanto não houver contato que o município alcance. Sem tutor, o passo só pergunta "Quer receber avisos sobre esta solicitação?" e, se a resposta for sim, pede celular e/ou e-mail (ao menos um); nada do tutor é enviado. Tutor logado ou animal já cadastrado não responde as duas primeiras: o passo mostra os contatos do cadastro e a pergunta dos avisos. Em todos os casos "Próximo" exige as respostas do passo. O acompanhamento salvo continua `{ enabled, email, phone }`, e o servidor aceita "ao menos um contato" (e-mail válido, ou celular quando há canal de telefone). Só essa resposta decide se o cadastro pede o tutor, no formulário e no servidor: são dois valores fixos (`AnimalTutorship`, em `shared/request-tutorship-contract.js`, guardados como `animal_com_tutor` e `animal_sem_tutor` em `workflow_data.tutorship` da solicitação e em `metadata.tutorship` do animal), sem resposta vale "com tutor" e qualquer outro valor é recusado. Não existe mais configuração de tipos de identificação nem interruptores de etapa por tipo: o município não liga nem desliga o tutor, a agenda ou os documentos, e os tipos de solicitação não dispensam o tutor. Um animal cadastrado cuja resposta não seja um dos dois valores fica bloqueado até a equipe conferir o cadastro.

**Declaração, requerimento e tela final.** O texto da declaração que o tutor aceita (que o botão "Ler" do formulário mostra em texto) e a página 2 do requerimento (PDF) saem de um só módulo, `src/features/request-document/request-declaration.ts`: nove cláusulas em dois grupos e as orientações do dia do atendimento, com o nome do município da solicitação ("município de X"), nunca o que o tutor digita. Os textos são jurídicos: a revisão deles é do município. No pedido web o aceite fica registrado com o horário do servidor (`signed_at`, que nenhuma rota aceita do navegador nem deixa editar) e o requerimento mostra o "Registro de aceite eletrônico"; o pedido de balcão não tem aceite, e a declaração sai com a linha para o tutor assinar no papel. A tela final é a mesma na página pública e no modal do balcão (`RequestDoneCard`): "Recebemos sua solicitação! Ela está em análise.", o protocolo, o resumo dos avisos e o botão "Baixar requerimento"; a página pública mostra também "Acompanhar pedido", que abre a consulta com o protocolo preenchido. O tutor logado ("Animal já cadastrado") termina na mesma tela. Público e balcão montam o envio no mesmo ponto do formulário: o balcão acrescenta as observações internas e a origem, o público acrescenta o termo; só o público exige o termo e os documentos obrigatórios, e a agenda é exigida pelos dois.
**Documentos do município.** Requerimento, receita, troca de tutor, registro de óbito, prontuário do animal e relatório do processo seguem um padrão único (`src/features/municipal-documents/`): cabeçalho com brasão, Estado, Prefeitura, secretaria e logo do município, faixa com o protocolo e a data de emissão (a receita traz também o seu número) e o rodapé "Proteção animal". Protocolo e receita são numerados por município e por ano (`000001/2026`, sem prefixo) na tabela `document_counters`, dentro da transação que cria o pedido ou salva a receita; o protocolo é único por município, e cada receita salva de novo ganha número novo.

O código de confirmação de telefone e o aviso de contato alterado tentam WhatsApp e SMS no mesmo telefone. O aviso de contato alterado mantém o e-mail como reserva. O aviso **Dados do tutor alterados** tenta WhatsApp e usa o e-mail de reserva. Na recuperação de senha e no primeiro acesso, o código vai pelo canal escolhido entre os disponíveis.

## Acompanhar solicitação

A consulta é pública. Informe o número do protocolo no município selecionado. A página abre pelo menu, pelo comprovante com protocolo preenchido ou pelo link do aviso de solicitação registrada (`/?m=<slug do município>&acessar`). O link seleciona o município pelo slug.

`GET /api/request-access/status?municipalityId=<id>&protocol=<protocolo>` retorna `protocol`, `status` e `events` com o tipo e o dia de cada movimentação pública. A busca exige município ativo e protocolo correspondente. Atende pedidos de procedimento, com ou sem tutor, inclusive do balcão. Trocas de tutor e óbitos ficam fora da consulta. A resposta usa `Cache-Control: no-store` e o endpoint limita tentativas por origem.

## Minha área e primeiro acesso

**Acessar minha área** abre o login do tutor na tela de acompanhamento. O login habitual usa CPF e senha. **Primeiro acesso** confirma o contato informado na solicitação antes de criar a senha. **Esqueci minha senha** abre a recuperação existente. A área logada apresenta os animais, os detalhes dos pedidos do tutor e o download dos requerimentos autorizados.

O envio de uma solicitação permite guardar o comprovante. A conta do tutor é criada quando ele confirma o código e define uma senha no primeiro acesso.

- `GET /request-access/channels?municipalityId=`: os canais que podem levar o código no município (`email`, `whatsapp`, `sms`), cada um só enquanto a mensagem "Primeiro acesso" (`request_tracking`) estiver disponível nele: e-mail com a conta integrada, o interruptor ligado e contrato vigente; WhatsApp pronto, com o template ativo e aprovado e contrato vigente; SMS integrado, com contrato vigente e a mensagem ligada. Leitura sem efeito, que depende só do município e nada diz sobre um CPF.
- `POST /request-access/challenges` `{ municipalityId, cpf, channel }` (`channel` é `email`, `whatsapp` ou `sms`): limites por CPF+origem, por CPF por hora e por canal+CPF a cada 60 s, todos pelo que foi digitado; um canal que o município não oferece recebe 400. A solicitação de referência é a mais recente de procedimento, de município ativo, com o CPF digitado e um contato do tipo escolhido (e-mail do tutor, ou celular para WhatsApp e SMS). O código vai em segundo plano, só pelo canal escolhido, e guarda o tipo do contato (`email`, ou `whatsapp` para telefone, mesmo quando foi por SMS). A resposta é a mesma em todos os casos e o CPF nunca vai em mensagem.
- `POST /request-access/challenges/:id/confirm` recebe `code` e `cpf`. Depois da validação, retorna `token`, `expiresIn` e `accountExists`. O token de 15 minutos autoriza criar a senha e carrega o vínculo com o contato confirmado. A operação é auditada como `REQUEST_ACCESS_GRANTED`.
- `POST /request-access/password` (Bearer) `{ password }`: em transação, com lock por município+CPF, cria o usuário `tutor` sem troca obrigatória e o perfil com nome, CPF, contatos e endereço da solicitação de referência; confirma só o contato que recebeu o código (e só se ele ainda for o da solicitação); liga até 20 solicitações com o mesmo CPF, município e contato que ainda não têm tutor, e seus animais sem tutor (`requests.tutor_id` e `animal_tutors`), e devolve a sessão como o login. CPF que já tem conta, ou solicitação de referência que já tem tutor, recebe 409 e a página mostra "Entrar"; nada é criado nem ligado. Auditado como `TUTOR_ACCOUNT_CREATED`, sem senha nem contato.

Tutores atendidos no balcão que nunca acessarem ficam sem conta, de propósito.

## Aviso "Solicitação registrada"

O evento `request_registered` sai após o cadastro público ou no balcão, quando o solicitante aceitou os avisos (`followUp.enabled === true`). E-mail e WhatsApp usam o protocolo, o horário solicitado quando houver reserva e a situação da análise. Quando há endereço público configurado, o aviso de um procedimento elegível inclui um link para acompanhar pelo protocolo. O SMS informa o protocolo e a situação da análise. As tentativas ficam no histórico.

No e-mail, a data e o horário aparecem como "solicitados" até o agendamento ser confirmado, e o botão **Acompanhar solicitação** só aparece quando há link de acompanhamento.

## Entrada e recuperação

- O botão público **Entrar** abre o acesso da equipe. **Animal já cadastrado** e **Acessar minha área** abrem o login de tutor.
- O tutor usa o município já escolhido na página. Contas globais da equipe preservam o acesso sem município.
- Senhas manuais aceitam no mínimo 6 caracteres, sem composição obrigatória, e no máximo 72 bytes UTF-8. Senhas temporárias existem só na equipe (gestor criado com o município, protetor/ONG aprovados): continuam aleatórias e exigem primeira troca. O tutor cria a própria senha no primeiro acesso.
- `POST /auth/recovery-options` recebe `identifier`, `audience` e `municipalityId` do contexto. Retorna `recoveryToken` e `options` com IDs opacos, canal e destino mascarado. Não envia mensagens nem invalida códigos existentes.
- E-mail compartilhado por mais de um tutor retorna `CPF_REQUIRED`; o usuário deve informar CPF, sem lista de titulares. Nenhuma opção é oferecida quando não há contato/canal disponível.
- `POST /auth/forgot-password` recebe `recoveryToken`, `optionId`, audiência e município. O servidor revalida identidade, revisões, contato e integração. O desafio é vinculado ao canal/destino por envelope versionado em `destination`, protegido pelo HMAC existente.
- Identificador de escolha expirado ou invalidado retorna `RECOVERY_OPTIONS_EXPIRED`; a interface limpa código/senhas e permite consultar os contatos novamente com o identificador preenchido.
- O envio e o reenvio usam somente a escolha explícita. Falha de WhatsApp/SMS não envia e-mail automaticamente. O SMS só aparece com o canal da plataforma ativo, um `SMS_TOKEN` de produção no servidor, o município com contrato de SMS vigente e com saldo no mês e a mensagem de recuperação de senha ligada para o município (ela vem ligada por padrão); desativado, incompleto, em homologação, sem contrato ou saldo, ou com a mensagem desligada, não aparece. O e-mail só aparece com saldo no contrato de e-mail do município; a equipe sem município recupera por e-mail sem depender de contrato.
- `POST /auth/reset-password` mantém o contrato de confirmação. Desafios antigos sem vínculo de destino exigem reiniciar a recuperação. Sucesso confirma apenas o contato usado, altera senha, invalida sessões e registra auditoria na mesma transação.
- Códigos valem 600 segundos, reenvio tem cooldown de 60 segundos e cada desafio admite 5 tentativas. Limites persistentes também abrangem consulta, conta e origem. `serverNow`, `expiresAt` e `retryAt` orientam o relógio sem mostrar contadores na interface.
- A etapa final mostra código, nova senha, confirmação e ações necessárias. Após sucesso, retorna ao login da mesma origem, sem autenticação automática.

## Meu perfil

**Meu perfil** abre um modal na área do tutor. **Editar dados** libera nome, e-mail, telefone e endereço. O CPF fica em leitura. O mesmo formulário tem os campos opcionais **Nova senha** e **Confirmar nova senha**. A sessão aberta autoriza **Salvar alterações**.

- `GET /auth/tutor/profile` devolve o cadastro e sua versão. `PATCH /auth/tutor/profile` recebe a versão e os campos editados entre `name`, `email`, `phone`, `address`, `neighborhood`, `city`, `state` e `cep`, além de `password` quando o tutor preenche a nova senha. O servidor usa o titular e o município da sessão e devolve 409 se o perfil mudou desde a leitura. O cadastro e a senha são gravados na mesma transação. Ao trocar a senha, a resposta inclui `session` com o novo token e as sessões anteriores são encerradas.
- **Dados do tutor** no Processo lê o cadastro atual quando há conta vinculada. Solicitações novas usam o perfil atualizado. Quando o tutor altera um contato, a confirmação anterior é retirada e o novo destino passa a valer para os avisos autorizados de solicitações em andamento. O requerimento aceito preserva os dados registrados no aceite.
- O aviso **Contato alterado** é disparado pelo fluxo de confirmação por código. O botão **Salvar alterações** de **Meu perfil** grava os novos contatos diretamente.

## Análise e correção de documentos

Na aba **Análise de documentos**, a equipe marca **Deferir** ou **Indeferir**, informa a justificativa do indeferimento e clica em **Salvar**. Um salvamento registra o lote de decisões no histórico e gera um aviso **Análise de documentos**.

Em **Minhas solicitações**, o tutor usa **Enviar documento corrigido** para substituir a versão indeferida no mesmo protocolo. A ação `POST /requests/:id/documents/:attachmentId/replacement` recebe `{ fileName, dataUrl }` e valida o titular, o município, a situação do pedido e a versão atual do anexo. A nova versão fica **Pendente de análise**. Ao abrir o processo, a equipe lê a versão corrente por `GET /requests/:id`. A agenda é liberada quando todos os documentos obrigatórios são deferidos. Na consulta pública, os movimentos dos documentos mostram a situação geral e a data.

O indeferimento do pedido inteiro usa a situação **Indeferida** e aciona **Solicitação indeferida**. A migration de `requests.status` deve ser aplicada com autorização explícita antes de escrever a nova situação no ambiente.

**Campos dos avisos.** No e-mail, **Análise de documentos** mostra os documentos e o resultado, e **Solicitação indeferida** cita o tipo do pedido no texto e mostra o motivo, sempre com o protocolo quando houver. No WhatsApp, vincule `castracao_documentos_analisados` conforme os campos do modelo cadastrado. O campo `request_identification` do WhatsApp reúne tipo e protocolo quando houver. O SMS usa o texto curto do catálogo.

## SMSMais em Configurações → Integrações → SMS

A conta do SMSMais é da plataforma: o token fica na variável `SMS_TOKEN` do servidor, e o SMS está **integrado** quando ela guarda um token de produção (um token `sbx_` de homologação conta como não integrado). Não há liga/desliga da plataforma nem do município: o SMS envia quando está integrado, o contrato do município (abaixo) está ligado e vigente e a mensagem está ligada. A aba mostra "Integrado / Não integrado" ao lado do título; para o master, o card **Teste de envio** (`POST /sms/test-message`), o card do contrato e as **Mensagens**: uma tabela com os usos, o exemplo do texto (com o nome do município) e o interruptor de cada um, que quem tem a permissão `sms_settings` (ou a administração global) liga e desliga. `GET /sms/settings` devolve a quem pode ver a aba só `{ integrated, municipalityName, uses }`. A leitura pública `GET /sms/availability?municipalityId=` devolve só `{ active }` (integrado e município com contrato ligado e vigente), para o formulário de acompanhamento saber se pode pedir telefone.

O token nunca é gravado no banco nem devolvido, nem em parte. Trocar o token no Render vale no próximo reinício. A leitura, a disponibilidade, o teste e o envio conferem o token a cada uso.

**Usos.** Os três canais compartilham 12 mensagens na mesma ordem. Solicitação registrada, Análise de documentos, Agendamento confirmado, Lembrete de procedimento, Agendamento alterado, Não comparecimento, Atendimento concluído, Solicitação indeferida, Recuperação de senha, Confirmação de contato, Primeiro acesso e Contato alterado. WhatsApp e e-mail também oferecem **Dados do tutor alterados**. Cada mensagem de SMS tem um interruptor por município em `sms_active_uses` (`PUT /sms/uses/active`, auditado como `SMS_USE_UPDATE`). Só a recuperação de senha vem ligada. Ligar um uso exige o SMS integrado. Os avisos do processo saem em paralelo pelos canais ativados que têm integração, cota e contato consentido. O formulário pede telefone quando o WhatsApp ou o SMS está disponível no município.

**Lembrete de procedimento.** O backend procura procedimentos confirmados para o dia seguinte a cada 15 minutos, das 9h às 20h no horário de Brasília. Cada visita da solicitação recebe uma tentativa por canal ativo, registrada antes do envio para evitar duplicatas. No SMS, ative a mensagem. No e-mail, ligue a mensagem: o texto, a data, o horário, a unidade e o endereço vêm do sistema. No WhatsApp, sincronize e ative o template aprovado `lembrete_agendamento_procedimento`. Os campos padrão do WhatsApp são, em ordem, nome do tutor, protocolo, data, horário e local.

**Textos.** Os SMS são definidos em `shared/sms-messages-contract.js` e começam pelo nome do município. Com acentos, cada SMS leva até 70 caracteres. Textos maiores seguem em partes de 67, com limite de três partes. Os modelos de código exigem seis dígitos válidos e informam a validade. A recuperação envia, por exemplo, `Içara: use o código 123456 para redefinir sua senha. Válido por 10 minutos. Não compartilhe.`

O adapter usa `POST https://smsmais.com/send`, Bearer no header, uma mensagem por envio e referência externa correspondente ao ID da mensagem (o ID do desafio nos códigos, um UUID novo nos avisos). A resposta só é aceita se o texto, o destino e a referência devolvidos forem os enviados. Não usa o endpoint individual que retém mensagens sem saldo para disparar após recarga. Aceite do provedor não é entrega nem verificação do telefone. Sem saldo, token inválido, rejeição ou timeout retornam falha segura sem troca de canal ou retry automático.

Tokens `sbx_` deixam o SMS como não integrado e não enviam. O sandbox do fornecedor pode enviar SMS real ao celular verificado da conta; os testes do projeto usam transportes simulados. Nenhum webhook ou URL pública é necessário. Com os textos maiores dos avisos, confirmar com um token real que o provedor devolve o texto sem alteração antes de ligar os avisos.

**Contrato de mensagens.** Os três canais (WhatsApp, SMS e e-mail) têm o mesmo contrato por município, nas chaves `whatsapp_quota`, `sms_quota` e `email_quota`: limite mensal, início, fim, o liga/desliga do contrato (`enabled`, ausente conta como ligado) e o uso do mês, contado no calendário de São Paulo. O liga/desliga do contrato é o único de cada canal. O estado do contrato (`ContractState`: sem contrato, desativado, fora do período ou vigente) vem calculado do servidor. Cada tentativa de envio gasta uma mensagem do canal; sem plano, desligado, fora da vigência ou com o mês esgotado, o envio é bloqueado (`quota_unavailable`) e os outros canais seguem. O teste de envio de SMS e a recuperação de senha da equipe global, sem município, não gastam contrato. Só o master grava o contrato (`PUT /message-quota/:channel`, auditado): ligar grava o limite e as datas digitados com `enabled: true`, desligar grava o contrato guardado com `enabled: false`; com o contrato ligado, os campos ficam travados na tela. Quem tem a permissão do canal lê só o contrato do próprio município (`GET /message-quota/:channel`) e vê, no card "Contrato e cota" acima das mensagens, o estado e a contagem do mês. Municípios sem contrato não enviam pelo canal até o contrato ser cadastrado e ligado.

**Quem faz o quê nas integrações.** O admin (master) faz a integração: cadastra as credenciais nas variáveis do servidor (Render), testa o SMS e o WhatsApp, cria o template geral do e-mail no EmailJS, define os IDs e a key do token do WhatsApp de cada município (sem key, o WhatsApp fica fora de uso), sincroniza os templates do WhatsApp e cuida do contrato de cada canal, cujo liga/desliga é o único do canal. Com o contrato desligado o canal não envia, some da recuperação de senha e o formulário de acompanhamento não pede telefone por ele. Nenhuma tela e nenhuma resposta trazem parte de token ou key: cada aba mostra só "Integrado / Não integrado". O suporte só lê. Ligar e desligar os tipos de mensagem é configuração do município: vale para quem tem o item do canal (`whatsapp_settings`, `sms_settings` ou `email_settings`) no grupo de permissões, e o contador do contrato segue a mesma permissão. O servidor confere o grupo (`castragestao:teams` e `permission_groups` do município do usuário, achando o usuário por id ou e-mail); grupo inativo ou ausente vale como sem grupo, e sem grupo só o gestor passa. O grupo padrão "Acesso total" inclui os três itens. O admin global começa sem município selecionado ao logar: a escolha do filtro vale só durante a sessão.

Referências do contrato: [API SMSMais](https://smsmais.com/api-sms) e [OpenAPI](https://smsmais.com/doc/openapi.yaml). O usuário obtém a credencial no painel do fornecedor e a cadastra nas variáveis do servidor (Render); nunca a registra no código, no banco ou na conversa.

**Templates do WhatsApp.** Cada mensagem tem seu próprio template. Use `castracao_<mensagem>`, com `_v<n>` opcional, ou o nome `lembrete_agendamento_procedimento` para lembretes. Os três códigos usam `castracao_codigo_recuperacao_senha`, `castracao_codigo_confirmacao_contato` e `castracao_codigo_acesso_solicitacao`. São templates de autenticação com botão de copiar, preenchido com o mesmo código do corpo. Contato alterado e Dados do tutor alterados usam templates de utilidade. O sistema reconhece `castracao_dados_tutor_alterados` e preenche `{{1}}` com o nome do tutor. O template antigo `castracao_agendamento_cancelado` e seus vínculos ficaram fora dos usos disponíveis. A análise de documentos fica registrada no processo.

Em **Configurar template**, a categoria da Meta determina as finalidades disponíveis. Cada aviso mostra os campos de corpo que ele pode usar. Para abrir um endereço, configure um botão com URL fixa na Meta. Ao editar um vínculo antigo, confira a ordem de cada número com o texto da Meta e preencha os campos que estiverem vazios.

## Segurança e operação

Nas ações de processo, a resposta traz `notificationResults` com o resultado de cada canal. `notificationDispatchFailed` informa uma falha geral de envio e `notificationHistoryFailed` informa uma falha ao registrar os resultados. A interface mostra o resultado da ação e as ocorrências do envio no mesmo aviso. O aceite do provedor indica que a mensagem foi recebida para envio.

- O tutor não recebe senha: cria a própria no primeiro acesso, depois de provar CPF e código. A resposta de `POST /requests` traz só a solicitação.
- O código de primeiro acesso fica vinculado ao CPF e ao contato da solicitação usada no envio. Se um desses dados mudar, solicite um novo código.
- CPF repetido anonimamente não redefine senha nem associa solicitações existentes; o primeiro acesso liga só as solicitações do CPF com o contato que recebeu o código. O acesso usa a identidade autenticada no município.
- Primeiro login da equipe com senha temporária exige troca de senha antes de acessar dados; token restrito não equivale a sessão comum.
- Troca de senha, recuperação e desativação invalidam sessões antigas pelo estado persistido.
- No Render, mantenha o mesmo `JWT_SECRET` entre deploys para que as sessões ativas continuem válidas até a expiração. `ADMIN_EMAIL` e `ADMIN_PASSWORD` criam a conta inicial se o e-mail ainda estiver livre. Para uma conta existente, use a troca ou a recuperação de senha no sistema.
- Mantenha `DATABASE_URL` apontando para o mesmo banco de produção e preserve o valor de `CONFIG_ENCRYPTION_KEY` entre deploys: a chave de IA é salva cifrada no PostgreSQL.
- As credenciais das integrações ficam só nas variáveis do servidor: `SMS_TOKEN`, `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `APP_PUBLIC_URL` e uma `WHATSAPP_TOKEN_<NOME>` por conta da Meta. A tela do WhatsApp de cada município escolhe uma delas pelo nome; só nomes com esse prefixo podem ser escolhidos ou lidos, e vários municípios podem usar a mesma. Variável ausente ou inválida deixa o canal como não configurado e gera um aviso no log com o nome, nunca o valor.
- Códigos expiram, têm limite de tentativas e são consumidos atomicamente. Reenvio não oferece tentativas ilimitadas.
- Limites por origem usam `req.ip`, sem confiar em um `X-Forwarded-For` arbitrário. Em implantação atrás de proxy, o operador deve validar a topologia antes de configurar proxies confiáveis; sem isso, o limite de origem pode agrupar clientes do mesmo proxy. Limites por conta/finalidade continuam persistentes.
- A equipe corrige os dados do tutor e define uma senha nova na aba "Dados do tutor" do atendimento (`GET`/`PUT /auth/request-tutor/:requestId`). Exige equipe interna do município da solicitação; o CPF não muda; a senha digitada vale como está, sem troca obrigatória, e não vai para o log. Sem auditoria (`TUTOR_DATA_UPDATE`), a operação não se efetiva.
- Após gravar uma alteração na conta pela aba **Dados do tutor**, o sistema tenta enviar o aviso **Dados do tutor alterados** para um contato que já estava confirmado. A mensagem usa o nome anterior do tutor. A falha de envio preserva a alteração gravada.
- Operações de agenda exigem equipe interna/global. Operações e listas privadas de adoção preservam os papéis de operador já existentes, excluindo tutor. Catálogo e registro público de interesse retornam apenas dados públicos do animal e contagem agregada, sem os contatos de outros interessados.
- Leituras de equipe, permissões, templates de autenticação e cota são administrativas; tutor não pode gravar configurações ou consultar listas de credenciais. Eventos de recuperação e troca de contato podem ser filtrados na auditoria municipal.
- Senhas/códigos não pertencem a logs, histórico, PDFs, analytics, localStorage ou objetos de solicitações/credenciamentos.
- Aceite pelo provedor não confirma entrega. Não há fila durável ou reenvio automático; uma resposta perdida exige recuperação, sem regenerar segredo de conta existente.

## Validação antes de publicar

Executar testes, typecheck, build e as revisões de código/segurança da fase. Testes usam banco e transportes simulados, sem executar `server.js` ou a migration.

Conferir a consulta de protocolos nos municípios selecionados, o primeiro acesso por código, o login de tutor, os requerimentos e a recuperação. Usar transportes simulados nos testes.
