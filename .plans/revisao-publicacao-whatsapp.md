# Plano de Implementação: Revisão e publicação da central, do START e do Flow do WhatsApp

## Origem

- Arquivo de especificação: pedido do usuário em 2026-11-30 ("aplicar um plano para revisar, corrigir e mandar tudo para produção no próximo finalizar").
- Planos revisados: `.plans/central-atendimento-whatsapp.md` (rodadas A, B e C), `.plans/start-atendimento-whatsapp.md`, `.plans/start-flow-producao.md`.
- Data do planejamento: `2026-11-30`
- Classificação: `frontend + backend + database` (com deploy). A revisão cobre todas as camadas do que ainda não foi publicado, e o deploy aplica SQL novo no banco de produção durante o boot.

---

## Resumo

Revisar, corrigir e publicar de uma vez tudo o que está pronto e ainda não subiu para produção:

| Entrega | Situação em 2026-11-30 |
|---|---|
| Rodada A — permissões da central e cor do setor | commit local `0e98eff` |
| Rodada C — tela da central | commit local `58c41bb` |
| START e back da central (rodada B) | commit local `d4d4cc3` |
| Ajuste de layout da central (outra sessão) | commit local `2014fe8` |
| START e Flow prontos para produção (`.plans/start-flow-producao.md`) | sem commit |

A `main` local está 4 commits à frente e 0 atrás da `origin/main` (`d11fe5e`): o push vai sem conflito.

---

## Decisões (aprovado com "1" sem resposta às perguntas; valem as sugestões)

1. O CSS da central volta para o `src/styles.css`: o `2014fe8` criou `src/features/whatsapp-attendance/attendance.css` e `attendance-chat.css`, importados pela tela; nenhuma outra tela do app faz isso e o `AGENT.md` pede um padrão só por problema.
2. A pasta `central_atendimento/` (escopo, análise, HTML de referência) fica fora do repositório; as decisões já estão no plano da central.
3. Backup do banco de produção antes do push é passo obrigatório do `/finalizar`, feito pelo usuário no Render.

---

## Escopo

### Dentro do escopo

- Revisão técnica dos 4 commits locais e da entrega sem commit, pela lista de verificação abaixo.
- Correção do que a revisão achar, em commits pequenos e próprios, com teste quando for regra.
- CSS da central de volta ao `styles.css` (decisão 1).
- Bateria completa, inclusive os testes no Postgres local (com autorização).
- Commit da entrega do START e do Flow, com as anotações dos planos.
- Preparação do `/finalizar`: lista de commits, confirmação do SQL de produção, backup e push.
- Roteiro depois do deploy.

### Fora do escopo

- Funcionalidade nova.
- Respostas rápidas, vínculo manual de solicitação, retenção de mensagens (já fora do plano da central).
- Alteração de `.env`, variáveis do Render, CI/CD ou configuração de deploy.
- Publicação do Flow na Meta e ligar o START (passos do usuário pelo roteiro).
- `flow/relatorio_flow_protecao_animal.md` e `central_atendimento/` no repositório.

---

## Leitura de contexto

- `/AGENT.md`
- `.plans/central-atendimento-whatsapp.md`, `.plans/start-atendimento-whatsapp.md`, `.plans/start-flow-producao.md`
- `git log origin/main..HEAD` e `git status` de 2026-11-30 00:23
- Commit `2014fe8` (layout): `attendance.css` (345 linhas) e `attendance-chat.css` (146) novos, 250 linhas tiradas do `styles.css`; as regras compartilhadas do `MultiSelectDropdown` (`.multi-select-clear`, `.multi-select-row.is-divided`) continuam no `styles.css`.
- Varredura inicial: sem `console.log`, `TODO`, `debugger` ou `as unknown as` novos; `FLOW_ENDPOINT_PATH` (`flow-health.js`) repete o caminho montado em `backend/src/server.js`.

---

