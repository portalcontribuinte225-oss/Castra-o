# Plano de Implementação: Central de Atendimento WhatsApp

## Origem

- Arquivo de especificação: `central_atendimento/prompt_central_atendimento_whatsapp_definitivo.md`
- Análise e decisões do usuário: `central_atendimento/analise_central_atendimento.md` (seção "Decisões do usuário")
- Protótipo: `central_atendimento/central_atendimento_whatsapp_referencia.html` (vale só o uso da central; menu, cores e estilos seguem o padrão do sistema; os controles de demonstração não entram)
- Data do planejamento: `2026-11-29`
- Classificação: `frontend + backend + database`. O banco ganha tabelas novas e um ajuste em `whatsapp_messages`; no back mudam o webhook e o envio e entram rotas novas; no front entram a tela, o item no menu, a seção de permissões e o campo de cor do setor.

---

## Resumo

A central de atendimento humano usa o webhook do WhatsApp, que já está em produção, e reúne lista de atendimentos, chat e detalhes. Cada card da lista é um **atendimento** com protocolo próprio, tirado da mesma sequência de protocolos das solicitações. Uma mensagem que chega depois do encerramento abre um atendimento novo. Quem vê o quê e quem faz o quê é decidido por uma seção nova de permissões no grupo. O setor ganha uma cor de identificação, cadastrada no próprio setor. O atendente responde com texto, anexo e o modelo "Retomar atendimento" fora da janela de 24h. As notificações passam a ser gravadas com o texto, para aparecerem no histórico.

---

## Escopo

### Dentro do escopo

- Item **Atendimento WhatsApp** no rodapé fixo do menu lateral, acima da linha que separa o card do usuário; também no menu recolhido (só ícone, com nome acessível).
- Tela em três regiões: lista (esquerda), chat (centro) e detalhes (direita, recolhível). No celular, alterna lista e chat, e os detalhes abrem por cima. Sem rolagem horizontal.
- Filtros **Situação** e **Responsável** lado a lado, logo abaixo da busca.
- Card com faixa do setor, avatar, nome, hora, prévia, não lidas, situação e quatro ações: **Assumir**, **Transferir**, **Pré-visualizar** e **Encerrar**.
- Chat com histórico do contato (todos os atendimentos, com uma linha separando cada um), carregando o período recente e liberando o mais antigo ao rolar para cima.
- Campo de mensagem único com anexo, envio de texto e envio do modelo "Retomar atendimento" fora da janela.
- Detalhes com contato, setor, responsável, situação, protocolo do atendimento, botão Reabrir (só quando encerrado), solicitações e animais ligados pelo WhatsApp e histórico administrativo.
- Seção **Central de atendimento** no modal do grupo de permissões, com 9 permissões.
- Campo **Cor de identificação** no modal de criar/editar setor.
- Gravação das mensagens enviadas (central e notificações) com o conteúdo.
- Uso novo "Retomar atendimento" na tela de modelos do WhatsApp.

### Fora do escopo

- Respostas rápidas (ficam para depois).
- "Marcar como não lida" (era só da demonstração).
- Robô, IA, menu automático, código por mensagem, mudanças no WhatsApp Flow e registro de solicitação pelo WhatsApp.
- Vínculo manual de solicitação ao atendimento pelo atendente.
- Iniciar conversa com quem nunca escreveu.
- Barra de indicadores ou filtros acima da área de trabalho, filtro de unidade e tela de cores separada.
- Plataforma externa, banco ou serviço paralelo, SSE/WebSocket.
- Exclusão automática de mensagens (retenção).

---

## Leitura de contexto

Arquivos lidos para esta análise:

- `/AGENT.md`
- `central_atendimento/prompt_central_atendimento_whatsapp_definitivo.md`
- `central_atendimento/analise_central_atendimento.md`
- `central_atendimento/central_atendimento_whatsapp_referencia.html` (trechos de comportamento)
- `backend/src/db/sql/2026-11-29-whatsapp-webhook.sql`, `backend/src/db/migrations.js` (`runMigrations`)
- `backend/src/services/whatsapp-webhook/process-event.js`, `backend/src/repositories/whatsapp-messages.js`, `backend/src/repositories/whatsapp-events.js`
- `backend/src/services/whatsapp.js`, `backend/src/services/whatsapp-template-sender.js`, `backend/src/services/whatsapp-active-templates.js`
- `backend/src/services/notifications/dispatch-notification.js`
- `shared/whatsapp-templates-contract.js`, `shared/config-permission-contract.js`, `shared/document-number-contract.js`
- `backend/src/repositories/document-numbers.js` (`nextDocumentNumber`)
- `backend/src/services/config-permission.js`, `backend/src/routes/config.js` (`validatePermissionGroups`, `validateTeams`, chaves auditadas e de escrita restrita)
- `backend/src/municipalityDefaults.js` (`DEFAULT_PERMISSION_GROUP_ID`, grupos padrão)
- `backend/src/tenant.js`, `backend/src/server.js`
- `src/App.tsx` (lista `menu`, `.sidebar-footer`, mapa `ActiveView`, `permissionCatalogSections`, modal de setor, filtro do menu por `allowedMenuItems`)
- `src/features/staff-notifications/use-staff-notifications.ts` (padrão de consulta periódica)
- `src/components/multi-select-dropdown.tsx`, `src/components/side-panel.tsx`
- `src/features/teams/user-sectors.ts`

---

## Decisões do usuário (fonte: análise)

