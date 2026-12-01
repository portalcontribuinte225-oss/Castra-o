# Plano de Implementação: Central de atendimento nas Configurações (menu START, etiquetas, mensagens, horário e encerramento)

## Origem

- Arquivo de especificação: nenhum — escopo combinado em conversa com o usuário em 2026-11-30
- Data do planejamento: `2026-11-30`
- Classificação: `frontend + backend + database`

---

## Resumo

Criar **Configurações → Central de atendimento**, por município, liberada por um item novo do grupo de permissões. O menu do START deixa de ser fixo no código: cada município monta suas opções, e cada opção abre o atendimento no destino escolhido (Triagem ou setor) com uma **etiqueta** igual ao nome da opção, para o atendente saber o assunto antes de abrir a conversa. Numa segunda rodada, os textos enviados ao cidadão ficam editáveis, entra o horário de atendimento e o encerramento automático por falta de resposta.

A entrega tem **duas rodadas** no mesmo plano: a rodada 1 (menu + etiquetas) pode ser testada sozinha antes da rodada 2.

---

## Escopo

### Dentro do escopo

**Rodada 1 — Menu e etiquetas**
- Item "Central de atendimento" no menu de Configurações, com a aba "Menu".
- Item de permissão "Central de atendimento" no grupo; o admin (global) sempre tem; sem grupo ativo, vale o papel de gestor (mesma regra de `userHasConfigItem`).
- Lista de opções do menu: nome (até 24 caracteres) + destino (Triagem, padrão, ou um setor ativo); criar e editar na própria linha; setas para ordenar; até 10 opções; "N de 10 opções".
- Padrão de todo município: **Solicitar procedimento** (fixa), **Castração**, **Adoção** e **Falar com atendente** (fixa, sempre a última).
- No WhatsApp: a mesma lista interativa de hoje ("Ver serviços"), com as opções configuradas.
- Toda opção normal abre atendimento no destino, com a etiqueta e a confirmação de hoje.
- Etiquetas na central: no card, nos detalhes (o atendente põe e tira, escolhendo entre os nomes do menu) e no filtro "Etiqueta" com contagem.

**Rodada 2 — Mensagens, Horário e Encerramento**
- Aba "Mensagens": saudação do menu, confirmação, encerramento pela equipe, fora do horário (nova) e encerramento por falta de resposta (nova), cada uma já preenchida com o texto atual.
- Aba "Horário": dias da semana com início e fim; fora do horário o atendimento abre e o cidadão recebe o aviso de fora do horário em vez da confirmação.
- Aba "Encerramento": liga/desliga e tempo de 1 a 23 horas.

### Fora do escopo

- Feriados (depois).
- Submenus, descrição da opção, liga/desliga por opção, prévia, respostas automáticas (links/textos).
- "Setor padrão" e o fim da Triagem (descartados).
- Cor própria de etiqueta.
- Mexer no ligar/desligar do START, no ID do Flow e no "Verificar Flow": continuam no card "START e formulário" da integração do WhatsApp (só o admin).
- Textos de "serviço indisponível" e "formulário indisponível" (continuam fixos).
- O modelo aprovado da Meta usado fora da janela de 24 h (continua o da tela de templates).

---

## Leitura de contexto

Arquivos lidos para esta análise:

- `/AGENT.md`
- `shared/whatsapp-start-contract.js`, `shared/whatsapp-attendance-contract.js`, `shared/config-permission-contract.js`
- `backend/src/services/whatsapp-start/start-inbound.js`, `start-message.js`, `start-dispatch.js`, `start-settings.js`
- `backend/src/services/whatsapp-attendance/attendance-inbound.js`, `attendance-access.js`, `attendance-actions.js`, `attendance-queries.js`, `attendance-close-notice.js`
- `backend/src/services/config-permission.js`, `backend/src/middleware/auth.js` (`requireConfigItem`), `backend/src/routes/config.js` (validador de grupos), `backend/src/routes/whatsapp-templates.js` (padrão de rota por item de configuração)
- `backend/src/repositories/config-values.js`, `whatsapp-start-replies.js`
- `backend/src/db/migrations.js`, `backend/src/db/sql/2026-11-30-whatsapp-attendance.sql`, `2026-11-30-whatsapp-start.sql`, `2026-11-30-whatsapp-start-replies-kinds.sql`
- `backend/src/municipalityDefaults.js`, `backend/src/services/notifications/procedure-reminders.js` (padrão de verificação periódica)
- `src/App.tsx` (menu de Configurações, abas, Permissões, lista de Tipos de solicitação)
- `src/components/ui.tsx` (`ConfigSectionHeader`, `ConfigRow`, `ConfigField`, `ConfigActiveToggle`)
- `src/features/whatsapp-integration/whatsapp-start-card.tsx`, `use-whatsapp-start.ts`
- `src/features/whatsapp-attendance/attendance-card.tsx`, `attendance-details.tsx`, `attendance-filters.tsx`

---

## Impacto por área

### Frontend

**Configurações (rodada 1)**
- `src/App.tsx` (só os trechos afetados): novo item `{ id: "attendance_settings", label: "Central de atendimento", tabs: [...] }` em `configSidebarItems`, com a aba "Menu" (rodada 2 acrescenta "Mensagens", "Horário", "Encerramento"); item "Central de atendimento" em `permissionConfigItems`; filtro de visibilidade pelo item do grupo (como as abas de integração); renderização da área nova.
- Pasta nova `src/features/attendance-settings/`:
  - `attendance-settings-view.tsx` — escolhe a aba e carrega/salva pela API.
  - `attendance-menu-settings.tsx` — lista numerada no visual de "Tipos de solicitação" (`Card` + `config-list-index`/`config-list-main`; `ConfigRow` é botão e não aceita campos dentro, então a linha usa `Card` comum), botão "Nova opção" no `ConfigSectionHeader`, edição na própria linha (`ConfigField` com contador `N/24` + seletor de destino com "Triagem" e os setores ativos + Salvar/Cancelar), setas ↑ ↓, lápis e lixeira; as fixas com cadeado, sem setas/lixeira/destino editável (só o nome); "N de 10 opções"; aviso "Ninguém atende no setor X. As conversas ficariam paradas." quando o setor escolhido não tem pessoa que possa assumir atendimentos.
  - `use-attendance-menu-settings.ts` — estado, validação local (mesma função do contrato), salvar, loading/erro.
  - Tipos próprios da feature.
- `src/features/whatsapp-integration/whatsapp-start-card.tsx`: texto explicativo deixa de citar o menu fixo e passa a apontar para Configurações → Central de atendimento.
- `src/api.ts`: chamadas `GET/PUT` da configuração.

**Central (rodada 1)**
- `attendance-card.tsx`: etiquetas do atendimento no card (classe de chip/etiqueta já existente; sem classe própria nova se houver equivalente).
- `attendance-details.tsx`: campo "Etiquetas" na seção Atendimento; com `can.tag`, edição pelo `MultiSelectDropdown` com os nomes do menu (etiquetas antigas que não estão mais no menu aparecem e podem ser tiradas, mas não adicionadas).
- `attendance-filters.tsx`: terceiro filtro "Etiqueta" (`MultiSelectDropdown`), com contagem por etiqueta.
- `attendance-types.ts`, `use-attendance-desk.ts`, `use-attendance-chat.ts` (se a atualização do detalhe passar por ele): campos `tags`, `can.tag`, `tagOptions`, filtro `tags`.

**Configurações (rodada 2)**
- `attendance-messages-settings.tsx`: 5 campos de texto com contador; a saudação explica que `{município}` vira o nome do município.
- `attendance-hours-settings.tsx`: liga/desliga "Usar horário de atendimento" + 7 linhas (dia, liga/desliga, início, fim).
- `attendance-auto-close-settings.tsx`: liga/desliga + tempo em horas (1 a 23).
- Hooks correspondentes, ou um hook único da área se ficar dentro do limite de tamanho.

