# Plano de Implementação: Template único no EmailJS

## Origem

- Arquivo de especificação: escopo alinhado na conversa (sem `.md` de feature)
- Data do planejamento: `2026-12-06`
- Aprovação: opção 1, sem resposta às duas perguntas finais. Ficaram as recomendações: ID do template na variável `EMAILJS_TEMPLATE_ID` do servidor e os textos da tabela abaixo.
- Classificação: `fullstack` — backend, `shared/`, a tela de e-mail e a documentação. Não há mudança de schema.

---

## Resumo

Hoje cada uma das 13 mensagens de e-mail tem um template próprio no EmailJS, com o assunto, o texto e o layout escritos no painel do EmailJS. O admin cola os 13 IDs na tela. Esta entrega troca isso por **um template geral**. Ele guarda só o layout fixo: brasão e logo no topo, nome do município e da secretaria, contato no rodapé. O conteúdo de cada mensagem passa a ser montado pelo sistema e chega ao template em blocos de texto escapado: assunto, título, saudação, parágrafos, lista de dados, código em destaque e botão de link. Assim, um aviso novo de e-mail passa a ser só código, como já é no SMS. O ID do template geral fica nas variáveis do servidor, junto com o resto da conta do EmailJS.

---

## Escopo

### Dentro do escopo

- Variável de servidor `EMAILJS_TEMPLATE_ID`. A conta do EmailJS só é considerada integrada com Service ID, Public Key, Private Key e template.
- Conjunto fixo de variáveis enviado em toda mensagem (tabela abaixo).
- Textos das 13 mensagens no código, falando com o tutor, a partir dos mesmos dados que o WhatsApp e o SMS já usam.
- O envio usa sempre o template da conta. O limite de 1 envio por segundo e os códigos de resultado continuam como estão.
- Tela de e-mail sem IDs nem lista de variáveis. Ficam o selo "Integrado / Não integrado", o contrato, a linha de identificação e o liga/desliga por município.
- HTML do template geral versionado no repositório, com o passo a passo para colar no EmailJS.
- Renomeações que deixam de fazer sentido sem template por mensagem (`email-templates` → `email-uses`).

### Fora do escopo

- Editar texto em tela. Fica para a rodada 2, que vai reaproveitar o mesmo editor da rodada 2 de mensagens da central de atendimento.
- SMS e WhatsApp. O WhatsApp continua dependendo dos templates aprovados na Meta; o SMS já tem os textos no código.
- Mudar quando cada aviso é disparado, o consentimento, a cota/contrato ou quem pode ligar e desligar mensagens.
- O documento de escopo da raiz (`escopo-integracoes-notificacoes.md`).
- Criar o template no EmailJS, cadastrar a variável no Render e apagar os 13 templates antigos. Isso é com o usuário (ver Infra/Deploy).

---

## Leitura de contexto