- A central tem uma seção própria de permissões no grupo; quem vê o quê e quem faz o quê é decidido por elas.
- O "Acesso total" recebe todas as permissões novas, inclusive nos municípios que já existem (Içara).
- Conversa nova entra sem setor, numa fila que funciona como **Triagem**; a faixa do card mostra "Triagem".
- Mensagem depois de encerrar não volta ao atendimento encerrado: abre um **atendimento novo, com protocolo novo**. O protocolo é único por município, numa sequência só, seja qual for a entrada (`DocumentSequence.PROTOCOL`).
- Atendimento de outra pessoa só aparece para quem tem a permissão de ver atendimentos de outras pessoas. Quem tem a permissão de gerenciar pode até assumir (tomar para si). Clicar num atendimento que não é seu abre a pré-visualização.
- O item do menu aparece para quem tem a permissão, sem depender de o WhatsApp estar configurado. Sem WhatsApp configurado, a central mostra um aviso no lugar da lista.
- O chat mostra as mensagens de todos os atendimentos do contato, com uma linha separando, por períodos (rolar para cima libera o mais antigo).
- A reabertura manual continua, só quando a pessoa não tem outro atendimento aberto.
- O modelo "Retomar atendimento" entra nesta etapa.
- Protocolos e animais nos detalhes: só os ligados pelo WhatsApp (vínculo do Flow, `whatsapp_messages.request_id`).
- Notificação automática não abre atendimento; a resposta do Flow sozinha também não.

### Premissas aprovadas com o plano

- Quando o responsável abre o chat (ou assume), a Meta recebe a confirmação de leitura da última mensagem recebida. A pré-visualização não manda nada à Meta e não zera as não lidas.
- O modelo "Retomar atendimento" desconta do contador do contrato (`checkAndConsumeQuota`), como as notificações. Texto e anexo dentro da janela não descontam.
- Anexos enviados: JPG, PNG e PDF de até 5 MB, mandados em base64 no JSON (padrão atual, limite de 16 MB do `express.json`). O sistema não guarda o arquivo. A mídia recebida também não é guardada: é buscada na Meta quando alguém abre (a Meta só a mantém por tempo limitado).
- Reabrir devolve o atendimento para Aguardando, no mesmo setor, sem responsável (como no HTML).
- Mensagens que já existem antes desta entrega aparecem no histórico do contato, mas não viram atendimento (sem carga retroativa).
- Nesta etapa não há exclusão automática de mensagens.

---

## Impacto por área

### Frontend

**Menu e tela**
- `src/App.tsx`:
  - Bloco fixo novo logo acima de `.sidebar-footer` (a linha divisória é a borda do rodapé) com o botão "Atendimento WhatsApp" (ícone `MessageCircle` do `lucide-react`, `aria-label` no menu recolhido, `aria-current` quando ativo). Fica fora da lista `menu` porque mora no rodapé.
  - Visível quando a pessoa tem `AttendancePermission.ACCESS` pela mesma regra do back (global vê; com grupo segue o grupo; sem grupo, só o gestor).
  - Entrada `whatsapp` no mapa `ActiveView` (lazy, como `AdoptionView`) e em `pageHeadings`. A central ocupa a altura útil, sem cabeçalho de página grande; confirmar na implementação se o cabeçalho padrão fica compacto ou some nesta tela.
  - Seção "Central de atendimento" em `permissionCatalogSections` (tom próprio do conjunto existente), com `field: "allowedAttendanceItems"` e as 9 permissões. Incluir o campo em `emptyPermissionGroup` e nos dois pontos que montam o grupo para salvar (hoje perto das linhas 2147 e 2169).
  - No modal de setor, a linha de "Nome do setor" passa a ter o `SectorColorField` à direita; incluir `color` no estado do modal (`newSectorColor`) e no salvamento do setor (`createSector`). O resto do modal não muda.
- `src/features/whatsapp-attendance/` (novo):
  - `whatsapp-attendance-view.tsx`: layout em três regiões, controle de recolher detalhes, alternância lista/chat no celular, aviso de WhatsApp não configurado.
  - `attendance-list.tsx` e `attendance-card.tsx`: busca, filtros, cards, estados de carregando, vazio e erro.
  - `attendance-filters.tsx`: Situação (Aguardando, Em atendimento, Encerrados + "Somente não lidas" separado) e Responsável (Meus atendimentos, Sem responsável e as pessoas autorizadas; as pessoas só aparecem para quem pode ver atendimentos de outras pessoas). Popover com caixas de marcar, contador de atendimentos por opção, seleção imediata e "Limpar" por filtro; fechado mostra só quantas opções estão marcadas. Reaproveitar `MultiSelectDropdown`/`MultiSelectPanel`, acrescentando contador por item e "Limpar" se faltarem, sem criar um segundo componente.
  - `attendance-sector-strip.tsx`: faixa vertical com o nome do setor (ou "Triagem" em cinza), cor derivada, nome cortado com dica.
  - `attendance-card-actions.tsx`: os quatro ícones na ordem Assumir, Transferir, Pré-visualizar, Encerrar, com dica (`title`), `aria-label`, foco visível e `disabled` com motivo na dica. Habilitação vinda do servidor (`can.assign`, `can.transfer`, `can.close`) para não duplicar regra.
  - `attendance-chat.tsx`: cabeçalho compacto (nome, telefone, setor, protocolo, tempo restante da janela, botão de detalhes); histórico com recebidas, enviadas pelo atendente (com o nome) e notificações automáticas distintas; linha separando atendimentos; hora e status real (pendente, enviado, entregue, lido, falhou); botão "Tentar de novo" nas que falharam.
  - `attendance-composer.tsx`: campo único; Enter envia, Shift+Enter quebra linha; anexo; fora da janela troca o campo por "Enviar modelo para retomar" (ou aviso se o modelo não estiver aprovado ou se faltar a permissão); desabilitado com texto explicativo quando a pessoa não é a responsável ou o atendimento está aguardando/encerrado.
  - `attendance-details.tsx`: contato, setor (bolinha da cor), responsável, situação, protocolo, botão Reabrir só quando encerrado, solicitações e animais (só com permissão; "Abrir processo" usa o mesmo caminho de abrir processo que os avisos da equipe usam, `onOpenRequest`), histórico administrativo.
  - `transfer-attendance-modal.tsx`, `preview-attendance-modal.tsx` (somente leitura, sem efeitos), `close-attendance-dialog.tsx` (confirmação discreta).
  - `use-attendance-list.ts`: carrega a lista, mantém os filtros entre atualizações e ações, consulta a cada 10 s só com a aba visível (pausa em `visibilitychange`, atualiza em `focus`), mantém o atendimento aberto mesmo que saia dos filtros.
  - `use-attendance-chat.ts`: página inicial, "mais antigas" ao rolar para cima (preservando a posição), novidades a cada 5 s com a aba visível, sem puxar para o fim quando a pessoa está lendo o histórico; rascunho por atendimento em memória.
  - `attendance-types.ts`: tipos da resposta da API.