Estados de carregando, erro ao carregar, salvando e erro ao salvar em todas as abas; mensagens humanizadas.

### Backend

**Contrato (`shared/attendance-settings-contract.js`, novo)**
- `ATTENDANCE_SETTINGS_CONFIG_KEY = "attendance_settings"` e `ATTENDANCE_SETTINGS_CONFIG_ITEM = "attendance_settings"`.
- IDs das fixas: `AttendanceMenuFixedOption = { PROCEDURES: "request_procedures", ATTENDANT: "talk_to_attendant" }` (mesmos valores de hoje, então menus já enviados continuam válidos).
- Menu padrão: Solicitar procedimento, Castração (`castration`), Adoção (`adoption`), Falar com atendente — Castração e Adoção com destino Triagem (`sectorId: null`).
- Limites: `ATTENDANCE_MENU_MAX_OPTIONS = 10`, `ATTENDANCE_MENU_NAME_MAX_LENGTH = 24`.
- `readAttendanceMenu(value)` (normaliza o que está salvo, cai no padrão quando falta) e `validateAttendanceMenu(menu, activeSectorIds)` usados no front e no back.
- Rodada 2: padrões dos 5 textos (os textos atuais), limites (saudação até 1024 caracteres — limite do corpo da lista interativa; demais até 1024), forma do horário (7 dias, `HH:MM`) e do encerramento (`enabled`, `hours` 1–23), com leitura/validação no mesmo estilo.
- `shared/whatsapp-start-contract.js`: `WhatsappStartOption` fica só com as duas fixas (ou é substituído pelo `AttendanceMenuFixedOption`, sem manter dois enums para o mesmo valor); `WhatsappStartNotice` ganha `OUT_OF_HOURS` na rodada 2.

**Configuração (rodada 1)**
- Serviço `backend/src/services/attendance-settings/attendance-menu.js` (novo): ler (`readConfigValue` com padrão), validar e salvar a seção `menu` com `updateConfigValue` (bloqueio de concorrência já existente), auditoria de alteração de configuração.
- Rota `backend/src/routes/attendance-settings.js` (nova), montada em `/api/attendance-settings`, com `auth` + `requireConfigItem(ATTENDANCE_SETTINGS_CONFIG_ITEM)` e município por `pickMunicipalityId` (padrão de `whatsapp-templates.js`):
  - `GET /` → `{ menu, sectors }`, onde `sectors` são os setores ativos com a quantidade de pessoas que podem assumir atendimentos em cada um (para o aviso de setor vazio).
  - `PUT /menu` → valida e salva; devolve o menu salvo.
  - Rodada 2: `PUT /messages`, `PUT /hours`, `PUT /auto-close` (mesma chave, seção própria cada).
- `backend/src/routes/config.js`: `attendance_settings` em `VALID_CONFIG_ITEMS` do validador de grupos. A chave `attendance_settings` **não** entra no `PUT /config/:key` genérico (só pela rota nova).
- `backend/src/municipalityDefaults.js`: grupo padrão "Acesso total" de município novo ganha o item.
- `attendance-access.js`: exportar a contagem de quem atende por setor reaproveitando `assigneesOf` (sem duplicar a regra); nova habilidade `tag: open && reachable` em `attendanceAbilities` (mesma regra de alcance de transferir/encerrar, só com atendimento aberto).

