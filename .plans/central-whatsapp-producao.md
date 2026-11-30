# Plano de Implementação: Central do WhatsApp funcionando em produção

## Origem

- Arquivo de especificação: pedido do usuário em 2026-11-30 ("mandei o oi e nada ocorre, faça uma análise e testes na central... um plano para deixar tudo funcionando e limpo no código"), depois do deploy `7bd76ba` e do bloqueio da Meta na publicação do Flow (erro 139000, "Blocked by Integrity").
- Planos relacionados: `.plans/central-atendimento-whatsapp.md`, `.plans/revisao-start-flow.md`, `.plans/start-flow-producao.md`, `.plans/whatsapp-teste-template-meta.md`.
- Data do planejamento: `2026-11-30`
- Classificação: `fullstack` (backend, frontend e contrato compartilhado). Sem SQL novo: tudo usa tabelas existentes.

---

## Resumo

Diagnóstico feito antes do plano (2026-11-30):

- **Meta (consulta só leitura com o token de Içara):** número `CONNECTED`, `LIVE`, `CLOUD_API`, qualidade verde, webhook do número apontando para `https://castracao.aethersoftware.com.br/api/whatsapp/webhook`; o app "Sistema de Proteção Animal" está inscrito na conta e recebe o campo `messages` (assinatura `active`). Flow sem erros, saúde `AVAILABLE` em Flow, conta, empresa e app; publicação recusada com 139000/4233020 (integridade da conta).
- **Produção:** `/health` responde 200; a rota do webhook existe (GET sem token → 403). O App Secret do Render é o do app (a "Verificação do Flow" confirmou).
- **Código (teste local num esquema temporário):** um "oi" assinado, no formato da Meta, passa pela rota real → fila → worker → atendimento `000001/2026` na Triagem → aparece na central do gestor e do master. A cadeia funciona.
- **Conclusão:** a falha está na produção e hoje é invisível (só no log do Render). Causas possíveis: a Meta não entrega ao servidor; o evento chega e não é ligado a Içara (ID do número diferente, ou o mesmo número em dois municípios); o evento dá erro e fica tentando para sempre; ou o atendimento abriu e a expectativa era uma resposta no WhatsApp (com o START desligado ninguém responde automaticamente).
- **Achado à parte:** o número aparece para o cidadão como "Aether Software Engineering" (nome de exibição na Meta).

O plano:

1. Diagnosticar a causa real na produção e corrigi-la neste plano.
2. Mostrar na tela, para o master, o estado do recebimento de mensagens, para que essa falha nunca mais fique invisível.
3. Impedir o mesmo número em dois municípios.
4. Ligar o START sem Flow publicado (o menu funciona; "Solicitar procedimentos" manda o link do portal até o Flow ser publicado).
5. Testar a cadeia completa da central no repositório.

---

## Decisões do usuário (2026-11-30)

- Plano aprovado com "1" sem responder às perguntas; ficam as recomendações:
  - **START desligado:** sem resposta automática. Com o START sem Flow, basta ligá-lo para todo contato receber o menu.
  - **Botão "Enviar teste" do WhatsApp** (`POST /api/whatsapp/test`, envia o template de teste da própria Meta): fica. É a conferência de envio pela tela, não um caminho de teste no fluxo do cidadão.
- **Diagnóstico (pergunta 1) e "nada ocorre" (pergunta 2) seguem em aberto:** o `/implementar` pergunta antes de começar (ver "Perguntas em aberto").

---

## Escopo

### Dentro do escopo

- Diagnóstico da produção pela opção que o usuário escolher, e a correção da causa encontrada.
- Cartão "Recebimento de mensagens" na aba WhatsApp (só master), com a rota e o serviço do back.
- Recusa de ID de número já usado por outro município ao salvar a configuração do WhatsApp.
- START com o ID do Flow opcional; "Solicitar procedimentos" sem Flow manda o link do portal.
- Teste da cadeia completa da central (Postgres) e testes das partes novas.
- `flow/contrato_endpoint.md` com o START sem Flow.

### Fora do escopo

- Resposta automática com o START desligado.
- Remover o "Enviar teste" do WhatsApp.
- Mudanças no formulário (Flow), nas telas da central ou nas permissões.
- Ações na Meta (nome de exibição, bloqueio de integridade): são do usuário, pelo roteiro abaixo.
- SQL novo ou índice único no banco para o número (a recusa fica na aplicação, para não travar o boot se a produção já tiver duplicata).