- `/AGENT.md`
- Documentação do EmailJS: [envio pela API](https://www.emailjs.com/docs/rest-api/send/), [variáveis dinâmicas](https://www.emailjs.com/docs/user-guide/dynamic-variables-templates/), [criação de templates](https://www.emailjs.com/docs/user-guide/creating-email-templates/), [HTML em variáveis](https://www.emailjs.com/docs/faq/can-i-send-html-from-my-code/), [preços](https://www.emailjs.com/pricing/)
  - Variáveis valem em todos os campos do template, menos nas configurações.
  - `{{var}}` escapa o HTML; `{{{var}}}` injeta HTML cru, e a própria documentação diz que é inseguro.
  - Seções `{{#x}}…{{/x}}` e `{{^x}}…{{/x}}`, e laços sobre listas (`{{#lista}}{{.}}{{/lista}}`, `{{#pessoas}}{{nome}}{{/pessoas}}`). Variável não enviada vira vazio.
  - Até 50 KB de variáveis por envio, até 50.000 caracteres por template e 1 envio por segundo.
  - Planos: Free com 2 templates, Personal com 6, Professional para cima com templates ilimitados.
- `backend/src/services/email.js`, `email-templates.js`, `email-settings.js`, `email-account.js`, `email-identity.js`
- `backend/src/routes/email.js`
- `backend/src/services/notifications/dispatch-notification.js` (`tryEmail`) e `notification-message.js` (`notificationSchedule`, `rejectionNoticeFields`, `notificationRequestFields`, `registrationNoticeDetails`, `documentReviewNotice`)
- `backend/src/services/auth/auth-message-delivery.js` (`tryEmail`, `codeMinutes`, `changedFieldsText`) e `auth/code-channels.js`
- `shared/email-uses-contract.js`, `shared/email-contract.js`, `shared/server-credential-contract.js`, `shared/notification-contract.js` (`NoticeField`, `noticeDetailFields`, `NotificationLabel`), `shared/auth-contract.js` (`AuthPurpose`, `AuthCodeAction`), `shared/sms-messages-contract.js` (modelo de textos no código)
- `src/features/email/email-integration-tab.tsx`, `email-templates-table.tsx`, `use-email-settings.ts`, `email-integration-types.ts`, `src/api.ts`
- `docs/tutor-access.md`

---

## Impacto por área

### Frontend

**Tela de e-mail** (`src/features/email/`):

- `email-templates-table.tsx` vira `email-uses-table.tsx`, como o `sms-uses-table.tsx`. Ficam as colunas **Mensagem** e **Ativo**. A coluna Ativo aparece só com município selecionado, como hoje.
- O cadeado da linha passa a depender só da conta integrada (`settings.integrated`). O texto do cadeado passa a ser "Liga quando a conta de e-mail estiver integrada."
- `email-integration-tab.tsx`:
  - o card "Templates" passa a se chamar "Mensagens";
  - sai o botão "Salvar templates";
  - ficam o selo, o contrato (`MessageContractCard`), a linha "Identificação nos e-mails" e o aviso do `APP_PUBLIC_URL`;
  - o comentário do topo é atualizado para o modelo novo.
- `use-email-settings.ts`: saem os rascunhos de ID, o `editId`, o `dirty`, o `saveTemplates` e as mensagens de salvar templates. Ficam o carregamento, o erro com "Carregar novamente" e o liga/desliga.
- `email-integration-types.ts`: `EmailUseRow` fica com `key`, `kind`, `label` e `active`.
- `src/api.ts`: sai `saveEmailTemplates`. A chamada de ligar/desligar passa a usar `/email/uses/active`.

### Backend

**1. Conta** — `email-account.js` e `shared/server-credential-contract.js`
- Novo `ServerCredential.EMAILJS_TEMPLATE_ID`, validado com o mesmo `EMAIL_ID_PATTERN` do Service ID.
- `readEmailAccount` passa a devolver `templateId`.
- `isEmailAccountConfigured` exige Service ID, Public Key, Private Key e template.
- Variável ausente ou inválida deixa o e-mail como não configurado, com o aviso de log que já existe (o nome, nunca o valor).

**2. Variáveis do template geral** — `shared/email-uses-contract.js`
- `EmailVariable` passa a ser o conjunto fixo enviado em toda mensagem:

| Variável | Conteúdo |
|---|---|
| `to_email` | Destinatário |
| `subject` | Assunto |
| `sender_name` | Nome do remetente: secretaria, senão município, senão o nome da plataforma ("CastraGestão Animal", o do título da página). A recuperação de senha da equipe não tem município e usa o nome da plataforma. |
| `title` | Título dentro do e-mail (o `NotificationLabel` da mensagem) |
| `greeting` | "Olá, Maria." (ou "Olá." sem nome) |
| `paragraphs` | Lista de parágrafos (strings) |
| `details` | Lista de `{ label, value }`, só com as linhas que têm valor |
| `code` | Código de 6 dígitos, só nos e-mails de código |
| `action_url`, `action_label` | Botão, só quando houver link |
| `municipality_name`, `department_name`, `municipality_brasao_url`, `department_logo_url`, `municipality_contact`, `municipality_email` | Cabeçalho e rodapé (já existem) |

- O catálogo `emailUses` fica só com `key`, `kind`, `label` e `defaultActive`, sem `variables`. Continua sendo a lista que alimenta a tela e o liga/desliga.

**3. Textos** — novo `backend/src/services/email-message.js`
- Uma função para os avisos, que recebe o evento e a solicitação, e uma para os e-mails de acesso, que recebe a finalidade e os dados do código ou da alteração.
- As duas devolvem o conteúdo já com os nomes do `EmailVariable` (`subject`, `title`, `greeting`, `paragraphs`, `details`, `code`, `action_url`, `action_label`).
- Reaproveita o que já existe:
  - `notificationSchedule` para data, horário e local;
  - `rejectionNoticeFields` para tipo e motivo;
  - `request.document_notice` para os documentos;
  - `request.access_link?.url` para o botão de acompanhar;
  - `AuthCodeAction` para a ação dos códigos;
  - `NotificationLabel` para o título;
  - o tempo de validade calculado por `codeMinutes` e os campos alterados de `changedFieldsText`, recebidos já prontos.
- A frase "Se tiver dúvidas, fale com a equipe do município." (`rejectionGuidance`, hoje privada em `notification-message.js`) é exportada e reaproveitada, sem duplicar o texto.

Textos (falando com o tutor):

| Mensagem | Assunto | Parágrafos | Dados / extra |
|---|---|---|---|
| Solicitação registrada | Recebemos sua solicitação | "Recebemos sua solicitação." Com agendamento confirmado: "Seu agendamento está confirmado." Sem: "Ela está em análise e você será avisado a cada atualização." | Protocolo. Data, horário e local, com os rótulos "Data solicitada" e "Horário solicitado" enquanto não confirmado. Botão "Acompanhar solicitação" quando houver link. |
| Análise de documentos | Atualização nos seus documentos | "A equipe analisou os documentos da sua solicitação." "Acesse o sistema para acompanhar." | Protocolo, Documentos, Resultado |
| Agendamento confirmado | Seu agendamento foi confirmado | "Seu agendamento foi confirmado. Confira os dados abaixo." | Protocolo, Data, Horário, Local, Endereço |
| Lembrete de procedimento | Lembrete: seu atendimento é amanhã | "Seu atendimento é amanhã. Siga as orientações da equipe." | Protocolo, Data, Horário, Local, Endereço |
| Agendamento alterado | Seu agendamento foi alterado | "Seu agendamento mudou. Confira os novos dados abaixo." | Protocolo, Data, Horário, Local, Endereço |
| Não comparecimento | Registramos sua ausência no atendimento | "Registramos o não comparecimento no atendimento. Para mais informações, fale com a equipe." | Protocolo, Data, Horário, Local |
| Atendimento concluído | Seu atendimento foi concluído | "Seu atendimento foi concluído." | Protocolo |
| Solicitação indeferida | Sua solicitação não foi aprovada | "Seu pedido de {tipo} foi analisado e não foi aprovado." "Se tiver dúvidas, fale com a equipe do município." | Protocolo, Motivo |
| Recuperação de senha | Código para redefinir sua senha | "Use o código abaixo para redefinir sua senha. Ele vale por {N} minutos." "Não compartilhe este código. Se você não fez esse pedido, ignore este e-mail." | Código |
| Confirmação de contato | Código para confirmar seu e-mail | Mesmo modelo, com "confirmar seu e-mail" | Código |
| Primeiro acesso | Código para seu primeiro acesso | Mesmo modelo, com "confirmar seu primeiro acesso" | Código |
| Contato alterado | Seus contatos foram atualizados | "Os seus contatos foram atualizados: {campos}." "Se não foi você, fale com a equipe." | — |
| Dados do tutor alterados | Seus dados foram atualizados | "A equipe atualizou os seus dados de cadastro." "Se algo estiver errado, fale com a equipe." | — |

Linha de dado sem valor não entra em `details`. Mensagem sem código não leva `code`. Mensagem sem link não leva `action_url` nem `action_label`.

**4. Envio** — `email.js`
- `sendEmailTemplate` vira `sendEmail({ toEmail, message, expiresAt })`.
- O `template_id` vem de `account.templateId`.
- `template_params` é montado a partir de `Object.values(EmailVariable)`: `to_email`, a identidade e o conteúdo da mensagem. Valor ausente vira vazio; lista ausente vira lista vazia.
- Continuam iguais: a fila de 1 envio por segundo, o tempo limite, o `expiresAt` dos códigos e os códigos de resultado (`NOT_CONFIGURED`, `INVALID_RECIPIENT`, `RATE_LIMITED`, `PROVIDER_REJECTED`, `TIMEOUT`, `TRANSPORT_FAILED`).

**5. Identidade** — `email-identity.js`
- `loadEmailIdentityParams` passa a incluir `sender_name`.
- Sem município ou sem identidade legível, devolve só `sender_name` com o nome da plataforma. A identidade continua cosmética: se falhar, a mensagem vai mesmo assim.

**6. Quem dispara**
- `dispatch-notification.js` (`tryEmail`): monta a mensagem com `email-message.js` a partir do evento e da solicitação e chama `sendEmail`. A ordem de canal ligado, contato válido, identidade e cota não muda.
- `auth-message-delivery.js` (`tryEmail`): monta a mensagem de acesso com o código, os minutos ou os campos alterados e chama `sendEmail`. A regra da recuperação da plataforma (sem município, sem interruptor e sem cota) não muda.
- `auth/code-channels.js`: passa a usar `resolveEmailUse`.

**7. Liga/desliga** — `email-templates.js` vira `email-uses.js`
- `listEmailUses` devolve `key`, `kind`, `label` e `active` por mensagem, sem IDs e sem variáveis.
- `setEmailUseActive`: ligar exige só a conta integrada; desligar continua sempre permitido.
- `resolveEmailTemplate` vira `resolveEmailUse` e devolve `{ ok: true }` ou `{ ok: false, code }`, com a mesma ordem de hoje: interruptor do município primeiro (`CHANNEL_DISABLED`), depois a conta (`NOT_CONFIGURED`).
- `email-settings.js`: o `master` deixa de mudar o conteúdo das linhas. Ver se o parâmetro ainda tem uso e, se não tiver, removê-lo de `getEmailSettings` e da rota.

**8. Rotas** — `routes/email.js`
- Sai `PUT /templates`.
- `PUT /templates/active` vira `PUT /uses/active`, com a mesma permissão (`requireConfigItem(IntegrationConfigItem.EMAIL)`) e a mesma regra de município.

**9. Auditoria** — `services/audit.js`: sai `EMAIL_TEMPLATES_UPDATE`. `EMAIL_USE_UPDATE` continua.

### Banco de dados

Sem impacto esperado no schema. Os IDs ficavam na config `email_templates`, que deixa de ser lida e escrita. Como o banco é recriado do zero, não há SQL de limpeza nem tratamento para a linha antiga.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

- **Nova variável `EMAILJS_TEMPLATE_ID`** no Render e no `.env` local. O usuário cadastra; o `.env` só é alterado com ordem dele.
- **Template geral já criado no EmailJS** (o ID fica só na variável `EMAILJS_TEMPLATE_ID`), com Subject `{{subject}}`, To Email `{{to_email}}`, From Name `{{sender_name}}`, "Use Default Email Address" marcado e Reply To, Cc e Bcc vazios. O Content tem só o teste das listas e será trocado pelo HTML do `docs/emailjs-template.html`.
- **Ordem para publicar:**
  1. Criar o template geral no EmailJS: colar o `docs/emailjs-template.html`, To Email `{{to_email}}`, Subject `{{subject}}`, From Name `{{sender_name}}`.
  2. Cadastrar `EMAILJS_TEMPLATE_ID` no Render.
  3. Publicar.
  4. Conferir um envio real.
  5. Só então apagar os 13 templates antigos no EmailJS.
- Sem a variável, todo e-mail para, inclusive a recuperação de senha da equipe.
- Sem impacto de CPU, memória ou tempo de request: o envio continua o mesmo, só com outro conjunto de variáveis.

---

## Arquivos provavelmente afetados

- `shared/email-uses-contract.js`
- `shared/email-contract.js`
- `shared/server-credential-contract.js`
- `backend/src/services/email.js`
- `backend/src/services/email-account.js`
- `backend/src/services/email-identity.js`
- `backend/src/services/email-settings.js`
- `backend/src/services/email-templates.js` → `backend/src/services/email-uses.js`
- `backend/src/services/email-message.js` _(novo)_
- `backend/src/services/notifications/dispatch-notification.js`
- `backend/src/services/notifications/notification-message.js` _(só exportar `rejectionGuidance`)_
- `backend/src/services/auth/auth-message-delivery.js`
- `backend/src/services/auth/code-channels.js`
- `backend/src/services/audit.js`
- `backend/src/routes/email.js`
- `src/features/email/email-integration-tab.tsx`
- `src/features/email/email-templates-table.tsx` → `src/features/email/email-uses-table.tsx`
- `src/features/email/use-email-settings.ts`
- `src/features/email/email-integration-types.ts`
- `src/api.ts` _(só as chamadas de e-mail)_
- `docs/emailjs-template.html` _(novo)_
- `docs/tutor-access.md`
- Testes: `backend/test/email-account.test.js`, `email-templates.test.js` (→ `email-uses.test.js`), `email-routes.test.js`, `email-identity.test.js`, `auth-delivery.test.js`, `notification-dispatch.test.js`, `notification-transports.test.js`, `recovery-options.test.js`, `email-message.test.js` _(novo)_, `src/features/email/email-integration.test.tsx`

---

## O que será removido

- **Config e contrato dos IDs** (`shared/email-contract.js`): `EMAIL_TEMPLATES_CONFIG_KEY`, `normalizeEmailTemplateIds` e `validateEmailTemplateIds`, com os comentários sobre os IDs globais. `EMAIL_ID_PATTERN` fica, porque valida o Service ID e o template da conta.
- **Serviço dos IDs:** `loadEmailTemplateIds` e `saveEmailTemplateIds`. O arquivo `email-templates.js` é renomeado para `email-uses.js`; o antigo deixa de existir.
- **Rota:** `PUT /api/email/templates`. O caminho `PUT /api/email/templates/active` também sai, substituído por `/api/email/uses/active`.
- **Auditoria:** `AUDIT_ACTIONS.EMAIL_TEMPLATES_UPDATE`.
- **Variáveis por mensagem** (`shared/email-uses-contract.js`):
  - o campo `variables` de cada uso, `commonVariables`, `codeVariables` e a montagem de variáveis em `emailUse`;
  - os nomes `to_name`, `validity_minutes` e `changed_fields` do `EmailVariable`;
  - o envio dos campos de aviso soltos (`protocol`, `schedule_date`, `schedule_time`, `schedule_location_name`, `schedule_address`, `schedule_confirmed`, `tracking_url`, `document_name`, `document_status`, `request_type`, `rejection_reason`) como variáveis do e-mail. O `NoticeField` continua existindo para o WhatsApp.
- **Envio:** o nome `sendEmailTemplate`, o parâmetro `templateId` e o filtro de parâmetros por `template.variables` em `email.js`. Também o `templateId` devolvido pela resolução e repassado em `dispatch-notification.js` e `auth-message-delivery.js`.
- **Resolução:** `resolveEmailTemplate`, substituída por `resolveEmailUse`.
- **Tela:**
  - as colunas "ID do template", "Variáveis" e "Template" (Configurado/Sem template), o `Input` de ID e o `<details>` das variáveis;
  - o botão "Salvar templates", o texto `LOCK_REASON` antigo e as props `drafts`, `busy` (se ficar sem uso), `master` e `onEditId` da tabela;
  - o arquivo `email-templates-table.tsx`, substituído por `email-uses-table.tsx`;
  - em `use-email-settings.ts`: rascunhos, `editId`, `dirty`, `saveTemplates`, `savedId` e as mensagens de salvar templates;
  - em `EmailUseRow`: `variables`, `templateId` e `configured`;
  - em `src/api.ts`: `saveEmailTemplates`.
- **Documentação** (`docs/tutor-access.md`):
  - as frases sobre o master salvar o ID de cada template e escrever assunto e corpo no painel do EmailJS;
  - a referência à coluna **Variáveis**;
  - o trecho sobre `schedule_confirmed`/`tracking_url` no EmailJS;
  - os "Campos dos avisos" do EmailJS (`document_name`, `request_type`…).
  - Tudo isso é substituído pelo passo a passo do template geral.
- **Testes:** os casos sobre salvar, validar e normalizar IDs e sobre variáveis por mensagem.
- **Imports que ficarem órfãos** em todos os arquivos acima.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. **Contratos.**
   - `ServerCredential.EMAILJS_TEMPLATE_ID`;
   - `EmailVariable` com o conjunto fixo e `emailUses` sem `variables`;
   - limpeza de `shared/email-contract.js`.
2. **Conta e identidade.**
   - `readEmailAccount` com `templateId` e `isEmailAccountConfigured` exigindo o template;
   - `sender_name` em `loadEmailIdentityParams`.
3. **Textos.** Criar `email-message.js` com as 13 mensagens da tabela, reaproveitando as funções existentes e exportando `rejectionGuidance`.
4. **Envio.** `sendEmail` em `email.js`, com o template da conta e as variáveis fixas.
5. **Liga/desliga.**
   - renomear `email-templates.js` para `email-uses.js`, com `listEmailUses` enxuto, `setEmailUseActive` dependendo só da conta e `resolveEmailUse`;
   - ajustar `email-settings.js`.
6. **Quem dispara.** `dispatch-notification.js`, `auth-message-delivery.js` e `code-channels.js` montam a mensagem e chamam `sendEmail`.
7. **Rotas e auditoria.** Remover `PUT /templates`, renomear `/templates/active` para `/uses/active` e remover `EMAIL_TEMPLATES_UPDATE`.
8. **Tela.**
   - `email-uses-table.tsx` com Mensagem e Ativo;
   - `email-integration-tab.tsx` com o card "Mensagens";
   - `use-email-settings.ts`, `email-integration-types.ts` e `src/api.ts` enxutos.
9. **HTML do template** (`docs/emailjs-template.html`).
   - Montado em tabelas, até 600 px de largura, com estilo inline e o azul do sistema.
   - Tudo com `{{ }}`, nada com `{{{ }}}`:
     - cabeçalho com `{{#municipality_brasao_url}}` e `{{#department_logo_url}}`, `{{municipality_name}}` e `{{department_name}}`;
     - `{{title}}`, `{{greeting}}` e `{{#paragraphs}}<p>{{.}}</p>{{/paragraphs}}`;
     - tabela `{{#details}}{{label}} / {{value}}{{/details}}`;
     - bloco `{{#code}}{{code}}{{/code}}`;
     - botão `{{#action_url}}<a href="{{action_url}}">{{action_label}}</a>{{/action_url}}`;
     - rodapé com `{{municipality_contact}}` e `{{municipality_email}}` em seções condicionais.
10. **Documentação.** Reescrever o trecho de e-mail do `docs/tutor-access.md`: as 4 variáveis da conta, como criar o template geral (To Email, Subject, From Name, colar o HTML), que um aviso novo é só código e a ordem de publicação.
11. **Testes** (seção abaixo) e validações uma vez ao final.

---

## Regras de negócio identificadas

- Um template geral serve todas as mensagens de e-mail. O texto é do sistema; o layout é do template.
- A conta só está integrada com Service ID, Public Key, Private Key e template. Sem qualquer um deles, nenhuma mensagem de e-mail sai (`NOT_CONFIGURED`) e nenhuma pode ser ligada.
- O município continua ligando e desligando cada mensagem. A recuperação de senha continua ligada por padrão; as outras começam desligadas.
- A recuperação de senha da equipe (sem município) continua sem interruptor e sem cota, e usa o nome da plataforma como remetente.
- Dado sem valor não aparece. Código só nos e-mails de código. Botão só com link.
- Aviso novo de e-mail: entrar no catálogo `emailUses`, ganhar texto em `email-message.js` e ser disparado no ponto do evento. O liga/desliga aparece sozinho na tela.

---

## Regras multi-tenant e segurança

- O município do aviso continua vindo da solicitação (`request.municipality_id`) ou do fluxo de autenticação, nunca do cliente. A identidade (brasão, nomes e contatos) é a do município da mensagem.
- Liga/desliga: mesma permissão de hoje (`IntegrationConfigItem.EMAIL`), e o município resolvido por `pickMunicipalityId`.
- O ID do template fica no ambiente do servidor, como o resto da conta, e nunca chega à tela.
- Todo conteúdo vai com `{{ }}` (escapado). Nome do tutor, motivo do indeferimento e nome do documento nunca são interpretados como HTML. O template não usa `{{{ }}}`.
- Só os dados que já podiam ir ao tutor entram na mensagem: os mesmos de `notificationRequestFields`. Nada de CPF, endereço do tutor ou dados internos.
- O código de acesso continua indo só no e-mail da finalidade e respeitando o `expiresAt`.

---

## Validações necessárias

- `EMAILJS_TEMPLATE_ID` com `EMAIL_ID_PATTERN`. Inválido conta como ausente, com aviso no log pelo nome.
- `PUT /api/email/uses/active`: `use` conhecido e `active` booleano (como hoje). Ligar exige a conta integrada (400 "Só é possível ligar mensagens com a conta de e-mail integrada.").
- `sendEmail`: destinatário válido (como hoje). `paragraphs` e `details` sempre listas, e textos sempre strings.

---

## Testes necessários

### Frontend

- `email-integration.test.tsx`:
  - a tabela mostra Mensagem e Ativo, sem ID e sem variáveis;
  - o cadeado e o liga/desliga dependem de `integrated`;
  - o liga/desliga chama `/email/uses/active`;
  - a Ativo some sem município;
  - não existe mais o botão "Salvar templates".

### Backend

- `email-message.test.js` (novo):
  - assunto, título e parágrafos de cada uma das 13 mensagens;
  - linhas de `details` sem valor omitidas;
  - "Data solicitada" e "Data" conforme a confirmação;
  - botão só com `access_link`;
  - `code` só nos três e-mails de código, com os minutos no texto;
  - motivo e tipo do indeferimento;
  - campos alterados no "Contato alterado".
- `email-account.test.js`: integrado só com as 4 variáveis; `EMAILJS_TEMPLATE_ID` inválido conta como ausente.
- `email-uses.test.js` (antigo `email-templates.test.js`):
  - lista sem IDs e sem variáveis;
  - ligar exige a conta integrada;
  - `resolveEmailUse` mantém a ordem `CHANNEL_DISABLED` → `NOT_CONFIGURED`;
  - recuperação da plataforma sem interruptor.
- `email-routes.test.js`:
  - `PUT /uses/active` com permissão, município e validação;
  - `PUT /templates` não existe mais;
  - a resposta de `/settings` não traz IDs.
- `email-identity.test.js`: `sender_name` com secretaria, com município e sem município.
- `email.js` (no teste que já cobre o envio):
  - corpo com `template_id` da conta e todas as variáveis de `EmailVariable` (vazias quando ausentes);
  - fila de 1 por segundo e códigos de resultado mantidos.
- `notification-dispatch.test.js`, `notification-transports.test.js`, `auth-delivery.test.js`, `recovery-options.test.js`: ajustar para `sendEmail` com mensagem montada e `resolveEmailUse` sem `templateId`.

### Conferência manual (tela)

- Configurações > Integrações > E-mail:
  - o admin vê o selo, a identificação e a tabela de mensagens sem IDs;
  - o município liga e desliga as mensagens;
  - sem `EMAILJS_TEMPLATE_ID`, o selo mostra "Não integrado" e as mensagens ficam com cadeado.
- No EmailJS, depois de criar o template geral e cadastrar a variável:
  - um envio real de cada tipo (aviso com dados e botão, código, contato alterado);
  - conferir o layout final (cabeçalho, código em destaque, botão e rodapé), que brasão e logo carregam e que remetente e assunto saem certos em cada mensagem;
  - só então apagar os templates antigos.

---

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

---

## Riscos e pontos de atenção

- **Publicação sem a variável:** sem `EMAILJS_TEMPLATE_ID` no Render, todo e-mail para, inclusive a recuperação de senha da equipe. Seguir a ordem de Infra/Deploy.
- **Laços pela API REST — validado em 2026-12-06:** um envio real pela API, com `paragraphs` (lista de textos) e `details` (lista de `{ label, value }`), chegou com os três parágrafos e as duas linhas de dados. No mesmo envio, `{{subject}}`, `{{sender_name}}` e "Use Default Email Address" funcionaram, e o e-mail caiu na caixa de entrada.
- **Mudar texto exige deploy.** A edição em tela fica para a rodada 2.
- **Tamanho:** limite de 50 KB por envio. Os textos ficam muito abaixo disso. Um motivo de indeferimento fora do normal seria recusado pelo EmailJS e apareceria como `PROVIDER_REJECTED`.
- **Contrato front/back:** a resposta de `/api/email/settings` e o caminho do liga/desliga mudam juntos. Front e back vão no mesmo commit.
- **Trabalho em andamento de outro agente:** o working tree tem alterações não commitadas em `src/api.ts` (chegada/recepção e microchip). No `/finalizar`, levar só os trechos de e-mail desse arquivo.
- **Produção:** commit/push direto em `main`, sem `staging`.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada. As duas perguntas do planejamento ficaram com as recomendações: ID do template na variável `EMAILJS_TEMPLATE_ID` e os textos da tabela.

---

## Critérios de aceite

A implementação deve ser considerada pronta quando:

- O EmailJS recebe sempre o mesmo `template_id` (o de `EMAILJS_TEMPLATE_ID`) e o mesmo conjunto de variáveis, em qualquer mensagem.
- As 13 mensagens saem com assunto, título, saudação, parágrafos, dados, código e botão conforme a tabela, sem linhas vazias.
- A tela de e-mail não pede nem mostra IDs de template nem variáveis. O município liga e desliga as mensagens com a conta integrada.
- Não existe mais rota, função, config, tipo ou teste de ID de template por mensagem.
- `docs/emailjs-template.html` existe, usa só `{{ }}` e o `docs/tutor-access.md` explica como criar o template geral.
- Um aviso novo de e-mail pode ser criado só com código (catálogo + texto + disparo), sem passo no EmailJS.
- Typecheck, testes do front, testes do back e build passando.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito.
- Não alterar o `.env`. A variável `EMAILJS_TEMPLATE_ID` é cadastrada pelo usuário.
- Textos em português falando com o tutor, sem negrito no conteúdo e sem emoji.
