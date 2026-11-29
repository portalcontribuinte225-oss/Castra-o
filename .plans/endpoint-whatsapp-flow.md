# Plano de Implementação: endpoint de dados do WhatsApp Flow de solicitação de procedimento

## Origem

- Arquivos de especificação: `flow/contrato_endpoint.md` (contrato do endpoint) e `flow/flow_final.json` (Flow JSON 7.3, data_api_version 3.0, rascunho salvo na Meta, SHA-256 `f57553e4…a945`). Contexto da conta em `flow/relatorio_flow_protecao_animal.md`.
- Data do planejamento: `29/11/2026`
- Classificação: `frontend + backend + database`. O núcleo é backend (endpoint, criptografia, sessões, telas, envio). O banco ganha uma tabela de sessões. O frontend só recebe a origem nova no painel e passa a importar de `shared/` regras que o backend também usa.

---

## Resumo

Implementar o endpoint de dados do WhatsApp Flow exatamente como descrito em `flow/contrato_endpoint.md`, atendendo as 13 telas do `flow/flow_final.json`: `ping`, notificação de erro, INIT com retomada, todas as ações por tela e o envio final. O pedido é registrado pelo mesmo caminho do `POST /api/requests`, com a origem nova `WHATSAPP`, e entra na grade de Solicitações seguindo o fluxo interno igual ao do site. Uma rota de teste, só para o master, cria a sessão (`flow_token`) e opcionalmente envia o Flow em rascunho para um celular. O objetivo desta etapa é testar o Flow na tela usando a base local.

---

## Escopo

### Dentro do escopo

- Rota `POST /api/whatsapp/flow` (endpoint de dados do Flow), com assinatura, criptografia e respostas do contrato.
- Sessões do Flow (`flow_token`) com progresso, retomada, validade de 72 h e idempotência do envio.
- Todas as ações das telas INICIO, TUTOR, AVISOS, ANIMAL, AGENDA, FOTO, DOCUMENTO, DOC_REVISAO, DECLARACAO, DECLARACAO_TEXTO, REAGENDAR, com os terminais CONCLUIDO e INDISPONIVEL.
- Download e decifração da mídia do Flow, convertida para o formato de anexo do site.
- Extração do registro do pedido para um service compartilhado pelo site e pelo Flow.
- Origem `WHATSAPP`, com rótulo no histórico do pedido e no gráfico de origem do dashboard.
- Rota de teste para o master: criar sessão e, opcionalmente, enviar o Flow em modo `draft`.

### Fora do escopo

- Webhook de mensagens (inclusive o `nfm_reply` do "Concluir"): próximo plano.
- Etiqueta "WhatsApp" na grade de Solicitações e filtro por origem: plano separado de frontend.
- Central de atendimento, envio do Flow para cidadãos em uso real, publicação do Flow.
- Continuar a análise de IA em segundo plano.
- Latitude e longitude do pedido.
- Melhoria opcional de não chamar o endpoint a cada procedimento marcado (o JSON atual chama, e o endpoint atende).
- Túnel, geração das chaves e cadastro das variáveis (feitos à parte, com o usuário).

---

## Leitura de contexto

- `/AGENT.md`
- `flow/contrato_endpoint.md`, `flow/flow_final.json`, `flow/relatorio_flow_protecao_animal.md`
- `backend/src/server.js` (montagem das rotas e `express.json` global)
- `backend/src/routes/requests.js` (transação de criação do pedido), `backend/src/routes/ai.js` (análise por IA), `backend/src/routes/whatsapp.js`
- `backend/src/services/request-submission.js`, `request-procedures.js`, `request-neighborhoods.js`, `notify-request-registered.js`, `follow-up-phone.js`
- `backend/src/services/schedule/schedule-booking.js` (`getAvailability`, `reserveRequestSchedule`)
- `backend/src/services/documents/request-documents.js`, `document-policy.js`, `document-content.js`
- `backend/src/services/whatsapp.js`, `whatsapp-credentials.js`, `server-credentials.js`
- `backend/src/repositories/request-settings.js`, `config-values.js`
- `backend/src/db/migrations.js`, `backend/src/db/sql/`
- `shared/request-contract.js`, `request-types-contract.js`, `notification-contract.js`, `phone-contract.js`, `document-number-contract.js`, `schedule-contract.js`
- `src/features/procedure-request/*`, `request-procedures/*`, `breeds/breeds.ts`, `tutor-access/tutor-identity.ts`, `request-document/request-declaration.ts`, `dashboard/animal-metrics.ts`