---

## Leitura de contexto

- `/AGENT.md`
- `backend/src/routes/whatsapp-webhook.js`, `backend/src/services/whatsapp-webhook/worker.js`, `process-event.js`
- `backend/src/repositories/whatsapp-events.js` (`findWhatsappMunicipality` exige um município só por `phoneNumberId`; `retryWhatsappEvent` repete a cada 30 s sem limite)
- `backend/src/db/sql/2026-11-29-whatsapp-webhook.sql` (`whatsapp_events`: `payload`, `received_at`, `processed_at`, `next_attempt_at`, `unassociated_changes`, `error`)
- `backend/src/services/whatsapp-attendance/attendance-access.js`, `attendance-queries.js` (Triagem visível para quem tem acesso à central)
- `backend/src/routes/whatsapp.js` (`/flow-check`, `/flow-check/key`, `/test`, só master), `backend/src/services/whatsapp-flow/flow-health.js` (padrão das linhas `ok`/corrigir/não conferido)
- `backend/src/services/whatsapp-credentials.js` (`prepareWhatsappCredentials`), `backend/src/routes/config.js` (`prepareConfigValue`)
- `backend/src/services/whatsapp-start/start-settings.js`, `flow-binding.js`, `start-dispatch.js`, `start-message.js`
- `src/features/whatsapp-integration/whatsapp-start-card.tsx`, `use-whatsapp-start.ts`, `whatsapp-integration-tab.tsx`, `whatsapp-integration-types.ts`, `src/api.ts`
- `shared/request-access-contract.js` (links do portal), `backend/test/fixtures/whatsapp-webhook.js` e `whatsapp-postgres.js`

---

## Impacto por área

### Frontend

- Cartão novo "Recebimento de mensagens" na aba WhatsApp (só master): botão "Verificar recebimento" e linhas no formato da verificação do Flow (certo / corrigir / não conferido), com o que fazer em cada caso.
- Hook dedicado (`use-*.ts`) e método em `src/api.ts`; tipos em `whatsapp-integration-types.ts`.
- Cartão "START e formulário": salva ligado sem ID do Flow; texto novo explicando que, sem Flow publicado, "Solicitar procedimentos" manda o link do portal. "Verificar Flow" continua pedindo o ID.

### Backend

- **Recebimento:** serviço novo em `backend/src/services/whatsapp-webhook/` que reúne, para o município escolhido:
  - última entrega da Meta (o `received_at` mais recente da fila);
  - última mensagem recebida do município (`whatsapp_conversations.last_inbound_at`);
  - mudanças não ligadas a município nos últimos eventos (limite fixo), com o ID do número lido do próprio evento, dizendo se é o número do município e se esse número está em mais de um município;
  - eventos com erro ainda tentando (quantidade e código do erro);
  - assinaturas recusadas desde que o servidor iniciou (registro em memória na rota do webhook: quantidade e horário da última, sem dados da requisição).
- Rota nova em `backend/src/routes/whatsapp.js`, no padrão de `/flow-check` (auth + master + município válido); nada de dado pessoal, texto de mensagem ou token na resposta.
- Consultas novas em `backend/src/repositories/whatsapp-events.js`.
- **Número único:** ao salvar a configuração do WhatsApp, recusar um `phoneNumberId` já usado por outro município ("Este número já está ligado a outro município."), com consulta parametrizada no repositório.
- **START sem Flow:** `readStartSettings` passa a ler o START ligado com o `flowId` opcional; `prepareWhatsappCredentials` aceita ligar sem ID (ID informado e inválido continua recusado); `verifyStartFlowBinding` só confere quando há ID (e continua exigindo o Flow publicado); `start-dispatch.js` envia o formulário só com Flow, senão o link do portal; texto novo em `start-message.js` ("Acesse o portal, selecione <município> e escolha “Solicitar procedimento”: <endereço>").
- O enum/contrato das linhas do recebimento fica centralizado, junto ao da verificação do Flow.

### Banco de dados

- Sem SQL novo e sem mudança de esquema. Só leituras nas tabelas existentes.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. Qualquer consulta ao banco de produção, mesmo só leitura, só com autorização explícita do usuário. Os testes no Postgres usam só o banco local, num esquema temporário apagado no fim.