**START (rodada 1)**
- `start-message.js`: as linhas da lista vêm do menu configurado (`id` da opção, `title` = nome); some `MENU_OPTIONS`; `startPortalText` fica só com o caso de "Solicitar procedimento".
- `start-inbound.js`: o `list_reply` é procurado no menu atual do município (lido na mesma transação, com o lock da conversa já existente):
  - "Solicitar procedimento" → reply de hoje (Flow, ou link do portal sem Flow);
  - qualquer outra opção (inclui "Falar com atendente") → abre atendimento no destino da opção (setor inativo ou inexistente → Triagem) com a etiqueta = nome da opção, e enfileira a confirmação;
  - ID que não existe mais no menu → manda o menu de novo (em vez de ignorar).
- `start-dispatch.js`: o menu enviado é montado a partir da configuração; em `handOverToTriage` (Meta recusou o Flow) o atendimento abre com a etiqueta = nome atual de "Solicitar procedimento".
- `attendance-inbound.js`: `openTriageAttendance` é substituída por `openAttendance(client, inbound, { sectorId = null, tags = [] })`; o evento `opened` grava `to_sector_id` quando há setor. Com o START desligado, continua abrindo na Triagem sem etiqueta.

**Etiquetas na central (rodada 1)**
- `repositories/whatsapp-attendances.js`: `createAttendance` com `sector_id` e `tags`; `updateAttendanceTags`; filtro `tags && $n::text[]` na lista; `countAttendanceGroups` passa a agrupar também por `tags`.
- `attendance-queries.js`: `readDeskFilters` lê `tag` da query (descarta valores vazios/longos); `countDeskOptions` conta por etiqueta mantendo os outros filtros, no mesmo esquema das contagens atuais; `listDesk` devolve `tagOptions` (nomes do menu atual).
- `attendance-views.js`: `tags` no card e nos detalhes.
- `routes/whatsapp-attendance.js`: `PUT /:id/tags` com `{ tags }` — só quem tem `can.tag`; aceita nomes do menu atual e mantém os que já estavam gravados; no máximo 10 etiquetas, sem repetição.

**Rodada 2**
- Mensagens: `start-message.js`/`start-dispatch.js` usam saudação (com `{município}` substituído) e confirmação da configuração; `attendance-close-notice.js` usa o texto de encerramento pela equipe dentro da janela (fora dela, continua o modelo aprovado).
- Horário: função pura `isWithinAttendanceHours(hours, now)` no fuso `America/Sao_Paulo`; desligado = sempre dentro. Em `start-inbound.js`, ao abrir atendimento fora do horário, enfileira `OUT_OF_HOURS` em vez da confirmação.
- Encerramento: `backend/src/services/whatsapp-attendance/attendance-auto-close.js` (novo) com verificação a cada 5 minutos (`setInterval(...).unref()`, padrão de `procedure-reminders.js`), iniciada em `server.js`. Fecha, município a município com o encerramento ligado, os atendimentos abertos cuja última mensagem é da equipe (`origin = agent`) e foi enviada há pelo menos X horas, sem mensagem do cidadão depois. Usa a mesma função de encerramento da equipe (lock do atendimento, evento `closed` sem autor e motivo "Sem resposta do cidadão") e manda o aviso de encerramento por falta de resposta pela regra do aviso de encerramento atual (texto dentro da janela; fora dela, modelo aprovado se houver; senão não sai). Lote limitado por execução para não pesar no Render.

### Banco de dados

**Rodada 1 — SQL novo `backend/src/db/sql/2026-11-30-attendance-settings.sql`, chamado em `runMigrations()`**
- `ALTER TABLE whatsapp_attendances ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';`
- `DELETE FROM whatsapp_start_replies WHERE kind IN ('track_request', 'consult_microchip', 'see_adoptions');` (registros de envio de teste dos tipos que saem — decisão assumida, ver Perguntas).
- Troca da restrição `whatsapp_start_replies_kind_check` para `('menu', 'request_procedures', 'attendant_confirmation', 'service_unavailable')`, só quando ela ainda tiver os tipos antigos (mesmo padrão `DO $$ ... IF NOT EXISTS` do SQL de tipos, para o boot não travar a tabela toda vez).