---

## Impacto por área

### Frontend

- `shared/request-contract.js` ganha `RequestOrigin.WHATSAPP = "WHATSAPP"`. Em `src/features/dashboard/animal-metrics.ts`, o gráfico de origem passa a listar "WhatsApp" junto de "Formulário público" e "Cadastro interno".
- Passam a importar de `shared/` (a cópia local é apagada):
  - `validateTutorName` (hoje em `src/features/tutor-access/tutor-identity.ts`);
  - `getBreedOptions` e `findSpeciesIdByName` (hoje em `src/features/breeds/breeds.ts`);
  - `renderDeclaration`, `declarationIntro` e os títulos da declaração (hoje em `src/features/request-document/request-declaration.ts`). O PDF do requerimento e o diálogo continuam iguais.
- Nenhuma tela nova. Comportamento do site inalterado.

### Backend

1. **Registro do pedido** (`backend/src/services/request-creation.js`):
   - Extrair do `POST /api/requests` a transação inteira (trava da agenda, `prepareRegisteredRequest`, `prepareRequestSubmission`, vínculo do animal, `reserveRequestSchedule`, tutor, protocolo, INSERT, animais, documentos, notificação interna).
   - Recebe `client`, `body`, `user`, `municipalityId` e `origin`, e devolve a linha gravada.
   - A rota do site fica fina: abre a transação, chama o service, faz o commit, responde e dispara `notifyRequestRegistered` depois da resposta. Comportamento idêntico ao atual.
   - A origem gravada passa a vir do parâmetro: `INTERNAL` para a equipe, `PUBLIC` para o site, `WHATSAPP` para o Flow.
2. **Origem `WHATSAPP`:**
   - `services/request-history.js` mostra "WhatsApp" como fonte.
   - Nos demais pontos (`document-review-state.js`, `request-procedure-contract.js`, `request-update.js`) a comparação é com `INTERNAL`, então o WhatsApp já se comporta como pedido público: análise de documentos, declaração e agenda obrigatória.
3. **Análise por IA** (`backend/src/services/documents/ai-document-validation.js`):
   - Extrair de `routes/ai.js` a resolução da configuração do município (chave própria, nunca compartilhada) e a chamada ao provedor, com um `AbortSignal` de prazo.
   - A rota `/api/ai/validate` continua igual, chamando o service.
   - No Flow, o prazo é ~5 s. Passou ou falhou: o documento segue "para conferência da equipe" (`attached`), como o site já faz quando a IA falha.
4. **CEP no servidor** (`backend/src/services/cep-lookup.js`): adapter ViaCEP com prazo de ~3 s, devolvendo rua, bairro, cidade e UF. O bairro é casado com a lista do município (`normalizeNeighborhoodName`).
5. **Endpoint** (`backend/src/routes/whatsapp-flow.js`, montado em `/api/whatsapp/flow` **antes** do `express.json` global, com `express.raw`):
   - valida `X-Hub-Signature-256` (HMAC-SHA256 do corpo bruto com `WHATSAPP_APP_SECRET`, comparação em tempo constante). Inválida → 432;
   - decifra a chave AES com a privada RSA (OAEP, SHA-256) e o payload com AES-GCM. Falha → 421;
   - token inválido, vencido ou desconhecido → 427;
   - cifra a resposta com a mesma chave e o IV invertido e responde texto Base64, HTTP 200;
   - `ping` → `{ data: { status: "active" } }`;
   - notificação de erro da Meta → `{ data: { acknowledged: true } }` + log sem dados pessoais.
6. **Serviços do Flow** (`backend/src/services/whatsapp-flow/`), um arquivo por responsabilidade:
   - `flow-crypto.js`: decifrar e cifrar.
   - `flow-session.js`: carregar, travar e salvar o progresso; validade; idempotência.
   - `flow-media.js`: baixar o `cdn_url` com prazo, conferir `encrypted_hash`, HMAC (10 bytes), AES-256-CBC e `plaintext_hash`, gerar o `dataUrl`. Tipo e tamanho são conferidos por `decodeDocumentContent` com a definição do documento. Na foto: png, jpeg, gif e webp até 5 MB (`PHOTO_DEFINITION`).
   - `flow-catalog.js`: procedimentos ativos sem denúncia, com "Gratuito" ou "Com taxa municipal" (até 20); espécies; portes com faixa de peso; raças via `getBreedOptions`; bairros (lista até 200, acima disso texto livre).
   - `flow-response.js`: o padrão "nunca travado" (campos `aviso`, `aviso_visivel` e `botao` em toda tela, `"-"` quando oculto, listas com pelo menos 1 item, `error-message` de campo com até 30 caracteres, "Tentar novamente").
   - Um arquivo por tela ou grupo: `screen-start.js` (INIT e INICIO), `screen-tutor.js`, `screen-notices.js`, `screen-animal.js`, `screen-schedule.js` (AGENDA e REAGENDAR), `screen-documents.js` (FOTO, DOCUMENTO e DOC_REVISAO), `screen-submit.js` (DECLARACAO, DECLARACAO_TEXTO e envio).
   - `flow-request-payload.js`: monta o body do pedido a partir do progresso, no mesmo formato do `buildProcedureRequestPayload` do site.
   - `flow-test-send.js`: envia a mensagem interativa do Flow em modo `draft` pela configuração de WhatsApp do município.