- `src/features/teams/sector-color-field.tsx` (novo): amostra clicável (`input type="color"`), campo HEX `#RRGGBB` sincronizado, prévia da faixa e "Usar padrão"; validação com o contrato compartilhado; em tela estreita desce para baixo do nome.
- `src/features/teams/sector-color.ts` (novo): deriva fundo suave e cor de texto com contraste de pelo menos 4,5:1; cor neutra para setor sem cor e para Triagem.
- `src/api.ts`: chamadas novas da central.
- `src/styles.css`: layout da central e da faixa, reaproveitando as variáveis existentes (`--type-*`, cores e raios do sistema); sem `!important` novo e sem regra por cima de regra.
- A tela de modelos do WhatsApp (`src/features/whatsapp-integration/`) mostra o uso novo a partir de `whatsappUses`; ajustar só se o modal de vínculo depender do tipo de uso.

### Backend

**Contratos compartilhados**
- `shared/whatsapp-attendance-contract.js` (novo):
  - `AttendanceStatus`: `WAITING`, `IN_PROGRESS`, `CLOSED`.
  - `AttendancePermission` (itens de `allowedAttendanceItems`): `ACCESS`, `VIEW_ALL_SECTORS`, `VIEW_OTHERS`, `ASSIGN`, `TRANSFER`, `CLOSE_REOPEN`, `MANAGE_OTHERS`, `SEND_TEMPLATE`, `VIEW_REQUESTS`, com os rótulos da tela.
  - `AttendanceEventAction`: `OPENED`, `ASSIGNED`, `TRANSFERRED`, `CLOSED`, `REOPENED`.
  - `MessageOrigin`: `CITIZEN`, `AGENT`, `NOTIFICATION`, `SYSTEM` (mensagens automáticas sem texto gravado, como códigos de verificação).
  - Constantes: janela de 24 h, rótulo "Triagem", tamanho de página, tipos e tamanho máximo de anexo.
- `shared/sector-color-contract.js` (novo): `normalizeSectorColor(value)` → `#RRGGBB` em maiúsculas, `null` para vazio, inválido para qualquer outro formato.
- `shared/whatsapp-templates-contract.js`: uso novo `ATTENDANCE_RESUME` ("Retomar atendimento", `namePart` `retomar_atendimento`, nome esperado `castracao_retomar_atendimento`), com campos nome do contato, município e protocolo do atendimento (campo novo `CONTACT_NAME` "Nome do contato"; município e protocolo reaproveitam os existentes).

**Permissões**
- `backend/src/routes/config.js` → `validatePermissionGroups`: aceita `allowedAttendanceItems` opcional (ausente = vazio) e só com itens de `AttendancePermission`.
- `backend/src/routes/config.js` → `validateTeams`: `sector.color` opcional, validado por `normalizeSectorColor`; o valor salvo é o normalizado. A escrita de `castragestao:teams` continua restrita ao gestor e ao global e já é auditada (`AUDITED_CONFIG_KEYS`).
- `backend/src/municipalityDefaults.js`: grupo "Acesso total" com todas as permissões da central; demais grupos padrão sem elas.
- `backend/src/services/whatsapp-attendance/attendance-access.js` (novo): resolve as permissões e os setores da pessoa (`readMunicipalityPermissions` + `teamUserOf`/grupo ativo, mesma regra de `userHasConfigItem`: global tudo; com grupo segue o grupo; sem grupo, só o gestor). Monta o filtro de visibilidade e diz o que a pessoa pode fazer em cada atendimento (`can`).

**Regras de visibilidade e ação (servidor)**
- Visível: município do contexto; setor da pessoa ou Triagem (ou qualquer setor com `VIEW_ALL_SECTORS`); sem responsável ou da própria pessoa (ou de qualquer pessoa com `VIEW_OTHERS`).
- Assumir (`ASSIGN`): atendimento aguardando; o de outra pessoa só com `MANAGE_OTHERS`. Marca como lido e manda a confirmação de leitura à Meta.
- Transferir (`TRANSFER`): os seus e os sem responsável; os de outra pessoa com `MANAGE_OTHERS`; não encerrados. Destino: setor ativo do município ou Triagem; responsável opcional, que precisa ter `ASSIGN` e pertencer ao setor de destino (na Triagem, qualquer pessoa com `ASSIGN`). Com responsável → Em atendimento; sem → Aguardando. Motivo opcional só no histórico.
- Encerrar e reabrir (`CLOSE_REOPEN`): os seus e os sem responsável; os de outra pessoa com `MANAGE_OTHERS`. Reabrir só se não houver outro atendimento aberto do mesmo telefone; volta para Aguardando, mesmo setor, sem responsável.
- Enviar texto e anexo: só o responsável, atendimento em andamento e janela aberta.
- Enviar modelo para retomar (`SEND_TEMPLATE`): só o responsável, janela fechada, modelo aprovado e ativo.
- Ver solicitações e animais (`VIEW_REQUESTS`): só os ligados por `whatsapp_messages.request_id` do mesmo telefone e município; a busca por protocolo de solicitação também exige essa permissão.

