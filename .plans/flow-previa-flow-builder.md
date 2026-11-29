# Plano de Implementação: Prévia do Flow Builder no endpoint do WhatsApp Flow

## Origem

- Arquivo de especificação: pedido colado no chat ("Ajuste no endpoint do Flow: aceitar o token da Prévia do Flow Builder"), com os ajustes alinhados antes do planejamento.
- Data do planejamento: `29/11/2026`
- Classificação: `backend-only`. Sem tela, sem migração: a tabela `whatsapp_flow_sessions` já existe e não ganha coluna.

---

## Resumo

Na Prévia interativa do Flow Builder, a Meta envia `flow_token` no formato `flows-builder-<caracteres>`. Esse token não existe no banco e hoje recebe 427. Com uma variável ligada, o endpoint passa a aceitar esse token:

- cria uma sessão de teste no município de demonstração, com um celular fictício;
- o envio final roda o mesmo registro do site e o desfaz no fim. Todas as validações reais rodam e nada é gravado: nem pedido, nem número de protocolo, nem aviso ao cidadão ou à equipe;
- a tela final mostra `TESTE-` + o número que seria gerado.

Com a variável desligada, o comportamento atual continua: 427 para token desconhecido.

---

## Escopo

### Dentro do escopo

- Leitura da configuração da Prévia (ligar/desligar e município de demonstração).
- Criação da sessão de teste para token da Prévia desconhecido, com a Prévia ligada.
- INIT da Prévia começando sempre do zero.
- Envio final da Prévia desfeito (savepoint), com protocolo `TESTE-…` e sem avisos.
- Log de cada uso de token da Prévia, sem dados pessoais.
- Testes do modo Prévia.

### Fora do escopo

- Mudanças no contrato do Flow, no JSON do Flow ou nas telas.
- Coluna ou tabela nova (o modo Prévia é reconhecido pelo próprio token).
- Mudanças no envio real (tokens criados pelo sistema).
- Configuração das variáveis no `.env` ou no Render (feita pelo usuário).

---

## Leitura de contexto

- `/AGENT.md`
- Pedido colado no chat e ajustes alinhados (município por UUID, mesmo caminho de registro desfeito, sem coluna nova, Prévia sempre do zero).
- `backend/src/services/whatsapp-flow/flow-session.js` (`runInFlowSession`, `createFlowSession`, `flowSessionPhone`)
- `backend/src/services/whatsapp-flow/flow-handler.js` (`handleFlowPayload`, INIT)
- `backend/src/services/whatsapp-flow/screen-submit.js` (`submitRequest`, savepoint `flow_request`)
- `backend/src/services/whatsapp-flow/flow-endpoint.js` (`defaultFlowDependencies`)
- `backend/src/repositories/whatsapp-flow-sessions.js`, `backend/src/repositories/municipality-identity.js` (`assertActiveMunicipality`)
- `backend/test/fixtures/whatsapp-flow.js`, `backend/test/whatsapp-flow-journey.test.js`, `backend/test/whatsapp-flow-transport.test.js`

---

## Impacto por área

### Frontend

Sem impacto esperado.

### Backend

1. **Configuração da Prévia** (novo `backend/src/services/whatsapp-flow/flow-builder-preview.js`):
   - `WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN`: liga com `true`; qualquer outro valor ou ausência deixa desligada.
   - `WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID`: UUID do município de demonstração.
   - Ligada sem um UUID válido, a Prévia fica desligada, com um aviso no log (uma vez por processo, sem valores).
   - `isBuilderToken(token)`: `flows-builder-` seguido de letras e números (comprimento limitado).
   - Celular fictício fixo `48900000000` (11 dígitos, DDD e o 9, sem o 55).
2. **Sessão** (`flow-session.js`):
   - Em `runInFlowSession`, quando o token não existe e é um token da Prévia com a Prévia ligada, cria a sessão na mesma transação e a trava:
     - município de demonstração, que precisa estar ativo (`assertActiveMunicipality`);
     - celular fictício;
     - validade de 72 h;
     - `created_by` nulo;
     - só o hash do token é guardado, como nas demais.
   - O objeto da sessão ganha `preview: true` nesse caso. A marcação vem do token, que chega em toda requisição, sem coluna nova.
   - Token da Prévia com a Prévia desligada, ou fora do formato: 427, como hoje.