7. **Rota de teste** `POST /api/whatsapp/flow/test-sessions` (`auth` + `requireMaster`):
   - recebe `municipalityId`, `phone`, `flowId` e `send`;
   - cria a sessão (município ativo, celular normalizado) e devolve o token;
   - com `send = true`, envia o Flow em `draft` para o celular. O token vem só na resposta da rota, nunca em log.

### Banco de dados

- Nova tabela `whatsapp_flow_sessions`:
  - `token_hash TEXT PRIMARY KEY`: SHA-256 do token; o token em si não é guardado;
  - `municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE`;
  - `phone TEXT NOT NULL`: 11 dígitos, sem o 55;
  - `progress JSONB NOT NULL DEFAULT '{}'`;
  - `screen TEXT`;
  - `request_id UUID REFERENCES requests(id) ON DELETE SET NULL`;
  - `protocol TEXT`;
  - `expires_at TIMESTAMPTZ NOT NULL`;
  - `created_by UUID`;
  - `created_at`, `updated_at`.
  - Índice em `expires_at`.
- SQL incremental em `backend/src/db/sql/2026-11-29-whatsapp-flow-sessions.sql` e schema final em `backend/src/db/migrations.js`.
- `requests.origin` já é `TEXT` sem restrição: `WHATSAPP` não exige migração.
- Sessões vencidas são apagadas ao criar uma nova. Depois do envio, os documentos do progresso são limpos.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. O teste desta etapa é na base local.

### Infra/Deploy

- Variáveis novas, cadastradas pelo usuário. Ninguém altera o `.env` automaticamente.
  - `WHATSAPP_FLOW_PRIVATE_KEY`: PEM da chave privada RSA 2048; aceitar `\n` escapado.
  - `WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE`: opcional.
  - `WHATSAPP_APP_SECRET`: App Secret do app da Meta.
- Leitura pelo `readServerCredential` que já existe. Sem a chave ou o segredo, o endpoint responde erro sem expor detalhes.
- O endpoint precisa responder em até 10 s:
  - orçamento por chamada externa: IA ~5 s, CEP ~3 s, mídia ~3 s;
  - nenhum trabalho pesado além disso;
  - sem fila nova.
- Teste local: túnel HTTPS até a porta 3002 e URL no Flow Builder. A chave pública enviada à Meta vale por número e também afeta produção.
- Nenhuma mudança em build, Render, CI ou portas.

---

## Arquivos provavelmente afetados

- `backend/src/server.js`: montar `/api/whatsapp/flow` antes do `express.json`.
- `backend/src/routes/requests.js`: POST passa a usar o service.
- `backend/src/routes/ai.js`: passa a usar o service.
- `backend/src/routes/whatsapp-flow.js` (novo)
- `backend/src/services/request-creation.js` (novo)
- `backend/src/services/documents/ai-document-validation.js` (novo)
- `backend/src/services/cep-lookup.js` (novo)
- `backend/src/services/whatsapp-flow/*` (novos, listados acima)
- `backend/src/services/request-history.js`
- `backend/src/repositories/whatsapp-flow-sessions.js` (novo)
- `backend/src/db/migrations.js` e `backend/src/db/sql/2026-11-29-whatsapp-flow-sessions.sql` (novo)
- `shared/request-contract.js`
- `shared/tutor-identity-contract.js`, `shared/breed-options-contract.js`, `shared/request-declaration-contract.js` (novos; nomes finais conforme o padrão de `shared/`)
- `src/features/tutor-access/tutor-identity.ts`, `src/features/breeds/breeds.ts`, `src/features/request-document/request-declaration.ts` e quem importa deles
- `src/features/dashboard/animal-metrics.ts`
- `backend/test/*` (novos testes) e testes de frontend afetados pelos imports