**Webhook**
- `backend/src/services/whatsapp-webhook/process-event.js` + `backend/src/services/whatsapp-attendance/attendance-inbound.js` (novo):
  - Mensagem recebida nova (o `INSERT` gravou a linha): trava a linha do contato (`whatsapp_conversations ... FOR UPDATE`), procura o atendimento aberto; se não houver, abre um (Aguardando, Triagem, protocolo de `nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL })`, evento `OPENED`); liga a mensagem, soma 1 em não lidas e atualiza `last_message_at`.
  - Resposta do Flow (`nfm_reply`): não abre atendimento; liga ao aberto, se houver.
  - Retransmissão (mesmo `wamid`) não duplica nem soma não lida.
  - Status continuam só avançando, agora também nas mensagens da central (atualização por `wamid`).
- `backend/src/repositories/whatsapp-messages.js`: `saveInboundWhatsappMessage` devolve se gravou; `saveWhatsappStatus` continua criando a linha de saída quando o `wamid` não é conhecido (mensagens não gravadas antes, como códigos), agora com `origin` `SYSTEM`; funções novas para gravar saída pendente, marcar enviada/falha, ligar ao atendimento e paginar o histórico do contato (por `occurred_at` e `id`).

**Envio**
- `backend/src/services/whatsapp.js` → `sendWhatsappTemplateComponents`: em sucesso, lê `messages[0].id` e devolve `{ status: SENT, wamid }`. Quem só olha `status` continua funcionando.
- `backend/src/services/whatsapp-cloud-messages.js` (novo adapter): `sendWhatsappText`, `uploadWhatsappMedia` + `sendWhatsappMedia`, `markWhatsappRead`, `fetchWhatsappMedia` (pega a URL da mídia e baixa com o token, com limite de tempo e de tamanho). Erros devolvem códigos conhecidos (`DeliveryCode`), nunca a resposta bruta da Meta.
- `backend/src/services/whatsapp-attendance/attendance-messages.js` (novo): grava a mensagem como pendente, envia, marca enviada (com `wamid`) ou falha (com código); reenvio só de mensagem que falhou, uma de cada vez (trava da linha). Janela calculada por `whatsapp_conversations.last_inbound_at + 24 h`. Limites de tempo: 5 s texto, 20 s anexo.
- Modelo "Retomar atendimento": `resolveActiveTemplate` com o uso novo, componentes montados com nome do contato, município e protocolo; consome a cota como as notificações; grava a mensagem com o texto do modelo preenchido.
- `backend/src/services/notifications/dispatch-notification.js`: depois de um envio com `wamid`, grava a mensagem de saída com origem `NOTIFICATION` e o texto do modelo preenchido (o `bodyText` do catálogo com as variáveis). Liga ao atendimento aberto do telefone, se houver. A gravação fica protegida: se falhar, o resultado da notificação não muda. Códigos de verificação (`auth-message-delivery.js`) não têm o texto gravado.
- `backend/src/services/whatsapp-active-templates.js`: o template resolvido passa a trazer o `bodyText` do catálogo, para montar o texto gravado.

**API da central** (`backend/src/routes/whatsapp-attendance.js`, montada em `/api/whatsapp/attendances` no `server.js`; services em `backend/src/services/whatsapp-attendance/`, repositories próprios)
- `GET /` → lista com `status[]`, `assignee[]` (`mine`, `none` ou id de usuário), `unread`, `q` (nome, telefone, protocolo do atendimento; protocolo de solicitação só com `VIEW_REQUESTS`) e cursor. Devolve os cards (com `can`), os contadores por opção (contam atendimentos; para cada opção, aplicam a busca, "Somente não lidas" e o outro filtro), as pessoas autorizadas para o filtro e o estado da configuração do WhatsApp. Ordem: `last_message_at` desc.
- `GET /:id` → detalhes, histórico administrativo, solicitações e animais (se permitido), janela (`windowExpiresAt`), disponibilidade do modelo para retomar.
- `GET /:id/messages?before=` e `?after=` → histórico do contato, por página, com o protocolo de cada atendimento para a linha separadora. Nunca marca como lido.
- `POST /:id/read`, `/:id/assign`, `/:id/transfer`, `/:id/close`, `/:id/reopen` → cada um numa transação, com `SELECT ... FOR UPDATE` no atendimento, validação do estado e da permissão, atualização e evento no histórico. Conflito (ex.: outra pessoa assumiu antes, outro atendimento já aberto) → 409 com mensagem clara.
- `POST /:id/messages` (texto ou anexo), `POST /:id/messages/:messageId/retry`, `POST /:id/resume-template`.
- `GET /messages/:messageId/media` → confere município, permissão e acesso ao atendimento antes de buscar a mídia na Meta; devolve com `Content-Type` e `Content-Disposition` corretos e `Cache-Control: private, no-store`.
- Todas exigem `auth`, usuário interno e município pelo `tenant.js` (`pickMunicipalityId`/`requireMunicipality`), nunca livre do cliente.

### Banco de dados

SQL novo `backend/src/db/sql/2026-11-30-whatsapp-attendance.sql`, idempotente, lido em `runMigrations` logo depois do SQL do webhook (mesmo padrão). `migrations.js` continua descrevendo o schema final. Não editar o SQL do webhook já aplicado.

- `whatsapp_attendances` (nova):
  - `id UUID PK`, `municipality_id`, `phone` (FK para `whatsapp_conversations (municipality_id, phone)`), `protocol TEXT NOT NULL`, `status TEXT CHECK (waiting, in_progress, closed)`, `sector_id TEXT NULL` (vazio = Triagem; id estável do setor em `castragestao:teams`), `assignee_id UUID NULL REFERENCES users ON DELETE SET NULL`, `unread_count INT NOT NULL DEFAULT 0`, `last_message_at`, `opened_at`, `closed_at`, `updated_at`.
  - Índices: único `(municipality_id, protocol)`; único parcial `(municipality_id, phone) WHERE status <> 'closed'` (um aberto por telefone); `(municipality_id, last_message_at DESC)`; `(municipality_id, assignee_id)`.
