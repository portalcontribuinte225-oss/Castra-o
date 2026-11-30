# Plano de Implementação: START e Flow do WhatsApp prontos para produção

## Origem

- Arquivo de especificação: conversa de 2026-11-29 sobre os tokens do Flow ("organizar de forma limpa e estruturada, já pronta para produção"), com as respostas do usuário.
- Planos relacionados: `.plans/start-atendimento-whatsapp.md` (START, já implementado no commit `4e3b65b`) e `.plans/central-atendimento-whatsapp.md`. Este plano substitui a parte de piloto, rascunho e conclusão simulada do plano do START.
- Data do planejamento: `2026-11-29`
- Classificação: `frontend + backend + database`. No banco sai a parte de teste do SQL do START (nunca aplicado) e uma coluna sem uso; no back saem os caminhos de teste e entram a verificação com a Meta e o diagnóstico do endpoint; no front entram a configuração do START e o botão "Verificar Flow" na integração do WhatsApp.

---

## Resumo

Deixar o START e o formulário do WhatsApp (Flow) prontos para produção: um caminho só para o `flow_token` (o START), sem rota de teste, sem prévia do Flow Builder, sem sessão simulada e sem modo rascunho; credenciais numa lista única, com a chave pública derivada da privada; o master configura o START e confere tudo com a Meta por um botão; o endpoint diz no log por que recusou cada pedido; e um roteiro de publicação com a ordem certa e o caminho de volta.

---

## Decisões do usuário

- Escopo: START com o Flow, prontos para produção (2026-11-29).
- A verificação com a Meta é um botão na tela (2026-11-29).
- **Nada de rota, tela ou caminho de teste no código de produção** (2026-11-29). Isso inclui a rota `test-sessions`, o envio "para teste", a prévia do Flow Builder, a sessão e a conclusão simuladas e o modo rascunho com celulares piloto.
- A prévia do Flow Builder sai (o usuário respondeu "não sei"; aplicada a regra acima).
- O START já estava commitado (`4e3b65b`), junto com o back da rodada B da central.
- Plano aprovado com "1" sem responder às duas perguntas em aberto; valem as sugestões (ver "Perguntas em aberto").

---

## Escopo

### Dentro do escopo

- Integrar o `d11fe5e` (Flow v2, já no GitHub) antes de tudo.
- Remover todos os caminhos de teste do Flow e do START.
- Credenciais do Flow numa lista única; chave pública derivada da privada.
- Configuração do START na tela (ligar/desligar por município e ID do Flow), só para o master.
- Botão "Verificar Flow" com a Meta e a ação "Cadastrar a chave no número".
- Diagnóstico das recusas do endpoint no log, sem dados pessoais.
- Ciclo do token: só o START cria sessão; um formulário vigente por contato.
- Roteiro de publicação neste plano.

### Fora do escopo

- O "Enviar teste" da integração do WhatsApp (modelo de teste da Meta) continua como está.
- Mudanças no conteúdo do Flow (`flow/flow_final.json`) e nas telas do formulário.
- Publicação do Flow na Meta e alteração das variáveis do Render: quem faz é o usuário, pelo roteiro.
- Alteração do `.env`.

---

## Leitura de contexto

- `/AGENT.md`
- `.plans/start-atendimento-whatsapp.md`, `flow/contrato_endpoint.md`
- `shared/server-credential-contract.js`, `shared/whatsapp-start-contract.js`
- `backend/src/routes/whatsapp-flow.js`
- `backend/src/services/whatsapp-flow/` (`flow-endpoint.js`, `flow-crypto.js`, `flow-session.js`, `flow-handler.js`, `flow-message.js`, `flow-test-send.js`, `flow-builder-preview.js`, `screen-submit.js`, `flow-contract.js`)
- `backend/src/services/whatsapp-start/` (`start-settings.js`, `start-dispatch.js`, `start-inbound.js`, `flow-binding.js`)
- `backend/src/repositories/whatsapp-flow-sessions.js`, `whatsapp-start-replies.js`
- `backend/src/services/whatsapp-credentials.js`
- `backend/src/db/sql/2026-11-30-whatsapp-start.sql` (conferido: não aplicado no banco local; a produção não tem o commit)
- `src/features/whatsapp-integration/whatsapp-credentials.tsx`, `use-whatsapp-credentials.ts`
- Estado do git: `main` local com `f3ed426`, `398db2b` e `4e3b65b` não enviados; `origin/main` com `d11fe5e`; arquivos alterados nos dois lados: `flow-contract.js`, `flow-handler.js`, `screen-submit.js`, `backend/test/whatsapp-flow-journey.test.js`; a pasta `flow/` local (fora do git) tem um `flow_final.json` que o `d11fe5e` também traz.
- Alterações sem commit desde antes desta sessão: `flow-crypto.js`, `shared/server-credential-contract.js` e `backend/test/whatsapp-flow-transport.test.js` (leitura da `WHATSAPP_FLOW_PUBLIC_KEY`).