### Infra/Deploy

- Nenhuma variável nova. O registro de assinaturas recusadas zera a cada reinício do servidor (está dito na tela).

---

## Arquivos provavelmente afetados

- `backend/src/routes/whatsapp.js`, `backend/src/routes/whatsapp-webhook.js`
- `backend/src/services/whatsapp-webhook/inbound-health.js` _(novo)_
- `backend/src/repositories/whatsapp-events.js`
- `backend/src/services/whatsapp-credentials.js`, `backend/src/routes/config.js`
- `backend/src/services/whatsapp-start/start-settings.js`, `flow-binding.js`, `start-dispatch.js`, `start-message.js`
- contrato compartilhado das linhas de verificação (onde hoje está o da verificação do Flow)
- `src/api.ts`, `src/features/whatsapp-integration/` (cartão e hook novos, `whatsapp-start-card.tsx`, `use-whatsapp-start.ts`, tipos, aba)
- `backend/test/whatsapp-desk-chain-postgres.test.js` _(novo)_, `backend/test/whatsapp-start-postgres.test.js`, `backend/test/whatsapp-credentials.test.js`, testes do serviço de recebimento e do front
- `flow/contrato_endpoint.md`
- arquivos da causa real, conforme o diagnóstico

---

## O que será removido

- A exigência do ID do Flow para ligar o START (a recusa "Informe o ID do Flow do START" quando o ID vem vazio, e o bloqueio do botão Salvar sem ID no cartão).
- O texto do cartão "START e formulário" que diz que o Flow precisa estar publicado.
- O "Flow obrigatório" em `readStartSettings` (o START ligado deixa de depender do Flow).

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Diagnóstico: perguntar ao usuário a opção (A, B ou C) e a pergunta 2; com A ou B, achar a causa antes de codar e acrescentar a correção ao plano (anotando no "Andamento").
2. Back, recebimento: repositório (últimos eventos, erros, não ligados, última mensagem do município, municípios com o número), registro em memória das assinaturas recusadas, serviço que monta as linhas, rota só master.
3. Back, número único na configuração do WhatsApp.
4. Back, START sem Flow (settings, credenciais, ligação do Flow, envio, texto).
5. Front: cartão "Recebimento de mensagens" com hook e API; cartão do START sem Flow obrigatório.
6. Testes (ver abaixo).
7. `flow/contrato_endpoint.md`: seção do START sem Flow.
8. Validações: typecheck, testes do front, testes do back, build e testes no Postgres local (com autorização).
9. Anotar o andamento no plano.

---

## Regras de negócio identificadas

- Cada número do WhatsApp pertence a um município só.
- O START pode ser ligado sem Flow; com Flow informado, ele precisa estar publicado na Meta.
- "Solicitar procedimentos": formulário quando há Flow publicado; senão, link do portal do município.
- Com o START desligado, a conversa vai para a Triagem sem resposta automática (sem mudança).
- O estado do recebimento só é visto pelo master.

---

## Regras multi-tenant e segurança

- A rota do recebimento exige master e município válido; o que é do município (última mensagem) é filtrado por `municipality_id`.
- Eventos não ligados são globais: aparecem só para o master, e só o ID do número (não é dado pessoal), sem telefone de cidadão, texto ou nome.
- O registro de assinaturas recusadas guarda só quantidade e horário.
- A recusa de número duplicado não revela qual município usa o número.
- Logs sem telefone, texto ou token, como hoje.

---

## Validações necessárias

- ID do número: só dígitos (já existe) e não usado por outro município.
- ID do Flow: vazio (START sem Flow) ou só dígitos e publicado.
- Leitura de eventos limitada a uma quantidade fixa por verificação.

---

## Testes necessários

### Frontend

- Cartão "Recebimento de mensagens": carregando, erro, linhas certo/corrigir/não conferido.
- Cartão do START: salva ligado sem ID do Flow; ID inválido continua bloqueado.

### Backend

- Cadeia completa (Postgres, novo): "oi" assinado por HTTP na rota real → worker → Triagem → central do gestor → resposta da equipe com a Meta simulada → recibo de entrega pelo webhook → mensagem entregue.
- Recebimento: sem eventos; evento não ligado por número diferente; número em dois municípios; evento com erro tentando; assinatura recusada contada.
- Número duplicado recusado ao salvar; o mesmo número no mesmo município aceito.
- START sem Flow (Postgres): menu sai; "Solicitar procedimentos" manda o link do portal sem criar sessão do Flow; com Flow publicado segue o formulário.