- `whatsapp_attendance_events` (nova): `id`, `attendance_id` (FK, cascade), `municipality_id`, `action`, `actor_id` (users, set null), `from_sector_id`, `to_sector_id`, `from_assignee_id`, `to_assignee_id`, `reason TEXT` (só auditoria, limite de tamanho), `created_at`. Índice `(attendance_id, created_at)`.
- `whatsapp_messages` (alterada):
  - `id UUID NOT NULL DEFAULT gen_random_uuid()` vira a chave primária; `wamid` passa a aceitar vazio e ganha índice único (o `ON CONFLICT (wamid)` continua valendo). A troca de chave fica num bloco `DO` que só age se a chave ainda for `wamid`.
  - Colunas novas: `attendance_id UUID NULL REFERENCES whatsapp_attendances ON DELETE SET NULL`, `sender_user_id UUID NULL REFERENCES users ON DELETE SET NULL`, `origin TEXT`, `error_code TEXT`, `created_at TIMESTAMPTZ DEFAULT NOW()`.
  - Índice `(attendance_id, occurred_at)`.
- `whatsapp_conversations`: remove `attendance_status` (`DROP COLUMN IF EXISTS`).
- Dados: acrescenta `allowedAttendanceItems` com todas as permissões ao grupo de id `DEFAULT_PERMISSION_GROUP_ID` em cada linha `permission_groups` da tabela `config`, **só quando o grupo ainda não tem o campo** (não desfaz ajustes do gestor).

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. O boot aplica o SQL sozinho no deploy; o deploy só acontece quando o usuário autorizar no `/finalizar`.

### Infra/Deploy

- Nenhuma variável de ambiente nova: usa o token, o `phoneNumberId` e o `wabaId` já configurados por município, e o webhook já inscrito em `messages`.
- Envio síncrono dentro da requisição, com limite de tempo (5 s texto, 20 s anexo de até 5 MB). Sem armazenamento de arquivo.
- Consulta periódica (lista 10 s, chat 5 s) só com a tela aberta e a aba visível; mantém o Render acordado enquanto alguém usa a central.
- O webhook continua respondendo rápido: o trabalho novo roda no worker que já existe, na mesma transação do evento.

---

## Arquivos provavelmente afetados

- `shared/whatsapp-attendance-contract.js` _(novo)_
- `shared/sector-color-contract.js` _(novo)_
- `shared/whatsapp-templates-contract.js`
- `backend/src/db/sql/2026-11-30-whatsapp-attendance.sql` _(novo)_
- `backend/src/db/migrations.js`
- `backend/src/routes/whatsapp-attendance.js` _(novo)_
- `backend/src/routes/config.js` (`validatePermissionGroups`, `validateTeams`)
- `backend/src/server.js` (montar a rota)
- `backend/src/services/whatsapp-attendance/attendance-access.js` _(novo)_
- `backend/src/services/whatsapp-attendance/attendance-actions.js` _(novo)_
- `backend/src/services/whatsapp-attendance/attendance-inbound.js` _(novo)_
- `backend/src/services/whatsapp-attendance/attendance-messages.js` _(novo)_
- `backend/src/services/whatsapp-cloud-messages.js` _(novo)_
- `backend/src/services/whatsapp.js`
- `backend/src/services/whatsapp-active-templates.js`
- `backend/src/services/whatsapp-webhook/process-event.js`
- `backend/src/services/notifications/dispatch-notification.js`
- `backend/src/repositories/whatsapp-attendances.js` _(novo)_
- `backend/src/repositories/whatsapp-attendance-events.js` _(novo)_
- `backend/src/repositories/whatsapp-messages.js`
- `backend/src/municipalityDefaults.js`
- `src/features/whatsapp-attendance/*` _(novo)_
- `src/features/teams/sector-color-field.tsx` _(novo)_
- `src/features/teams/sector-color.ts` _(novo)_
- `src/components/multi-select-dropdown.tsx` _(se faltar contador e "Limpar")_
- `src/App.tsx` _(arquivo grande: só o item no rodapé do menu, `ActiveView`/`pageHeadings`, `permissionCatalogSections` e montagem do grupo, campo de cor no modal de setor)_
- `src/api.ts`
- `src/styles.css`
- `backend/test/whatsapp-attendance-*.test.js` _(novos)_, `backend/test/whatsapp-webhook-postgres.test.js`, `backend/test/config-security.test.js`, `backend/test/default-permission-group.test.js`, `backend/test/config-permission.test.js`

Não tocar nas alterações locais pendentes e sem relação com esta entrega (`backend/src/services/whatsapp-flow/flow-crypto.js`, `backend/test/whatsapp-flow-transport.test.js`, `shared/server-credential-contract.js`, pasta `flow/`).

---

## O que será removido

- Coluna `whatsapp_conversations.attendance_status`: criada para a central e nunca usada; a situação passa a morar em `whatsapp_attendances.status`. Remover no SQL novo (`DROP COLUMN IF EXISTS`) e de `migrations.js`, se citada lá. _(requer o SQL novo — não executar automaticamente)_
- Chave primária `whatsapp_messages.wamid`: substituída por `id`; `wamid` vira índice único.
- Do HTML de referência, nada da demonstração é portado: simular mensagem, reiniciar, simular janela expirada, selo "DEMONSTRAÇÃO", rodapé "Protótipo", textos "(simulação)", dados fictícios, `sectorDefaults` e controles de cor, `localStorage`, barra de indicadores, "Marcar como não lida", respostas rápidas e templates fictícios.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

Sugestão de rodadas para o `/implementar`: **A** (passos 1 a 3), **B** (passos 4 a 7) e **C** (passos 8 e 9). Cada rodada termina com typecheck, testes e build.