**Rodada 2 — SQL novo `backend/src/db/sql/2026-11-30-attendance-out-of-hours.sql`**
- Restrição de tipos do START com `out_of_hours_notice`, no mesmo padrão condicional.

A configuração fica na tabela `config` já existente (chave `attendance_settings` por município); não há tabela nova.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. O boot aplica os SQL no deploy: confirmar com o usuário antes do push.

### Infra/Deploy

- Sem variável de ambiente nova.
- Rodada 2: uma verificação periódica nova (5 min) no mesmo processo, leve e em lote limitado.
- O deploy aplica os SQL no boot.

---

## Arquivos provavelmente afetados

- `shared/attendance-settings-contract.js` _(novo)_
- `shared/whatsapp-start-contract.js`
- `shared/whatsapp-attendance-contract.js` _(se precisar de constante das etiquetas)_
- `backend/src/db/sql/2026-11-30-attendance-settings.sql` _(novo)_, `backend/src/db/sql/2026-11-30-attendance-out-of-hours.sql` _(novo, rodada 2)_
- `backend/src/db/migrations.js`
- `backend/src/routes/attendance-settings.js` _(novo)_, `backend/src/routes/config.js`, `backend/src/routes/whatsapp-attendance.js`
- `backend/src/server.js` _(montar a rota; rodada 2: iniciar a verificação)_
- `backend/src/municipalityDefaults.js`
- `backend/src/services/attendance-settings/*` _(novo)_
- `backend/src/services/whatsapp-start/start-inbound.js`, `start-message.js`, `start-dispatch.js`
- `backend/src/services/whatsapp-attendance/attendance-inbound.js`, `attendance-access.js`, `attendance-queries.js`, `attendance-views.js`, `attendance-actions.js`, `attendance-close-notice.js`, `attendance-auto-close.js` _(novo, rodada 2)_
- `backend/src/repositories/whatsapp-attendances.js`, `whatsapp-start-replies.js`
- `src/App.tsx` _(arquivo grande: só item do menu de Configurações, item de Permissões e renderização da área)_
- `src/api.ts`
- `src/features/attendance-settings/*` _(novo)_
- `src/features/whatsapp-attendance/attendance-card.tsx`, `attendance-details.tsx`, `attendance-filters.tsx`, `attendance-types.ts`, `use-attendance-desk.ts`
- `src/features/whatsapp-integration/whatsapp-start-card.tsx`
- Testes em `backend/test/` (inclui `whatsapp-start-postgres.test.js`) e nas features do front

---

## O que será removido

- `MENU_OPTIONS` fixo em `backend/src/services/whatsapp-start/start-message.js`.
- `WhatsappStartOption.TRACK`, `WhatsappStartOption.MICROCHIP`, `WhatsappStartOption.ADOPTIONS` em `shared/whatsapp-start-contract.js` e os casos correspondentes em `startPortalText`.
- O conjunto `START_OPTIONS` montado do enum em `start-inbound.js` (a validação passa a ser pelo menu configurado).
- Os tipos `track_request`, `consult_microchip`, `see_adoptions` da restrição de `whatsapp_start_replies` e os registros desses tipos (SQL novo — não executar automaticamente).
- `openTriageAttendance` em `attendance-inbound.js` (substituída por `openAttendance`) e os imports que ficarem órfãos.
- Testes que conferem as 5 opções fixas e os 3 textos de portal que saem (atualizados para o menu configurável).
- O texto do card "START e formulário" que descreve o menu fixo.
- Rodada 2: as constantes `ATTENDANT_CONFIRMATION_TEXT` (`start-message.js`), `CLOSE_NOTICE_TEXT` (`attendance-close-notice.js`) e o texto fixo dentro de `startMenuText` — os textos passam a ser o padrão do contrato da configuração, sem cópia nos serviços.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

**Rodada 1 — Menu e etiquetas**