### Conferência manual (tela)

- Depois do deploy: aba WhatsApp de Içara → "Verificar recebimento" → ler as linhas.
- Ligar o START sem ID do Flow, mandar "oi" do celular → menu com o nome do município; "Falar com atendente" → confirmação e atendimento na Triagem; "Solicitar procedimentos" → link do portal.
- Responder pela central e ver chegar no celular.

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

## Roteiro na Meta (do usuário)

1. Gerenciador do WhatsApp → Números de telefone → trocar o nome de exibição ("Aether Software Engineering") para algo como "Proteção Animal de Içara" (a Meta revisa).
2. Bloqueio de integridade do Flow: Meta Business Suite → Configurações da empresa → Central de segurança (verificação da empresa, autenticação de dois fatores); Gerenciador do WhatsApp → qualidade da conta; se tudo estiver certo, chamado no suporte citando 139000 / 4233020.
3. Quando a Meta liberar: publicar o Flow (pela API, como já tentado), informar o ID no cartão do START, "Verificar Flow".

---

## Riscos e pontos de atenção

- Se a Meta não entrega ao servidor, o código não resolve: o cartão novo mostra, e a correção é na Meta.
- A causa real pode pedir uma mudança que não está listada aqui; ela entra no plano no passo 1, com o usuário sabendo.
- O registro de assinaturas recusadas vive na memória do servidor: zera no reinício (o Render reinicia ao dormir).
- Produção: commit e push direto em `main`, só com autorização no `/finalizar`.

---

## Perguntas em aberto

1. **Diagnóstico:** A — consultas só de leitura no banco de produção (eventos do webhook, atendimentos, ID do número de Içara), com autorização explícita; B — o usuário manda as linhas "WhatsApp webhook" do log do Render no horário do "oi"; C — esperar o cartão novo em produção.
2. **"Nada ocorre":** não veio resposta no WhatsApp, ou não apareceu nada na central?

---

## Critérios de aceite

- A causa encontrada na produção está corrigida (ou, se for da Meta, aparece no cartão com o que fazer).
- O master vê, na aba WhatsApp, quando a Meta entregou a última mensagem, a última do município, mensagens não ligadas, erros e assinaturas recusadas.
- O mesmo número não fica em dois municípios.
- O START liga sem Flow; "Solicitar procedimentos" manda o link do portal até haver Flow publicado.
- O teste da cadeia completa passa, junto com typecheck, testes do front, do back e build.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Começar pelas perguntas em aberto; nunca consultar o banco de produção sem autorização explícita.
- Não executar migrations; não há SQL neste plano.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Nunca criar rota, tela ou caminho de teste no fluxo do cidadão; o teste da cadeia é só arquivo em `backend/test/`.
- Textos humanizados, em português, sem termos técnicos para o usuário final.

---

## Andamento (2026-11-30)

- Respostas no `/implementar`: diagnóstico "A", mas o "oi" **apareceu na central** (o usuário não tinha olhado; esperava o menu no WhatsApp). A cadeia de produção funciona; a causa era o START desligado (ele só ligava com o Flow publicado). O banco de produção não foi consultado.
- Escopo reduzido com o usuário: **o cartão "Recebimento de mensagens" saiu** (foi pensado para uma falha que não aconteceu).
- Implementado: START com o ID do Flow opcional (sem Flow, "Solicitar procedimentos" manda o link do portal; com Flow, segue o formulário e a exigência de publicado); número único por município ao salvar (409, sem dizer qual município); o aviso de Flow recusado só para envio com sessão do Flow; cartão do START com "ID do Flow (opcional)" e texto novo; `contrato_endpoint.md`.
- Testes: cadeia completa nova (`whatsapp-desk-chain-postgres.test.js`), START sem Flow, número duplicado, cartão do START; `config-security.test.js` deixou de usar o mesmo número em dois municípios.
- Validado: typecheck, testes do front (634), do back (692) e build; 20 testes no Postgres local.
- A recusa de número duplicado não usa trava entre municípios (salvamento só do master, raro); duplicata gravada ao mesmo tempo por dois masters não é impedida.