3. **INIT da Prévia** (`flow-handler.js`):
   - A cada INIT com token da Prévia, o progresso é zerado (`{}`) e a tela volta ao INICIO, porque a Prévia reabre com o mesmo token.
   - Uma sessão da Prévia concluída devolve o mesmo `TESTE-…` em toques repetidos, até o próximo INIT.
4. **Envio final da Prévia** (`screen-submit.js`):
   - Mesmo caminho do envio real: mesmas pendências, mesma checagem de agenda e o mesmo `deps.createRequest` dentro do savepoint `flow_request`.
   - Na Prévia, depois do registro, executa `ROLLBACK TO SAVEPOINT flow_request` em vez de `RELEASE`. Pedido, número de protocolo, animais, anexos e notificação da equipe voltam junto.
   - Não grava `request_id` na sessão, porque a referência ao pedido desfeito violaria a chave estrangeira.
   - Guarda no progresso `{ completed: true, previewProtocol: "TESTE-<número>" }` e responde CONCLUIDO com esse protocolo.
   - Não chama `notifyRegistered`.
   - Erros do registro seguem o tratamento atual (409 vai para REAGENDAR; 4xx recarrega a tela de origem; outros, "Tentar novamente").
5. **Log**: cada requisição com token da Prévia registra `[whatsapp-flow] Prévia do Flow Builder` com a ação e a tela. Sem token completo, sem dados pessoais.
6. **Dependências** (`flow-endpoint.js`): `defaultFlowDependencies` passa a incluir a configuração da Prévia lida do ambiente, para os testes poderem trocá-la.

### Banco de dados

Sem impacto esperado. Sem migração. As sessões da Prévia usam a tabela `whatsapp_flow_sessions` existente; o envio de teste é desfeito antes do commit.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

- Duas variáveis novas, opcionais, cadastradas pelo usuário só no ambiente de demonstração ou local:
  - `WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN=true`;
  - `WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID=<uuid>`.
- Desligada por padrão. Sem mudança em build, Render, CI ou portas.

---

## Arquivos provavelmente afetados

- `backend/src/services/whatsapp-flow/flow-builder-preview.js` (novo)
- `backend/src/services/whatsapp-flow/flow-session.js`
- `backend/src/services/whatsapp-flow/flow-handler.js`
- `backend/src/services/whatsapp-flow/screen-submit.js`
- `backend/src/services/whatsapp-flow/flow-endpoint.js`
- `backend/test/fixtures/whatsapp-flow.js`
- `backend/test/whatsapp-flow-builder-preview.test.js` (novo) ou ampliação de `backend/test/whatsapp-flow-journey.test.js`

---

## O que será removido

Nenhuma remoção prevista nesta implementação.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Criar `flow-builder-preview.js` com a leitura das variáveis, `isBuilderToken` e o celular fictício.
2. Em `runInFlowSession`, criar e travar a sessão da Prévia quando aplicável, e marcar `session.preview`.
3. Em `handleFlowPayload`, zerar o progresso no INIT da Prévia e devolver o `TESTE-…` de uma Prévia concluída. Registrar o uso no log.
4. Em `submitRequest`, desfazer o savepoint na Prévia, guardar o protocolo de teste e não notificar.
5. Incluir a configuração da Prévia em `defaultFlowDependencies`.
6. Ajustar o fixture do banco falso (criação de sessão e consulta do município ativo) e escrever os testes.
7. Rodar as validações.

---

## Regras de negócio identificadas