1. Criar `shared/attendance-settings-contract.js` (chave, item, fixas, padrão, limites, leitura/validação do menu) e ajustar `shared/whatsapp-start-contract.js`.
2. Criar o SQL `2026-11-30-attendance-settings.sql` e chamá-lo em `runMigrations()` (sem executar).
3. Serviço do menu + rota `/api/attendance-settings` (`GET /`, `PUT /menu`), item no validador de grupos e no grupo padrão, contagem de quem atende por setor.
4. START: menu montado da configuração; escolha → `openAttendance` no destino com a etiqueta + confirmação; ID desconhecido → menu de novo; Flow recusado → atendimento com a etiqueta de "Solicitar procedimento".
5. Etiquetas no servidor: repositório (criar com setor/etiquetas, atualizar, filtrar, agrupar), filtros e contagens, habilidade `tag`, rota `PUT /:id/tags`, `tags` nas views.
6. Central na tela: etiquetas no card e nos detalhes (com edição) e filtro "Etiqueta".
7. Configurações na tela: item e aba "Menu", item de permissão, feature `attendance-settings` com a lista editável; texto do card do START.
8. Testes da rodada 1.

**Rodada 2 — Mensagens, Horário e Encerramento**

9. Contrato: padrões, limites e leitura/validação de mensagens, horário e encerramento.
10. Rotas `PUT /messages`, `PUT /hours`, `PUT /auto-close`.
11. Mensagens configuráveis no START e no aviso de encerramento; remover as constantes fixas.
12. Horário: `isWithinAttendanceHours`, aviso `OUT_OF_HOURS` (SQL `2026-11-30-attendance-out-of-hours.sql`).
13. Encerramento automático: serviço periódico, iniciado em `server.js`.
14. Abas "Mensagens", "Horário" e "Encerramento" na tela.
15. Testes da rodada 2.
16. Rodar as validações uma vez ao final de cada rodada.

---

## Regras de negócio identificadas

- Quem edita a Central de atendimento: o item de permissão "Central de atendimento" do grupo; o admin sempre; sem grupo ativo, o gestor.
- No máximo 10 opções (regra da Meta para a lista); nome com até 24 caracteres; nomes únicos (sem diferenciar maiúsculas e espaços nas pontas); nome obrigatório.
- "Solicitar procedimento" é fixa: não pode ser apagada nem ganhar destino; só o nome muda; manda o Flow (ou o link do portal sem Flow), não abre atendimento — exceto quando a Meta recusa o Flow, que abre na Triagem com a etiqueta dela.
- "Falar com atendente" é fixa e sempre a última: não pode ser apagada, movida nem trocar de destino (Triagem); só o nome muda.
- As demais opções: destino Triagem (padrão) ou setor ativo; podem ser renomeadas, reordenadas e apagadas.
- Escolher uma opção abre o atendimento no destino com a etiqueta = nome da opção na hora; setor que ficou inativo ou foi apagado → Triagem.
- Com atendimento aberto o menu não aparece (regra atual mantida).
- Escrever em vez de escolher → menu de novo (regra atual mantida); START desligado → toda mensagem abre na Triagem sem etiqueta (regra atual mantida).
- Etiquetas somam: a do menu + as que o atendente põe; o atendente tira qualquer uma. Só se adicionam nomes do menu atual.
- Renomear uma opção não muda as etiquetas de atendimentos antigos.
- Quem mexe nas etiquetas: responsável pelo atendimento, qualquer um com acesso se não há responsável, ou quem gerencia atendimentos de outras pessoas; só com o atendimento aberto.
- Filtro "Etiqueta": opções = nomes do menu atual; várias etiquetas somam (qualquer uma); combina com os outros filtros; cada opção mostra a contagem.
- Rodada 2: textos com padrão = texto atual; saudação aceita `{município}`; horário desligado por padrão (sempre dentro do horário); fora do horário → abre e manda o aviso em vez da confirmação; encerramento automático desligado por padrão, de 1 a 23 horas, contado a partir da última mensagem da equipe, só quando ela é a última da conversa.