## Lista de verificação da revisão

1. **Multi-município e permissões**
   - Central: ator e município por `tenant.js`; visibilidade por setor e pessoa; 404 para o que a pessoa não vê; ações com permissão no servidor.
   - Arquivos recebidos: só para quem vê um atendimento do contato; tipos inseguros baixados como bytes.
   - START: município pelo `phone_number_id`; número compartilhado ou desconhecido sem município.
   - Verificação do Flow e cadastro da chave: só master; auditoria sem o valor da chave.
   - Configuração: cor do setor e permissões do grupo validadas no servidor.
2. **Segredos e dados pessoais**
   - Nenhum token, App Secret, chave, telefone, texto de mensagem, `flow_token` ou resposta bruta da Meta em log, erro ou resposta.
3. **Concorrência**
   - Assumir, transferir, encerrar e reabrir com trava da linha; um atendimento aberto por telefone (índice único).
   - Menu e envio do START com a trava do contato; status da Meta que chega antes do registro da mensagem.
4. **Banco**
   - `2026-11-29-whatsapp-webhook.sql`, `2026-11-30-whatsapp-attendance.sql` e `2026-11-30-whatsapp-start.sql` idempotentes, lidos no boot nessa ordem, e `grantDefaultGroupAttendancePermissions` depois deles.
   - Nenhum SQL já aplicado em produção foi editado.
   - Efeito em produção conferido: troca da chave de `whatsapp_messages` para `id`, `wamid` sem obrigatoriedade, colunas novas, `origin` preenchida e obrigatória, remoção de `attendance_status` e de `created_by`.
   - `migrations.js` descreve o schema final.
5. **Código morto e duplicação**
   - Exports, imports, funções, CSS, classes e testes sem uso.
   - Uma definição só para valores de domínio e caminhos (ex.: o caminho do endpoint do Flow).
6. **Regras do `AGENT.md`**
   - Camadas (routes → services → repositories), arquivos acima de 250 linhas justificados, enums no contrato compartilhado, código novo em inglês, um padrão só por problema.
7. **Tela**
   - Central: carregando, erro, vazio, sem WhatsApp configurado; filtros; ações do card; chat (rolagem, rascunho, status, reenvio, janela de 24 h); detalhes; celular.
   - Cartão "START e formulário": salvar, verificação, cadastro da chave.
   - Acessibilidade: nomes acessíveis, foco visível, indisponibilidade com motivo.
   - Textos humanizados e em português.

---

## Impacto por área

### Frontend

- `src/features/whatsapp-attendance/`: CSS de volta ao `styles.css` (sem o import dos dois arquivos) e correções da revisão.
- `src/features/whatsapp-integration/`, `src/features/teams/`, `src/App.tsx` (só os pontos da central): correções da revisão.

### Backend

- `backend/src/services/whatsapp-attendance/`, `whatsapp-start/`, `whatsapp-flow/`, rotas `whatsapp-attendance.js`, `whatsapp.js`, `whatsapp-flow.js`: correções da revisão.

### Banco de dados

- Nenhum SQL novo previsto. Se a revisão achar problema num dos SQLs de 2026-11-30, a correção vai no próprio arquivo, porque ele ainda não rodou em produção.
- O deploy aplica, no boot, os SQLs da central e do START e completa as permissões do "Acesso total".

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. Os testes no Postgres usam só o banco local, num esquema temporário apagado no fim, e só com autorização do usuário.

### Infra/Deploy

- Push único em `main` (aciona o Render) com todos os commits locais, só com autorização no `/finalizar` e depois do backup.
- Variáveis do Render conforme `.plans/start-flow-producao.md` (conferência do usuário; o START fica desligado até lá).

---

## Arquivos provavelmente afetados