---

## O que será removido

- `backend/src/routes/requests.js`: o bloco da transação de criação dentro do `router.post("/")`, movido para `services/request-creation.js`. A rota fica só com transação, commit, resposta e aviso. Imports que ficarem órfãos saem.
- `backend/src/routes/ai.js`: `resolveAiSettings`, a chamada ao provedor e as funções auxiliares movidas para `services/documents/ai-document-validation.js`. Imports órfãos saem.
- `src/features/tutor-access/tutor-identity.ts`: `validateTutorName`, movido para `shared/`. O arquivo é apagado se ficar vazio.
- `src/features/breeds/breeds.ts`: `getBreedOptions` e `findSpeciesIdByName`, movidos para `shared/`, e os tipos que só eles usavam.
- `src/features/request-document/request-declaration.ts`: os grupos, recomendações, títulos, `renderDeclaration` e `declarationIntro`, movidos para `shared/`. O arquivo é apagado se ficar vazio.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Rodar `node --test backend/test/*.test.js` e `npm test` antes de mexer, para ter a linha de base.
2. Extrair `request-creation.js` do `POST /api/requests`, com o parâmetro `origin`. Rodar os testes de pedidos e conferir que nada mudou.
3. Acrescentar `RequestOrigin.WHATSAPP`, o rótulo no histórico e o gráfico do dashboard.
4. Mover para `shared/` o nome do tutor, as opções de raça e a declaração. Atualizar os imports do frontend e apagar as cópias.
5. Extrair `ai-document-validation.js` com prazo. A rota `/api/ai/validate` usa o service.
6. Criar `cep-lookup.js`.
7. Criar a tabela de sessões (SQL incremental + `migrations.js`) e `repositories/whatsapp-flow-sessions.js`.
8. Criar `flow-crypto.js`, `flow-media.js` e a rota com assinatura, 421, 427, 432, `ping` e notificação de erro.
9. Criar `flow-response.js` e `flow-catalog.js`.
10. Implementar as telas na ordem do Flow: INIT e INICIO → TUTOR → AVISOS → ANIMAL → AGENDA e REAGENDAR → FOTO, DOCUMENTO e DOC_REVISAO → DECLARACAO, DECLARACAO_TEXTO e envio.
11. `flow-request-payload.js` e o envio pelo `request-creation.js`:
    - origem `WHATSAPP`;
    - idempotência pelo token;
    - vagas esgotadas → REAGENDAR;
    - outras pendências recarregam a tela de origem;
    - sucesso → CONCLUIDO;
    - `notifyRequestRegistered` depois do commit.
12. Rota de teste `POST /api/whatsapp/flow/test-sessions` e `flow-test-send.js`.
13. Testes e validações do projeto.

---

## Regras de negócio identificadas

Seguir integralmente `flow/contrato_endpoint.md`. Resumo das principais:

- **O Flow só coleta.** Toda regra é decidida no servidor, reaproveitando as funções do `POST /api/requests`. Nada de regra paralela.
- **Município** vem da sessão (definida na criação do token) e precisa estar ativo. Município inativo ou sem procedimentos → INDISPONIVEL com o contato do município. O município nunca vem do que o Flow envia.
- **Celular** da sessão, sem o 55, com 11 dígitos, DDD e o 9 (`isMobilePhone`).
- **Com tutor:** nome de 2 a 160, CPF válido, celular obrigatório, e-mail válido se informado, UF com 2 letras, bairro da lista quando o município tem bairros.
- **Sem tutor:** nome, CPF e endereço descartados. CPF informado é validado.
- **Trocar a resposta sobre o tutor** zera a resposta dos avisos.
- **Avisos:** "Não" não envia contatos. "Sim" exige ao menos um contato válido (`validateFollowUp`, `canReachByPhone`). Com tutor, usa os contatos da tela TUTOR.
- **Animal:**
  - de 1 a 10 procedimentos ativos do município, sem denúncia;
  - espécie, sexo, tipo de raça, porte e bairro obrigatórios;
  - raças ligadas aos procedimentos e filtradas pela espécie; sem ligação, vale o catálogo da espécie;
  - trocar a espécie limpa a raça; trocar procedimento limpa a raça que saiu da lista;
  - de 1 a 25 animais; repetir copia espécie, porte, raça, bairro e procedimentos; aplicar a todos copia os procedimentos do Animal 1.