---

## Regras multi-tenant e segurança

- Município da configuração resolvido no servidor (`pickMunicipalityId`); nunca pelo corpo da requisição.
- `requireConfigItem("attendance_settings")` em todas as rotas da configuração; a chave não pode ser gravada pelo `PUT /config/:key` genérico.
- Setor de destino validado contra os setores ativos **do próprio município** (`castragestao:teams`).
- Leitura do menu no START sempre pelo `municipality_id` da conversa.
- Etiquetas: rota da central com o ator já escopado (`loadAttendanceActor`), atendimento só se visível ao ator (`loadVisibleAttendance`), nomes validados contra o menu do mesmo município.
- Encerramento automático: consulta e encerramento por município, com o lock do atendimento.
- Auditoria das alterações da configuração (sem dados sensíveis).
- Sem impacto em relatórios/PDFs.

---

## Validações necessárias

- `PUT /menu`: array; 2 a 10 itens; as duas fixas presentes, com os IDs fixos, "Falar com atendente" por último; IDs únicos (as novas recebem `crypto.randomUUID()` no servidor quando vierem sem ID); nome texto, aparado, 1–24 caracteres, único; destino `null` ou ID de setor ativo do município; fixas sem destino próprio.
- `PUT /:id/tags`: array de textos, até 10, sem repetição, cada um nome do menu atual ou já gravado no atendimento.
- Query `tag` do filtro: lista separada por vírgula, valores aparados e limitados em tamanho.
- Rodada 2: textos obrigatórios, aparados, até 1024 caracteres; horário com 7 dias, `HH:MM` válido e início antes do fim nos dias ligados; encerramento com inteiro de 1 a 23.
- Mensagens de erro em português, humanizadas, sem detalhes internos.

---

## Testes necessários

### Frontend

- Lista do menu: mostra o padrão; criar, editar na linha, reordenar e apagar; fixas sem lixeira/setas e sem destino editável; contador `N/24` e limite de 10; aviso de setor sem ninguém; erros de validação.
- Configurações: item "Central de atendimento" visível só com o item de permissão (ou admin/gestor sem grupo); item na tela de Permissões.
- Central: etiquetas no card; edição nos detalhes só com `can.tag`; filtro "Etiqueta" com contagem.
- Rodada 2: abas Mensagens, Horário e Encerramento (preencher, salvar, erros).

### Backend

- Contrato: leitura com padrão, validação (limites, fixas, nomes únicos, setor).
- Rota: 403 sem o item; município sempre o do usuário (não-global); admin com município escolhido; salvar e ler de volta.
- START (incluindo `whatsapp-start-postgres.test.js`): lista montada da configuração; opção → atendimento no setor certo com etiqueta e confirmação; setor inativo → Triagem; "Solicitar procedimento" → Flow/link; ID desconhecido → menu de novo; Flow recusado → atendimento com a etiqueta.
- Etiquetas: `PUT /:id/tags` com e sem `can.tag`, nomes fora do menu recusados, isolamento entre municípios; filtro e contagem por etiqueta.
- Rodada 2: textos configurados usados no envio (com `{município}`); `isWithinAttendanceHours` (dias, limites, fuso); aviso fora do horário; encerramento automático (só quando a última mensagem é da equipe, respeita X horas, não toca em outros municípios, registra o evento, aviso pela regra de janela/modelo).

Todos os testes com valores falsos (sem token, ID de conta ou telefone reais).

### Conferência manual (tela)

- Configurações → Central de atendimento → Menu: criar uma opção ligada a um setor, renomear, reordenar, apagar; tentar passar de 10.
- No WhatsApp de teste: o menu traz as opções na ordem configurada; escolher uma abre o atendimento no setor certo com a etiqueta.
- Na central: etiqueta no card, edição nos detalhes, filtro "Etiqueta".
- Rodada 2: textos novos chegando no WhatsApp; aviso fora do horário; encerramento automático depois do tempo configurado.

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