- `src/features/whatsapp-attendance/attendance.css` e `attendance-chat.css` (removidos; conteúdo para `src/styles.css`)
- `src/features/whatsapp-attendance/whatsapp-attendance-view.tsx` (sem os imports de CSS)
- `src/styles.css`
- `backend/src/services/whatsapp-flow/flow-health.js`, `backend/src/server.js` (caminho do endpoint do Flow numa definição só)
- Demais arquivos das entregas, conforme a revisão
- `.plans/start-flow-producao.md`, `.plans/central-atendimento-whatsapp.md`, `.plans/start-atendimento-whatsapp.md`, `.plans/revisao-publicacao-whatsapp.md` (andamento)

---

## O que será removido

- `src/features/whatsapp-attendance/attendance.css` e `attendance-chat.css`, com os imports deles; as regras voltam para o `src/styles.css`, sem duplicar o que já existe lá.
- Constantes, exports, imports, CSS e testes que a revisão achar sem uso.
- A segunda definição do caminho do endpoint do Flow.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Conferir o estado do repositório (commits locais, `origin/main`, arquivos sem commit) e que nenhuma outra sessão está mexendo nos mesmos arquivos.
2. Commitar primeiro a entrega do START e do Flow (`.plans/start-flow-producao.md`), com os planos atualizados, depois de typecheck, testes e build — assim a revisão parte de uma base inteira.
3. Revisar pela lista de verificação, commit a commit (`0e98eff`, `58c41bb`, `d4d4cc3`, `2014fe8`, e o novo), anotando cada achado.
4. Corrigir os achados em commits pequenos e próprios, com teste quando for regra. Achado que exija decisão de produto: parar e perguntar.
5. CSS da central de volta ao `styles.css` (decisão 1), conferindo que nenhuma regra antiga da central ficou duplicada.
6. Bateria completa: `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js`, `npm run build`, e os testes no Postgres local com `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` (pedir autorização antes de rodar).
7. Varrer o diff de tudo o que vai no push por token, ID de conta, App Secret, chave e telefone reais.
8. Atualizar o andamento nos planos e encerrar a implementação sem push. O envio é do `/finalizar`.

---

## Regras de negócio identificadas

- As regras são as dos planos revisados; a revisão confere que o código as cumpre e não cria novas.
- Nada de rota, tela ou caminho de teste no código de produção.
- O START só liga com o Flow publicado; desligar o START é o caminho de volta sem deploy.

---

## Regras multi-tenant e segurança

- Município sempre por `tenant.js`; nunca confiar no valor livre do cliente.
- Permissões validadas no servidor em toda leitura e ação.
- Nenhum segredo sai do servidor; logs só com motivos e identificadores internos.
- Arquivos e dados de solicitações só pelo vínculo do WhatsApp, nunca por coincidência de telefone.

---

## Validações necessárias

- As já previstas nos planos revisados; a revisão confere que estão no servidor e no front.

---

## Testes necessários

### Frontend

- Os existentes da central, do cartão do START e do campo de cor, ajustados se a revisão mudar comportamento.
- Teste novo para cada correção de regra.

### Backend

- Os existentes da central, do webhook, do START, do Flow e da verificação.
- Testes no Postgres local (com autorização): central (`whatsapp-attendance-postgres`), webhook (`whatsapp-webhook-postgres`), START (`whatsapp-start-postgres`).
- Teste novo para cada correção de regra.

### Conferência manual (tela)

- Central: fila, filtros, ações do card, chat, detalhes, celular.
- Configurações: cor do setor, seção "Central de atendimento" no grupo, cartão "START e formulário".
- Depois do deploy, o roteiro abaixo.

---

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

Testes no Postgres exigem `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` apontando para o banco local, e autorização do usuário.

---

## Roteiro do `/finalizar` e depois do deploy