- **Mudar os procedimentos** depois de documentos ou declaração descarta os anexos e o aceite, com aviso.
- **Agenda:**
  - mês escolhido + 2 meses, sem dias passados;
  - só datas com vagas para todos os animais;
  - horário = primeiro com vagas suficientes;
  - mutirões em texto;
  - local só quando a data tem mais de um.
- **Documentos:**
  - união dos documentos dos procedimentos; obrigatório se qualquer um exigir;
  - formatos e tamanho por documento (máx. 12 MB no servidor; PDF, JPEG e PNG por padrão);
  - foto opcional;
  - no máximo 20 anexos e 16 MB;
  - IA: confirmado, para conferência ou recusado. Recusado ou "Não parece ser este documento" pede troca. IA lenta → conferência.
- **Declaração** obrigatória. Enviar pela tela do texto conta como aceite.
- **Envio:**
  - pedido com origem `WHATSAPP`, situação NOVA e protocolo `000001/AAAA`;
  - idempotente pelo token;
  - vagas esgotadas ou ocorrência alterada → REAGENDAR;
  - outras pendências → recarrega a tela de origem (nunca uma anterior);
  - "Solicitação registrada" enviado depois do commit, se os avisos foram aceitos.
- **Mapeamento de valores:** `food` `sim`/`nao` → `Ração`/`Diversos`; vermífugo, vacinas e doenças `sim`/`nao`/vazio → `"Sim"`/`"Não"`/`""`; datas `YYYY-MM-DD`.
- **`flow_token`:** imprevisível, guardado só como hash, válido por 72 h. Depois disso, 427.

---

## Regras multi-tenant e segurança

- O tenant vem **só da sessão** criada pelo servidor. O Flow nunca informa município. Todas as consultas são parametrizadas e escopadas por `municipality_id`.
- A rota de teste exige `auth` + `requireMaster`. O município informado precisa estar ativo.
- Assinatura da Meta validada no corpo bruto, em tempo constante. Payload cifrado. Token guardado só como hash.
- Chave privada, App Secret e token do WhatsApp só no servidor, lidos de variáveis. Nunca vão para log, resposta ou banco.
- Logs sem CPF, telefone, e-mail ou conteúdo de documento. Erros inesperados respondem com mensagem genérica.
- A mídia da Meta não é confiável: o tipo real é conferido pelos primeiros bytes (regra que já existe) e o tamanho, limitado.
- A análise por IA usa só a chave do próprio município, como hoje.
- Nenhum impacto em relatórios ou PDFs além da origem "WhatsApp" no gráfico de origem.

---

## Validações necessárias

- **Requisição:** assinatura, formato do envelope cifrado, `action` e `screen` conhecidos, `acao` conhecida para a tela, token válido e dentro da validade.
- **Campos por tela, conforme o contrato:** tipos, tamanhos, CPF (dígitos verificadores), celular, e-mail, CEP com 8 dígitos, UF com 2 letras, ids pertencentes aos catálogos do município, datas válidas e dentro da janela, ocorrência da agenda existente.
- **Mídia:** hashes, HMAC, tipo real, tamanho por documento, total de 20 anexos e 16 MB.
- **Envio:** as mesmas validações do `POST /api/requests` (o service é o mesmo).
- **Rota de teste:** município ativo, celular com 11 dígitos, `flowId` só com dígitos.

---

## Testes necessários

### Frontend

- Gráfico de origem do dashboard com "WhatsApp".
- Testes existentes de nome do tutor, raças e declaração continuam passando com os imports de `shared/`.

### Backend

- `request-creation`: os testes atuais de criação de pedido continuam iguais. Novo: origem `WHATSAPP` gravada.
- `flow-crypto`: ida e volta com chave RSA gerada no teste (decifrar requisição, cifrar resposta com IV invertido); 421 com chave errada.
- Assinatura: válida, inválida (432) e ausente.
- `flow-media`: decifrar arquivo cifrado no teste; recusar hash, HMAC ou tipo inválidos.
- Sessão: 427 para token desconhecido ou vencido; retomada; idempotência do envio (mesmo protocolo).
- Telas, com banco falso no padrão dos testes atuais:
  - INICIO com e sem tutor; município inativo → INDISPONIVEL;
  - TUTOR: pendências, CEP encontrado e não encontrado;
  - AVISOS sem tutor + Sim sem contato;
  - ANIMAL: salvar com pendência, adicionar, repetir, aplicar a todos, editar, remover, limite de 25, troca de procedimento descartando documentos, troca de espécie;
  - AGENDA: sem vagas, data com mais de um local, data sem vagas suficientes;
  - DOCUMENTO: obrigatório, pular opcional, recusado, IA lenta → conferência;
  - envio: sucesso → CONCLUIDO, vagas esgotadas → REAGENDAR, pendência pela DECLARACAO_TEXTO recarrega a própria tela.