- **Comportamento do número de teste muda:** somem "Acompanhar solicitação", "Consultar microchip" e "Animais para adoção" do menu (combinado; tudo ainda é teste na conta da Aether).
- **Janela de 24 h:** o limite de 23 h não garante que o aviso de encerramento automático saia dentro da janela, porque o tempo conta a partir da última mensagem da equipe. Fora da janela vale a regra do encerramento atual (modelo aprovado se houver; senão o aviso não sai).
- **Etiquetas por nome:** renomear uma opção não altera atendimentos antigos; o filtro só oferece os nomes atuais.
- **Grupos existentes** não recebem o item novo sozinhos; é preciso marcar em Permissões (o grupo padrão de município novo já vem com ele).
- **Multi-tenant:** configuração, destino e etiquetas sempre escopados pelo município resolvido no servidor.
- **Contrato front/back:** `tags`, `can.tag` e `tagOptions` precisam chegar juntos nas duas pontas.
- **Migrations:** SQL novo aplicado no boot; nunca editar SQL já aplicado; confirmar com o usuário antes do push.
- **Produção:** commit e push direto em `main` aciona o deploy no Render.
- **Tamanho de arquivo:** `start-inbound.js`, `attendance-queries.js` e `whatsapp-attendances.js` crescem; separar responsabilidades se passarem de 250 linhas.

---

## Perguntas em aberto

O plano foi aprovado sem resposta às perguntas abaixo; ficam valendo as recomendações:

1. **Registros antigos do START:** o SQL apaga os registros de envio dos 3 tipos que saem, para a restrição ficar só com os tipos em uso. _(assumido: apagar — é tudo teste)_
2. **Quem mexe nas etiquetas:** mesma regra de alcance de transferir/encerrar (responsável, sem responsável, ou quem gerencia os de outras pessoas), só com o atendimento aberto. _(assumido)_
3. **Encerramento automático:** conta a partir da última mensagem da equipe, e o aviso segue a regra de janela/modelo do encerramento atual. _(assumido)_
4. **Horário:** vem desligado (sempre dentro do horário) até alguém configurar. _(assumido)_

---

## Critérios de aceite

A implementação deve ser considerada pronta quando:

- Configurações → Central de atendimento aparece só para quem tem o item de permissão (admin sempre; gestor sem grupo).
- O menu padrão traz Solicitar procedimento, Castração, Adoção e Falar com atendente; as fixas não podem ser apagadas nem movidas (só renomeadas).
- Criar, editar na linha, reordenar e apagar opções funciona, com no máximo 10 opções e nomes de até 24 caracteres, únicos.
- No WhatsApp, a lista traz as opções configuradas; escolher uma opção normal abre o atendimento no destino (Triagem ou setor) com a etiqueta e a confirmação; "Solicitar procedimento" manda o Flow ou o link.
- A central mostra as etiquetas, permite pôr e tirar (com `can.tag`) e filtra por etiqueta com contagem.
- Nada do menu fixo antigo sobra no código (itens de "O que será removido" apagados).
- Rodada 2: os 5 textos são editáveis e usados nos envios; o horário gera o aviso de fora do horário; o encerramento automático fecha só quando a última mensagem é da equipe, depois do tempo configurado, e registra no histórico.
- Typecheck, testes do front, testes do back e build passando.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas; rodada 1 e rodada 2 podem ser commits separados.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Reutilizar componentes e classes existentes (`Card`, `ConfigSectionHeader`, `ConfigField`, `ConfigActiveToggle`, `MultiSelectDropdown`, `config-list-*`); sem classe CSS própria por feature quando já houver equivalente.
- Nada de rota, tela ou caminho de teste no código de produção.
- Atualizar testes conforme descrito.