1. **Contratos compartilhados:** criar `whatsapp-attendance-contract.js` e `sector-color-contract.js`; acrescentar o uso "Retomar atendimento" e o campo "Nome do contato" em `whatsapp-templates-contract.js`.
2. **Permissões:** `allowedAttendanceItems` em `validatePermissionGroups`; grupos padrão; seção "Central de atendimento" no modal; `attendance-access.js` com a regra de quem pode o quê e o filtro de visibilidade; testes.
3. **Cor do setor:** validação em `validateTeams`; `SectorColorField` e `sector-color.ts`; campo no modal de setor; testes de validação e contraste.
4. **Banco:** SQL novo idempotente (tabelas, troca de chave de `whatsapp_messages`, colunas, índices, remoção de `attendance_status`, permissões do "Acesso total"); leitura em `runMigrations`; schema final em `migrations.js`.
5. **Webhook:** abrir/ligar atendimento na mensagem recebida, regra do Flow, não lidas e ordem; ajustes em `whatsapp-messages.js`; testes no Postgres de teste.
6. **Envio:** `wamid` no retorno do envio de modelo; adapter `whatsapp-cloud-messages.js`; gravação das notificações com texto; `bodyText` no template resolvido; envio de texto, anexo, reenvio e modelo para retomar; janela de 24 h.
7. **API da central:** rotas, services e repositories; ações com transação e trava; rota de mídia; montagem no `server.js`; testes.
8. **Tela:** item no menu; `src/features/whatsapp-attendance/`; filtros; card e ações; chat com paginação e consulta periódica; campo de mensagem; detalhes; modais; responsivo; `api.ts` e `styles.css`.
9. **Validação final:** typecheck, testes, testes do back e build; varrer o diff por token, ID de conta e telefone reais.

---

## Regras de negócio identificadas

- Cada card é um atendimento; o contato (telefone) pode ter vários ao longo do tempo, mas só um aberto.
- Atendimento novo: Aguardando, Triagem, sem responsável, protocolo da sequência única do município.
- Mensagem depois de encerrar abre atendimento novo; o encerrado continua consultável.
- Notificação automática e resposta do Flow não abrem atendimento.
- Ordem da lista: última mensagem recebida ou enviada; ações administrativas não mudam a ordem.
- Filtros: nada marcado = todos; opções do mesmo filtro somam ("ou"); filtros diferentes, busca e "Somente não lidas" combinam ("e"); contadores contam atendimentos; filtros mantidos durante ações e atualizações; o atendimento aberto continua aberto mesmo fora dos filtros.
- Clique em atendimento que não é seu abre a pré-visualização; nos seus e nos encerrados que a pessoa vê, abre o chat.
- Pré-visualizar não assume, não muda setor, responsável nem situação, não zera não lidas e não manda leitura à Meta.
- Transferir não exige assumir antes; o motivo nunca vai ao cidadão; a faixa muda na hora.
- Encerrar pede confirmação, mantém o histórico e não manda mensagem ao cidadão; não encerra a janela da Meta.
- Reabrir: só sem outro atendimento aberto do mesmo telefone; volta para Aguardando no mesmo setor, sem responsável.
- Texto livre só para o responsável e dentro da janela de 24 h, calculada no servidor pela última mensagem recebida. Fora da janela, só o modelo "Retomar atendimento", com a permissão.
- Status do atendimento (Aguardando, Em atendimento, Encerrado) não se mistura com status de entrega (pendente, enviado, entregue, lido, falhou).
- A cor é lida do setor, nunca copiada para o atendimento; trocar a cor atualiza todos os cards na próxima atualização.
- Faixa: fundo suave derivado da cor, texto com contraste de pelo menos 4,5:1, nome sempre visível, cortado com dica.

---

## Regras multi-tenant e segurança

- Município sempre pelo `tenant.js` (`pickMunicipalityId`/`requireMunicipality`); toda consulta filtra por `municipality_id`, inclusive por id de atendimento, mensagem e mídia.
- Webhook: o município continua vindo do `phone_number_id` (`findWhatsappMunicipality`); número sem associação continua sem município.
- Permissões validadas no servidor em toda leitura e ação; a tela só reflete o `can` que o servidor devolve.
- Setor e responsável de destino da transferência conferidos contra `castragestao:teams` do mesmo município.
- Solicitações e animais só pelo vínculo do WhatsApp (`request_id`) do mesmo município e telefone, e só com `VIEW_REQUESTS`; nunca por coincidência de telefone.
- Mídia: o servidor confere o acesso ao atendimento antes de buscar na Meta; o token nunca sai do back; sem cache no navegador.
- Erros da Meta viram códigos conhecidos; nada de resposta bruta, token ou telefone em mensagem de erro ou log.
- Lista mostra só o necessário (nome do perfil, telefone, prévia); sem CPF ou documentos.
- Motivo da transferência fica só no histórico interno.

---

## Validações necessárias

- Cor do setor: `#RRGGBB` (aceita minúsculas e normaliza) ou vazio; recusada em qualquer outro formato, no front e no back.
- `allowedAttendanceItems`: lista opcional, só com itens conhecidos.
- Lista: `status[]` e `assignee[]` só com valores conhecidos ou ids de usuário do município; `q` com tamanho máximo; cursor válido.
- Ids de atendimento e mensagem: UUID válido.
- Texto: não vazio, até 4.096 caracteres (limite da Meta).
- Anexo: JPG, PNG ou PDF, até 5 MB, base64 válido, conferindo o tipo pelo conteúdo e não só pela extensão.
- Transferência: setor ativo do município ou Triagem; responsável com `ASSIGN` no setor de destino; motivo até 500 caracteres.
- Reenvio: só mensagem com status falhou, do mesmo atendimento.

---

## Testes necessários

### Frontend