- Isolamento: sessão do município A não lê catálogos nem grava no município B.
- Rota de teste: só o master; envio em `draft` com a configuração do município.

### Conferência manual (tela)

Com o túnel, as chaves e a URL no Flow Builder, na base local e num município de teste:

1. *Health check* do Flow Builder verde.
2. Prévia interativa: percorrer com tutor, sem tutor + avisos Sim e Não, 2 animais (repetir, aplicar a todos, remover), data com mais de um local, documento obrigatório, documento recusado, sem vagas, "Tentar novamente" e município indisponível.
3. No celular: abrir o Flow enviado pela rota de teste e concluir.
4. Conferir que o pedido aparece na grade de Solicitações, com protocolo, animais, agenda, documentos e declaração, e que segue o fluxo interno como um pedido do site. O histórico deve mostrar a origem "WhatsApp".

Pontos que só o teste real confirma:
- retomar no INIT;
- o seletor de documento e o formulário do animal limpando ao recarregar;
- "Pular" com o seletor obrigatório vazio;
- rádio de avisos vazio.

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

- **Refatoração do `POST /api/requests`**, o caminho crítico do site. Extrair sem mudar a lógica e rodar os testes antes e depois.
- **Criptografia:** um detalhe errado gera erro genérico na Meta. Cobrir com testes de ida e volta e com o *health check*.
- **Limite de 10 s:** orçamento por chamada externa. Nada pesado no caminho síncrono.
- **Sessões com documentos em JSONB** (até 16 MB). Limpar depois do envio e apagar as vencidas.
- **Comportamentos da Meta não confirmados** (listados em "Conferência manual"). Se algum falhar, a alternativa já está no contrato e no relatório.
- **A chave pública na Meta vale por número**, inclusive em produção.
- **CPF no WhatsApp:** risco de política da Meta aceito pelo usuário.
- **Produção:** commit e push direto em `main`. O endpoint só é usado quando a URL estiver no Flow Builder. Em produção, as variáveis novas precisam estar cadastradas antes de apontar a URL. A tabela nova precisa do SQL aplicado com confirmação.

---

## Perguntas em aberto

Decisões tomadas na aprovação, com as recomendações do planejamento:

1. Etiqueta "WhatsApp" na grade e filtro por origem: **plano separado**. Aqui só entram o histórico e o dashboard.
2. `flowId` da rota de teste: **informado no pedido pelo master**, sem guardar em configuração.
3. IA lenta: documento **para conferência da equipe, sem continuar a análise depois**.
4. Pedido do WhatsApp **sem latitude e longitude**.

A confirmar durante o teste: como a Prévia interativa do Flow Builder entrega o `flow_token`. Se ela não permitir usar o token criado pela rota de teste, ajustar a rota para aceitar o token que a Prévia envia, só para o município de teste.

---

## Critérios de aceite

- O *health check* do Flow Builder fica verde apontando para o endpoint local.
- Todas as ações do `flow/contrato_endpoint.md` respondem no formato e com as transições do contrato, sem `invalid-screen-transition`.
- O cidadão nunca fica travado: toda pendência e falha recuperável voltam para a tela com aviso, dados mantidos e "Tentar novamente".
- O envio grava o pedido pelo mesmo service do site, com origem `WHATSAPP`, protocolo, animais, agenda reservada, documentos e aceite. O pedido aparece na grade e segue o fluxo interno igual ao do site.
- O envio repetido do mesmo token devolve o mesmo protocolo, sem criar outro pedido.
- O `POST /api/requests` do site e a `/api/ai/validate` continuam com o mesmo comportamento (testes atuais passando).
- Typecheck, testes do frontend, testes do backend e build passam.

---

## Observações para a skill `implementar`

- Usar este plano e `flow/contrato_endpoint.md` como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`: arquivos pequenos, uma responsabilidade por arquivo, código novo em inglês, sem código morto.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito.
- Não alterar `.env`. As variáveis novas são cadastradas pelo usuário.
- A pasta `flow/` tem IDs reais e o telefone: não usar esses valores em testes, que só usam valores falsos.