- O modo Prévia só existe com `WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN=true` e um `WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID` válido, de um município ativo.
- Só tokens `flows-builder-<letras e números>` entram no modo Prévia.
- A sessão da Prévia usa o celular fictício `48900000000` e vale 72 h.
- A Prévia começa do zero a cada INIT.
- O envio da Prévia valida tudo como um envio real, mas não grava nada nem dispara aviso. O protocolo mostrado é `TESTE-<número que seria gerado>`.
- Com a Prévia desligada, token desconhecido continua 427.

---

## Regras multi-tenant e segurança

- O município da Prévia vem só da variável do servidor, nunca da requisição.
- As requisições da Prévia continuam exigindo a assinatura da Meta (App Secret) e a criptografia com a chave privada. Só a Meta consegue enviá-las.
- O token completo não vai para o log; só a ação e a tela.
- Não ligar em produção com cidadãos reais: a Prévia usaria o município de demonstração da produção. Nada é gravado além da sessão de teste.

---

## Validações necessárias

- Variável de ligar: só `true` liga.
- Município da Prévia: UUID válido e município ativo; senão a Prévia fica desligada (variável inválida) ou responde INDISPONIVEL (município inativo).
- Token da Prévia: prefixo `flows-builder-` + `[A-Za-z0-9]` com comprimento limitado.

---

## Testes necessários

### Frontend

- Sem testes novos.

### Backend

- Prévia desligada: token `flows-builder-…` desconhecido → 427.
- Prévia ligada:
  - INIT com token novo cria a sessão no município de demonstração, com o celular fictício, e responde INICIO;
  - percurso completo até o envio → CONCLUIDO com `TESTE-<número>`;
  - `createRequest` chamado dentro do savepoint e desfeito (`ROLLBACK TO SAVEPOINT`);
  - nenhum aviso disparado e sessão sem `request_id`.
- Toque repetido no envio da Prévia devolve o mesmo `TESTE-…`, sem novo registro.
- Novo INIT da Prévia zera o progresso.
- Município de demonstração inativo → INDISPONIVEL.
- Token fora do formato (ex.: `flows-builder-` com caracteres inválidos) → 427 mesmo com a Prévia ligada.
- Configuração inválida (Prévia ligada sem UUID válido) → Prévia desligada.
- Tokens criados pelo sistema continuam com o comportamento atual (testes existentes).

### Conferência manual (tela)

Com as duas variáveis no `.env` local, o túnel e a URL do endpoint no Flow Builder:

1. Abrir a Prévia interativa. O INICIO deve aparecer com o nome do município de demonstração.
2. Percorrer até o envio. O CONCLUIDO deve mostrar `TESTE-…`.
3. Conferir que nenhuma solicitação nova apareceu na grade e que nenhum aviso foi enviado.
4. Reabrir a Prévia. Ela deve começar do zero.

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

- **Ligada em produção:** qualquer Prévia do app usaria o município de demonstração da produção. Manter desligada fora do ambiente de demonstração ou local.
- **IA de documentos:** se estiver ligada no município de demonstração, a análise durante a Prévia conta uso da IA, porque ela roda fora da transação.
- **Desfazer o registro:** depende de o registro inteiro acontecer dentro da transação da sessão, o que já é o caso (`createRequest` usa o mesmo `client`).
- **Produção:** commit e push direto em `main`, sem `staging`.

---

## Perguntas em aberto

Decisões tomadas na aprovação:

1. Município de demonstração definido por UUID numa variável (`WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID`), não pelo Phone Number ID fixo no código.
2. A Prévia sempre começa do zero no INIT. A retomada fica para o teste no celular.

---

## Critérios de aceite

- Com a Prévia ligada, a Prévia interativa do Flow Builder percorre o Flow inteiro no município de demonstração.
- O envio da Prévia mostra `TESTE-…` e não deixa pedido, número de protocolo, vaga, anexo, aviso nem notificação da equipe.
- Com a Prévia desligada, nada muda (token desconhecido → 427).
- Tokens reais continuam com o comportamento atual.
- Typecheck, testes do frontend, testes do backend e build passam.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito, só com valores falsos (nenhum ID, UUID ou telefone real).
- Não alterar `.env`; as variáveis são cadastradas pelo usuário.