---

## Impacto por área

### Frontend

- `src/features/whatsapp-integration/`: cartão novo "START e formulário" (componente próprio, por exemplo `whatsapp-start-card.tsx`, com hook `use-whatsapp-start.ts`), só para o master:
  - chave "START ligado" por município e campo "ID do Flow" (só dígitos);
  - botão "Verificar Flow", com a lista de itens "ok" ou "corrigir" e a orientação de cada um;
  - ação "Cadastrar a chave no número", visível só quando a chave cadastrada na Meta não bate;
  - estados de carregando, erro e salvando; textos humanizados.
- `src/api.ts`: chamadas de verificação e de cadastro da chave; a configuração do START segue pelo `setConfig` do WhatsApp.
- `whatsapp-integration-tab.tsx`: inclui o cartão novo.
- Testes do cartão (estados, itens da verificação, ação da chave só quando preciso).

### Backend

- **Remoções:** ver "O que será removido".
- **Credenciais** (`flow-crypto.js`): `readFlowCredentials` devolve App Secret, chave privada e senha; a chave pública é derivada da privada (`crypto.createPublicKey`) quando a verificação ou o cadastro precisam dela.
- **START** (`start-settings.js`, `whatsapp-credentials.js`): a configuração passa a ser `start: { flowId }` (presente = ligado). Sem `mode` e sem `testPhones`. Ao salvar, `flow-binding.js` confere que o número e o Flow pertencem à conta do município e que o Flow está `PUBLISHED`.
- **Envio do Flow** (`flow-message.js`): sem o parâmetro `mode` (o padrão da Meta é publicado).
- **Ciclo do token** (`flow-session.js`, `start-dispatch.js`, `whatsapp-flow-sessions.js`): só o START cria sessão; ao criar, as sessões inacabadas do mesmo contato no município são removidas na mesma transação (o botão antigo passa a receber 427 e só o formulário mais recente vale). Validade de 72 horas e limpeza das vencidas como hoje.
- **Diagnóstico** (`flow-endpoint.js`, `flow-session.js`): cada recusa registra só o motivo (`signature_invalid`, `decryption_failed`, `token_unknown`, `token_expired`) e o status HTTP; uma resposta acima de 8 s registra `slow_response` com o tempo. "Desconhecido" e "vencido" passam a ser casos separados. Nada da pessoa, do token ou do conteúdo vai para o log.
- **Verificação com a Meta** (novo `backend/src/services/whatsapp-flow/flow-health.js`, adapter de leitura na Graph API, 5 s por chamada, sem devolver a resposta bruta):
  - variáveis do servidor legíveis e chave privada que abre;
  - chave cadastrada no número (`GET /{phone_number_id}/whatsapp_business_encryption`) igual à derivada da nossa chave privada, e estado da assinatura;
  - Flow da conta do número, `status` publicado, sem `validation_errors`, `endpoint_uri` igual a `APP_PUBLIC_URL` + `/api/whatsapp/flow`, `health_status` com envio liberado;
  - App Secret do mesmo app do token (chamada com `appsecret_proof`) e Flow ligado a esse app (`application`).