- Regras dos filtros (vazio = todos; "ou" dentro do filtro; "e" entre filtros, busca e não lidas; contadores; "Limpar"; contagem fechada).
- `sector-color.ts`: derivação e contraste de pelo menos 4,5:1 com cores claras e escuras; cor neutra para Triagem e sem cor.
- `SectorColorField`: HEX e seletor sincronizados, valor inválido recusado, "Usar padrão".
- Campo de mensagem: Enter envia, Shift+Enter quebra linha; desabilitado fora das condições; fora da janela mostra o modelo.
- Ações do card: ordem, `aria-label`, dica e estado desabilitado conforme `can`.
- Seção "Central de atendimento" no modal de permissões salva `allowedAttendanceItems`.

### Backend

- `attendance-access`: visibilidade por setor e por pessoa; global, grupo e sem grupo; cada permissão liberando só o que deve.
- `validatePermissionGroups` e `validateTeams` com os campos novos (válidos, inválidos e ausentes).
- Postgres de teste (mesmo padrão de `whatsapp-webhook-postgres.test.js`):
  - mensagem recebida abre atendimento com protocolo da sequência única;
  - segunda mensagem entra no mesmo atendimento e soma não lidas;
  - retransmissão não duplica nem soma;
  - mensagem depois de encerrar abre atendimento novo;
  - resposta do Flow não abre atendimento;
  - dois "Assumir" ao mesmo tempo: um passa, o outro recebe conflito;
  - transferir muda setor, responsável e situação e grava o histórico;
  - reabrir bloqueado quando há outro aberto;
  - isolamento entre dois municípios em lista, detalhes, mensagens e mídia;
  - SQL novo idempotente (rodar `runMigrations` duas vezes) e permissões do "Acesso total" só acrescentadas quando faltam.
- Envio: texto dentro da janela; recusa fora dela; recusa para quem não é responsável; falha gravada e reenvio; modelo para retomar consumindo cota; `wamid` devolvido pelo envio de modelo; status chegando antes do registro da mensagem.
- Notificações: continuam com o mesmo resultado; a mensagem gravada com o texto; falha na gravação não muda o resultado.

### Conferência manual (tela)

- Item "Atendimento WhatsApp" acima da linha do card do usuário, com o menu aberto e recolhido, só para quem tem a permissão.
- Modal de setor com o campo de cor ao lado do nome (e embaixo em tela estreita), prévia da faixa e "Usar padrão"; Ativo, Vincular usuários e Salvar intactos.
- Modal de permissões com a seção "Central de atendimento".
- Central com lista, chat e detalhes; recolher detalhes; celular alternando lista e chat sem rolagem horizontal.
- Filtros combinados, limpos e mantidos ao assumir, transferir, encerrar e ao chegar mensagem.
- Mensagem real de um número de teste entrando na Triagem, assumir, responder, transferir, encerrar, nova mensagem abrindo outro atendimento, reabrir.
- Rolar para cima carregando histórico antigo sem pular a posição; rascunho mantido ao trocar de atendimento.

---

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

Testes no Postgres exigem `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` apontando para um banco local.

---

## Riscos e pontos de atenção

- **Troca da chave de `whatsapp_messages`** numa tabela que já está em produção: a tabela é pequena e o SQL é idempotente, mas o boot o aplica sozinho no deploy. Conferir no banco local antes.
- **Numeração dos protocolos:** atendimentos e solicitações dividem a mesma sequência (decisão do usuário). Quem digitar o número de um atendimento na consulta pública não encontra solicitação.
- **Envio dentro da requisição:** síncrono, com limite de tempo; anexo limitado a 5 MB.
- **Render:** a consulta periódica mantém o serviço acordado enquanto a tela estiver aberta.
- **Notificações:** a gravação nova não pode afetar o envio; fica protegida e testada.
- **Concorrência no worker:** a trava da linha do contato evita dois atendimentos abertos e protocolo gasto à toa; o índice único parcial é a segunda barreira.
- **Tamanho de arquivos:** `App.tsx` (3.385 linhas) e `styles.css` (11.359 linhas) já são grandes; a central fica na pasta da feature e o `App.tsx` recebe só os pontos de ligação.
- **Produção:** commit e push direto em `main`, sem `staging`; o deploy só com autorização no `/finalizar`. Testes sem dados reais e sem ocupar vagas nem criar protocolos de municípios reais.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada. As decisões e premissas estão na seção "Decisões do usuário".

---

## Critérios de aceite

A implementação deve ser considerada pronta quando:

- A central segue o uso do HTML de referência, sem barra global de filtros e sem ações administrativas no campo de mensagem; Situação e Responsável são multisseletores lado a lado no painel esquerdo, com combinação, limpeza e seleções mantidas.
- Os quatro ícones funcionam individualmente, com dica e acessibilidade; pré-visualizar não muda leitura nem atribuição.
- Transferir para outro setor ou para a fila muda faixa, responsável e situação de forma coerente; o histórico registra autor e hora.
- O modal de criar/editar setor tem o campo de cor compacto ao lado de "Nome do setor", com seletor, HEX, prévia e padrão neutro, preservando Ativo, Vincular usuários e Salvar; não existe configuração de cores na central; a cor persiste no back e aparece nos cards antigos e novos, sem vazamento entre municípios.
- Cor inválida é recusada; o texto da faixa continua legível com cores claras e escuras; nomes longos não quebram o layout.
- Dois "Assumir" simultâneos não duplicam atribuição; as permissões do servidor impedem ações indevidas.
- Mensagem recebida, envio, anexo, falha de envio e status de entrega e leitura funcionam; retransmissões não duplicam mensagens.
- Mensagem depois de encerrar abre atendimento novo com protocolo novo, sem mexer no encerrado.
- A janela de 24 h é aplicada pelo back; o modelo "Retomar atendimento" fica disponível fora da janela para quem tem a permissão.
- O chat é responsivo, o painel direito recolhe, o rascunho não se perde e não há rolagem horizontal.
- A seção "Central de atendimento" do modal de permissões controla o item do menu, a visibilidade e as ações; o "Acesso total" tem todas.
- As notificações existentes continuam funcionando e passam a aparecer no histórico do contato; nada em produção sem autorização.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto, junto com a seção "Decisões do usuário" de `central_atendimento/analise_central_atendimento.md`.
- Implementar nas rodadas A, B e C sugeridas, validando ao fim de cada uma.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`: código novo em inglês, um arquivo por responsabilidade, routes → services → repositories, enums no contrato compartilhado.
- Reaproveitar componentes e variáveis do app; sem classe própria por feature quando já houver equivalente; sem `!important` novo.
- Textos da tela humanizados e em português.
- Testes e commits só com valores falsos; varrer o diff por token, ID de conta e telefone antes de commitar.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito.

---

## Andamento

### Rodada A — concluída em 2026-11-29

- Feito: `shared/whatsapp-attendance-contract.js` (só as permissões, por enquanto), `shared/sector-color-contract.js`, validação de `allowedAttendanceItems` e de `sector.color` em `backend/src/routes/config.js` (a cor é salva em maiúsculas; o padrão não guarda cor), "Acesso total" com todas as permissões em `municipalityDefaults.js`, seção "Central de atendimento" no modal de permissões (tom `teal`), `SectorColorField`, `SectorStrip` e `sector-color.ts` em `src/features/teams/`, campo de cor no modal de setor.
- Ajustes em relação ao plano:
  - Ligar uma permissão da central liga também o que ela exige ("Acessar a central"; "Gerenciar atendimentos de outras pessoas" exige "Ver atendimentos de outras pessoas"); desligar desliga o que depende dela (`toggleAttendancePermission`).
  - `emptyPermissionGroup` e a montagem do grupo **não** recebem `allowedAttendanceItems` vazio: um grupo salvo antes continua sem o campo até alguém mexer na seção, para que o SQL da rodada B possa completar o "Acesso total" dos municípios existentes.
  - Ficam para a rodada B, onde passam a ter uso: situações, ações do histórico e origem da mensagem no contrato; `attendance-access.js`; o uso "Retomar atendimento" e o campo "Nome do contato" em `whatsapp-templates-contract.js`.
  - `SectorStrip` fica em `src/features/teams/sector-strip.tsx` e será reaproveitado nos cards da rodada C (no lugar de `attendance-sector-strip.tsx`).

### Rodada B — implementada em 2026-11-29 (SQL ainda não aplicado)

- Banco: `backend/src/db/sql/2026-11-30-whatsapp-attendance.sql` (lido no boot depois do SQL do webhook) e `backend/src/db/default-group-attendance-permissions.js` (completa o "Acesso total" só quando o grupo ainda não tem a lista).
- Webhook: `attendance-inbound.js` abre ou continua o atendimento; reação, mensagem de sistema e resposta do Flow não abrem atendimento. Legenda de mídia recebida passa a ir para o texto da mensagem.
- Envio: `postWhatsappMessage` em `whatsapp.js` (o envio de modelo devolve o `wamid`), adapter `whatsapp-cloud-messages.js`, notificações gravadas por `attendance-notices.js`.
- API em `/api/whatsapp/attendances` (`backend/src/routes/whatsapp-attendance.js`), com services em `backend/src/services/whatsapp-attendance/` (access, queries, views, actions, reading, messages, attachments, media, notices, inbound) e repositories `whatsapp-attendances.js` e `whatsapp-attendance-events.js`.
- Ajustes em relação ao plano:
  - O chat não tem consulta "só as novidades": a tela consulta de novo a página mais recente e junta pelo id, o que também traz os status de entrega atualizados.
  - Reenvio só para texto e para arquivo que já chegou à Meta (o sistema não guarda o arquivo); modelo que falhou se envia de novo pelo botão do modelo.
  - Arquivo recebido abre na página só para tipos seguros (imagem, PDF, áudio, vídeo); o resto é baixado como bytes.
  - Ficaram para a rodada C, onde a tela usa: rótulos das situações e o texto "Triagem".
- Testes: `whatsapp-attendance-desk.test.js` e `whatsapp-attendance-transport.test.js` rodam sempre; `whatsapp-attendance-postgres.test.js` precisa de `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` (banco local, esquema temporário) e ainda não foi executado.

### Rodada C — implementada em 2026-11-29

- Tela em `src/features/whatsapp-attendance/`: `whatsapp-attendance-view.tsx` (fila, chat e detalhes; no celular alterna lista e chat), `attendance-list.tsx`, `attendance-filters.tsx`, `attendance-card.tsx`, `attendance-workspace.tsx`, `attendance-chat.tsx`, `attendance-messages.tsx`, `attendance-media.tsx`, `attendance-composer.tsx`, `attendance-details.tsx`, `attendance-dialogs.tsx`, `use-attendance-desk.ts`, `use-attendance-chat.ts`, `attendance-format.ts`, `attendance-types.ts`.
- `src/App.tsx`: item "Atendimento WhatsApp" acima da linha do card do usuário (também no menu recolhido), visão `whatsapp`, título da página e abertura do processo pelo mesmo caminho dos avisos da equipe (`openWorkspaceRequest`).
- `MultiSelectDropdown` ganhou `summary` (o campo fechado mostra só quantas opções estão marcadas), `onClear` ("Limpar") e item `divided` ("Somente não lidas" separado).
- Detalhes ao lado do chat a partir de 1280 px; abaixo disso, em painel lateral. Lista e chat alternam até 900 px.
- As janelas de transferir, encerrar e pré-visualizar reaproveitam `ProcessDialog`.
- Os rótulos das situações e o texto "Triagem" ficaram em `attendance-format.ts`, que é onde a tela os usa.