1. **Antes do push:** o usuário faz o backup do banco de produção no Render.
2. **No `/finalizar`:** lista de commits que vão no push; confirmação do SQL que o boot aplica (central e START, permissões do "Acesso total"); push com autorização.
3. **Render:** conferir as variáveis (`WHATSAPP_TOKEN_<CONTA>`, `WHATSAPP_APP_SECRET`, `WHATSAPP_FLOW_PRIVATE_KEY`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `APP_PUBLIC_URL`) e remover as que saíram ou não são lidas.
4. **Na tela, como master:** ID do Flow e "Verificar Flow"; cadastrar a chave no número se a verificação pedir.
5. **Na Meta:** endpoint do Flow apontando para a produção, Flow ligado ao app do App Secret, publicar o Flow.
6. **Ligar o START** no município e conferir com uma conversa real.
7. **Caminho de volta:** desligar o START na tela. Para o código, reverter os commits com commit novo; os SQLs não se desfazem com o revert, mas só mexem em colunas que o código antigo também não usa.

---

## Riscos e pontos de atenção

- Banco de produção: troca da chave de `whatsapp_messages` e remoção de colunas numa tabela com dados; idempotente, mas só roda de verdade no boot. Backup antes.
- Sem os testes no Postgres, travas, índices e SQL repetido vão para produção sem conferência.
- Cinco entregas num deploy só; o START desligado isola a parte do WhatsApp.
- Render gratuito: a consulta periódica da central mantém o serviço acordado com a tela aberta.
- Outra sessão mexendo nos mesmos arquivos durante a revisão: conferir antes de começar e antes de cada commit.
- Produção: commit e push direto em `main`, sem `staging`.

---

## Perguntas em aberto

Respondidas pelas sugestões (ver "Decisões"). Achados da revisão que exijam decisão de produto serão perguntados durante a implementação.

---

## Critérios de aceite

- Cada item da lista de verificação foi conferido em todos os commits do push, e cada achado foi corrigido (ou levado ao usuário, quando é decisão dele).
- O CSS da central está no `styles.css`, sem arquivos de CSS próprios da tela e sem regra duplicada.
- Typecheck, testes, testes do back e build passam; os testes no Postgres passam, quando autorizados.
- A entrega do START e do Flow está commitada; as correções da revisão, em commits próprios.
- Nenhum segredo ou dado real no diff do push.
- O `/finalizar` fica pronto para o backup, a confirmação do SQL e o push.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto, junto com os planos revisados.
- Não executar migrations sem confirmação explícita; testes no Postgres só com autorização.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas; nada de funcionalidade nova.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Nunca criar rota, tela ou caminho de teste no código de produção.
- Não fazer push: o envio é do `/finalizar`.

---

## Andamento

### Revisão feita em 2026-11-30 (sem commit)

- Os commits ficam para o `/finalizar` (a skill `implementar` não commita); a entrega do START e do Flow e as correções desta revisão vão em commits próprios lá.
- Correções:
  - CSS da central de volta ao `src/styles.css`; `attendance.css` e `attendance-chat.css` removidos com os imports.
  - Caminho do endpoint do Flow numa definição só (`FLOW_ENDPOINT_PATH` em `flow-contract.js`, usado por `server.js` e `flow-health.js`).
  - Exports sem uso fora do arquivo deixaram de ser exportados (`readText`, `sectorView`, `UNREAD_OPTION`, `defaultFlowDependencies`).
  - **Beco sem saída no START (decisão do usuário: "menu de novo"):** com um formulário aberto, uma nova mensagem recebia nada. Agora recebe o menu de novo; pedir o formulário outra vez substitui o inacabado (`createFlowSession` apaga as sessões inacabadas do contato), e "Falar com atendente" abre a Triagem. Saíram `hasActiveContactFlow` e `hasActiveFlowSession`.
- Conferidos sem achado: logs dos módulos do WhatsApp (sem telefone, token ou texto), isolamento por município, permissões das rotas, ordem dos SQLs no boot, varredura de segredos no diff do push.
- Testes no Postgres local (autorizados): 15 de 15 passando (central, webhook e START); nenhum esquema temporário sobrou.