- **Cadastro da chave** (`POST /{phone_number_id}/whatsapp_business_encryption` com a chave pública derivada): só master, registrado na auditoria (sem o valor da chave).
- **Rotas** (em `backend/src/routes/whatsapp-flow.js` ou em `whatsapp.js`, seguindo o padrão das rotas de integração): `GET` da verificação e `POST` do cadastro da chave, ambas com `auth` + `requireMaster` e município pelo `tenant.js`. A rota de dados do Flow (`POST /api/whatsapp/flow`) continua.

### Banco de dados

- `backend/src/db/sql/2026-11-30-whatsapp-start.sql`: **editado**, porque nunca foi aplicado em nenhum banco (conferido no local; a produção não tem o commit `4e3b65b`). Sai `ALTER TABLE whatsapp_flow_sessions ADD COLUMN simulated` e sai a coluna `mode` (e o `CHECK` dela) de `whatsapp_start_replies`.
- SQL novo e idempotente (por exemplo `2026-11-30-whatsapp-flow-sessions-creator.sql`), lido no boot depois dos outros: `ALTER TABLE whatsapp_flow_sessions DROP COLUMN IF EXISTS created_by`, porque essa tabela pode já existir em produção.
- `migrations.js`: lê o SQL novo.
- Antes de editar o SQL do START, conferir de novo que ele não foi aplicado no banco local; se tiver sido, a remoção das colunas vai no SQL novo em vez da edição.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

- Variáveis necessárias no Render: `WHATSAPP_TOKEN_<CONTA>`, `WHATSAPP_APP_SECRET`, `WHATSAPP_FLOW_PRIVATE_KEY` (e `WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE`, se a chave tiver senha), `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `APP_PUBLIC_URL`.
- Variáveis que deixam de existir: `WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN`, `WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID`, `WHATSAPP_FLOW_PUBLIC_KEY`.
- Variáveis que o código não lê e estão no `.env` local: `WHATSAPP_FLOW_CLIENT_ID`, `WHATSAPP_SANDBOX_PHONE_NUMBER_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`. Quem remove é o usuário.
- Chamadas à Meta só no botão do master, com limite de 5 s cada.

---

## Arquivos provavelmente afetados

- `backend/src/routes/whatsapp-flow.js`
- `backend/src/services/whatsapp-flow/flow-endpoint.js`, `flow-crypto.js`, `flow-session.js`, `flow-handler.js`, `flow-message.js`, `screen-submit.js`, `flow-contract.js`
- `backend/src/services/whatsapp-flow/flow-health.js` _(novo)_
- `backend/src/services/whatsapp-start/start-settings.js`, `start-dispatch.js`, `start-inbound.js`, `flow-binding.js`
- `backend/src/repositories/whatsapp-flow-sessions.js`, `whatsapp-start-replies.js`
- `backend/src/services/whatsapp-credentials.js`
- `backend/src/db/sql/2026-11-30-whatsapp-start.sql` _(editado; nunca aplicado)_
- `backend/src/db/sql/2026-11-30-whatsapp-flow-sessions-creator.sql` _(novo)_
- `backend/src/db/migrations.js`
- `shared/whatsapp-start-contract.js`, `shared/server-credential-contract.js`
- `src/features/whatsapp-integration/` (cartão e hook novos, `whatsapp-integration-tab.tsx`), `src/api.ts`
- `backend/test/whatsapp-flow-journey.test.js`, `whatsapp-flow-transport.test.js`, `whatsapp-credentials.test.js`, `whatsapp-start-postgres.test.js` e testes novos da verificação e do diagnóstico
- `flow/` (documentação do Flow, ver pergunta 2)

---

## O que será removido

- Rota `POST /api/whatsapp/flow/test-sessions` e `backend/src/services/whatsapp-flow/flow-test-send.js`.
- Prévia do Flow Builder: o arquivo `backend/src/services/whatsapp-flow/flow-builder-preview.js` (token `flows-builder-…`, `BUILDER_PREVIEW_PHONE`, `BUILDER_PREVIEW_PROTOCOL_PREFIX`, `readBuilderPreview`), `openPreviewSession` e o parâmetro `preview` em `flow-session.js`, o ramo `session.preview` em `flow-handler.js`, `preview` em `defaultFlowDependencies` (`flow-endpoint.js`) e o rótulo "Protocolo de teste" em `screen-submit.js`.
- Sessão simulada: a coluna `simulated` (no SQL do START, que é editado), o parâmetro `simulated` em `insertFlowSession` e `createFlowSession`, o campo `simulated` da sessão, o ramo `session.simulated` em `flow-handler.js` e a conclusão simulada (`previewProtocol`) em `screen-submit.js`.
- Modo rascunho e piloto do START: `WhatsappStartMode`, `testPhones`, `startSettingsForContact` (a restrição por número piloto), a coluna `mode` de `whatsapp_start_replies` e os filtros por `mode` em `whatsapp-start-replies.js`, `start-dispatch.js` e `start-inbound.js`, e o parâmetro `mode` de `flowMessageContent`.
- `WHATSAPP_FLOW_PUBLIC_KEY`: do contrato `shared/server-credential-contract.js` e de `flow-crypto.js` (descartando as alterações pendentes sem commit que liam essa variável, e o teste delas).
- Coluna `created_by` de `whatsapp_flow_sessions` (pelo SQL novo) e o campo `createdBy` em `insertFlowSession` e `createFlowSession`.
- Testes que só cobrem os caminhos removidos (prévia, simulação, rascunho, envio de teste); os do caminho real são mantidos ou ajustados.
- Imports e constantes que ficarem sem uso depois das remoções.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. **Integrar o GitHub.** Rebasear os commits locais não enviados (`f3ed426`, `398db2b`, `4e3b65b`) sobre `origin/main` (`d11fe5e`), sem força e sem reset destrutivo. Antes, comparar `flow/flow_final.json` local com o do `d11fe5e`: se forem iguais, a cópia local sai para o git trazer a dele; se forem diferentes, parar e perguntar. Resolver os conflitos em `flow-contract.js`, `flow-handler.js`, `screen-submit.js` e `whatsapp-flow-journey.test.js` mantendo o Flow v2 e o START. As alterações pendentes da `WHATSAPP_FLOW_PUBLIC_KEY` (que serão removidas) não entram no rebase.
2. **Remover os caminhos de teste** (lista acima), ajustando `flow-handler.js`, `flow-session.js`, `screen-submit.js`, `start-*` e os repositórios.
3. **Banco:** conferir que o SQL do START não foi aplicado; editá-lo (sem `simulated` e sem `mode`); criar o SQL novo de `created_by`; ler no `migrations.js`.
4. **Credenciais:** `flow-crypto.js` sem a variável de chave pública; função que deriva a chave pública da privada.
5. **START na configuração:** `start: { flowId }`; validação e conferência com a Meta ao salvar (`flow-binding.js` exigindo `PUBLISHED`).
6. **Ciclo do token:** uma sessão vigente por contato ao criar; validade e limpeza como hoje.
7. **Diagnóstico do endpoint:** motivos de recusa e resposta lenta no log; "desconhecido" e "vencido" separados.
8. **Verificação com a Meta:** `flow-health.js`, rotas do master (verificar e cadastrar a chave, com auditoria).
9. **Tela:** cartão "START e formulário" na integração do WhatsApp; chamadas em `src/api.ts`.
10. **Testes:** remover os dos caminhos de teste; ajustar os do caminho real; criar os da verificação (com respostas falsas da Meta), do cadastro da chave, do diagnóstico, do ciclo do token e do cartão.
11. **Validação:** typecheck, testes, testes do back e build. Os testes no Postgres local (esquema temporário apagado no fim) só com autorização do usuário.

---

## Regras de negócio identificadas

- Só o START cria `flow_token`; cada token vale para um município e um celular, por 72 horas, e é guardado só como hash.
- Cada novo envio do formulário invalida o anterior inacabado do mesmo contato.
- O START só pode ser ligado com o Flow publicado na Meta e pertencente à conta do número do município.
- Desligar o START na tela é o caminho de volta, sem deploy.
- A verificação com a Meta e o cadastro da chave são do master; o cadastro fica na auditoria.
- Toda conclusão do formulário é real: gera protocolo e reserva vaga.
- Com o START ligado e o Flow indisponível na Meta, quem escolhe "Solicitar procedimentos" recebe aviso de indisponível e a opção "Falar com atendente" (pergunta 1).

---

## Regras multi-tenant e segurança

- Município da configuração e da verificação sempre pelo `tenant.js`; o master escolhe o município como nas outras rotas de integração.
- Token do WhatsApp, App Secret e chave privada nunca saem do servidor; a verificação devolve só itens "ok"/"corrigir" e orientações.
- A sessão do Flow continua presa ao município e ao celular que a criaram.
- Logs do endpoint sem dados da pessoa, sem token e sem conteúdo do formulário.
- Respostas da Meta nunca repassadas em bruto à tela.

---

## Validações necessárias

- ID do Flow: só dígitos (`isFlowId`).
- Configuração do START: com o WhatsApp configurado (número, conta e token) e o Flow publicado e da mesma conta.
- Rotas de verificação e cadastro: `auth`, `requireMaster`, município válido.
- Cadastro da chave: só quando a chave privada do servidor abre; envia apenas a chave pública derivada.
- Endpoint do Flow: assinatura, decifragem e token como hoje, com o motivo registrado em cada recusa.

---

## Testes necessários

### Frontend

- Cartão "START e formulário": carregando, erro, salvar, START ligado/desligado, ID do Flow inválido.
- Lista da verificação com itens "ok" e "corrigir"; ação "Cadastrar a chave no número" só quando a chave não bate.

### Backend

- Endpoint: recusa com cada motivo registrado no log e sem dados da pessoa; token desconhecido e vencido separados; resposta lenta registrada.
- Ciclo do token: novo envio invalida a sessão inacabada anterior do contato; sessão de outro município ou celular não abre.
- START: configuração sem `mode`/`testPhones`; recusa de Flow não publicado ou de outra conta; desligar e ligar.
- Verificação com a Meta (respostas falsas): cada item ok/corrigir, tempo esgotado, erro sem vazar resposta bruta.
- Cadastro da chave: só master, auditoria sem o valor, envio da chave derivada.
- Flow completo (journey) sem prévia e sem simulação, gerando protocolo real.
- Postgres (com autorização): SQL do START e o novo aplicados duas vezes sem erro; colunas removidas.

### Conferência manual (tela)

- Cartão "START e formulário" na integração do WhatsApp, visível só para o master.
- "Verificar Flow" com o Flow ainda em rascunho mostrando "corrigir: publique o Flow"; com o Flow publicado e tudo certo, todos os itens "ok".
- Ligar o START e conversar com o número do município pelo celular: menu, "Solicitar procedimentos", formulário abrindo e concluindo com protocolo.

---

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

Testes no Postgres exigem `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` apontando para um banco local, e autorização do usuário.

---

## Roteiro de publicação

1. **Render:** conferir as variáveis necessárias (seção Infra/Deploy) e remover as que deixam de existir ou não são lidas.
2. **Deploy:** só com autorização do usuário (o push em `main` aciona o Render; o boot aplica os SQLs).
3. **Na tela, como master:** credenciais do WhatsApp, ID do Flow e "Verificar Flow". Se a chave do número não bater, "Cadastrar a chave no número" e verificar de novo.
4. **Na Meta:** endpoint do Flow apontando para `APP_PUBLIC_URL` + `/api/whatsapp/flow`, Flow ligado ao mesmo app do App Secret, saúde do endpoint em dia; então publicar o Flow. Publicar não tem volta: para mudar depois, clonar o Flow e trocar o ID na tela.
5. **Ligar o START** no município e conferir com uma conversa real.
6. **Caminho de volta:** desligar o START na tela (sem deploy). Para voltar o código, reverter os commits desta entrega com um commit novo.

---

## Riscos e pontos de atenção

- Integração com o `d11fe5e`: conflitos nos arquivos do Flow; a pasta `flow/` local (fora do git) colide com o `flow_final.json` do commit.
- SQL: editar o do START só é seguro porque ele nunca rodou; se tiver rodado em algum banco até a implementação, a remoção vai num SQL novo. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.
- Sem a prévia do Builder, a prévia interativa do Flow Builder deixa de conversar com o endpoint; a conferência passa a ser pelos testes automatizados e pelo WhatsApp real depois de publicado.
- Publicar o Flow na Meta não tem volta; um erro exige clonar e trocar o ID.
- Chamadas à Meta no botão: limite de tempo, sem resposta bruta, só master.
- Produção: commit e push direto em `main`, sem `staging`; o envio só com autorização no `/finalizar`.

---

## Perguntas em aberto

Respondidas pelas sugestões, já que o plano foi aprovado sem resposta:

1. Com o START ligado e o Flow indisponível na Meta, "Solicitar procedimentos" responde com aviso de indisponível e oferece "Falar com atendente"; o START não se desliga sozinho.
2. Na pasta `flow/`, `contrato_endpoint.md` e `relatorio_flow_protecao_animal.md` entram no repositório como documentação do Flow, com o Flow ID e o estado (rascunho/publicado) atualizados e sem nada de prévia ou simulação.

---

## Critérios de aceite

- Não existe no código rota, envio, token, sessão ou conclusão de teste do Flow ou do START.
- O `flow_token` só é criado pelo START; um formulário vigente por contato; validade de 72 horas.
- A chave pública vem da privada; `WHATSAPP_FLOW_PUBLIC_KEY`, `WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN` e `WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID` não são lidas.
- O master liga o START e informa o ID do Flow na tela; o servidor recusa Flow não publicado ou de outra conta.
- "Verificar Flow" aponta com clareza cada item a corrigir e cadastra a chave no número quando preciso.
- O log do endpoint diz o motivo de cada recusa, sem dados da pessoa.
- A `main` local integra o `d11fe5e` sem perder o Flow v2, o START, a central ou as rodadas A e C.
- Typecheck, testes e build passam; os testes no Postgres passam quando autorizados.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito.
- Nunca criar rota, tela ou caminho de teste no código de produção.

---

## Andamento

### Implementado em 2026-11-29 (sem commit)

- `main` local rebaseada sobre o `d11fe5e` (Flow v2): `0e98eff` (rodada A), `58c41bb` (rodada C), `d4d4cc3` (START e back da central). Único conflito em `whatsapp-flow-journey.test.js`. O `flow/flow_final.json` local era igual ao do commit e saiu da pasta.
- Removidos: rota `test-sessions`, `flow-test-send.js`, `flow-builder-preview.js`, sessão e conclusão simuladas, modo rascunho e celulares piloto do START (`WhatsappStartMode`, `testPhones`, coluna `mode`), `WHATSAPP_FLOW_PUBLIC_KEY` e `created_by` das sessões.
- Ajustes em relação ao plano:
  - `created_by` sai pelo próprio `2026-11-30-whatsapp-start.sql` (nunca aplicado), em vez de um SQL novo.
  - Uma sessão vigente por contato: na revisão de 2026-11-30, o START passou a mandar o menu de novo com um formulário aberto, e um novo formulário apaga o inacabado do contato (ver `.plans/revisao-publicacao-whatsapp.md`).
  - Flow recusado pela Meta: o cidadão recebe o aviso e a conversa vai direto para a Triagem (em vez de só oferecer "Falar com atendente").
  - A leitura da chave privada em Base64 (alteração pendente) foi mantida.
  - Em `flow/`, entrou só o `contrato_endpoint.md` (atualizado). O `relatorio_flow_protecao_animal.md` é o relato da sessão de montagem do Flow, com o JSON repetido e a Prévia do Builder: ficou fora do repositório.
- Novos: `flow-meta.js` e `flow-health.js` (verificação e cadastro da chave), rotas `GET /api/whatsapp/flow-check` e `POST /api/whatsapp/flow-check/key` (só master, cadastro na auditoria), cartão "START e formulário" na integração do WhatsApp.
- Testes: `whatsapp-flow-health.test.js`, `whatsapp-start-card.test.tsx` e ajustes nos testes do Flow, do START e das credenciais. Os testes no Postgres seguem pendentes de autorização.
