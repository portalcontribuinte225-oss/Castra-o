# Plano de Implementação: envio de teste do WhatsApp com o template de teste da Meta

## Origem

- Arquivo de especificação: pedido no chat (sem `.md`), com o formato do template confirmado pelo usuário no print do catálogo.
- Data do planejamento: `29/11/2026`
- Classificação: `backend-only`, com uma constante nova em `shared/`. O frontend não muda: a tela de teste já mostra o `status` e o `reason` que a rota devolve.

---

## Resumo

O botão **Enviar teste** (Configurações › Integrações › WhatsApp) passa a enviar sempre o template de teste que a Meta cria aprovado em toda conta, `3p_direct_integration_test_template` (en_US). O texto dele é fixo, sem variáveis. O teste deixa de depender do template ativo do aviso "agendamento confirmado". O template de teste também não aparece na lista de templates e não pode ser vinculado a nenhum aviso.

---

## Escopo

### Dentro do escopo

- Constante do template de teste e o reconhecimento dele no contrato compartilhado.
- Rota `POST /api/whatsapp/test` enviando o template de teste, sem parâmetros.
- Catálogo descartando o template de teste (não aparece na lista, não pode ser vinculado).
- Atualização dos testes do envio de teste e do catálogo.

### Fora do escopo

- Mudanças na tela (textos, campos, botões).
- Teste de envio de SMS ou e-mail.
- Qualquer mudança no envio dos avisos (que continuam usando os templates vinculados).

---

## Leitura de contexto

- `/AGENT.md`
- `backend/src/routes/whatsapp.js` (rota do teste)
- `backend/src/services/whatsapp.js` (`sendWhatsappTemplateComponents`, `getRuntimeConfig`, `getMunicipalityWhatsappConfig`)
- `backend/src/services/whatsapp-credentials.js` (`isWhatsappReady`)
- `backend/src/services/whatsapp-template-sender.js`, `backend/src/services/whatsapp-active-templates.js`
- `backend/src/services/whatsapp-catalog.js` (`normalizeWhatsappCatalog`)
- `backend/src/services/notifications/whatsapp-template-parameters.js` (`previewRequest`)
- `shared/whatsapp-templates-contract.js`
- `backend/test/whatsapp-credentials.test.js`, `backend/test/config-security.test.js`, `backend/test/whatsapp-catalog.test.js`
- `src/features/whatsapp-integration/use-whatsapp-credentials.ts` (mostra "Não enviado: {reason}")

---

## Impacto por área

### Frontend

Sem impacto esperado. A tela continua chamando `api.sendWhatsappTest` e mostrando o `status` e o `reason` da resposta.

### Backend

1. **Contrato** (`shared/whatsapp-templates-contract.js`):
   - `WHATSAPP_TEST_TEMPLATE = Object.freeze({ name: "3p_direct_integration_test_template", language: "en_US" })`;
   - `isWhatsappTestTemplate(name)`.
2. **Rota `POST /api/whatsapp/test`:**
   - Mantém as validações atuais: `auth` + `requireMaster`, telefone válido, município identificado, token e Phone Number ID configurados (senão `skipped` com a mensagem atual).
   - Envia o template de teste por `sendWhatsappTemplateComponents({ ...runtime, templateName, languageCode }, phone, [])`, sem parâmetros.
   - **Respostas:**
     - `sent` quando a Meta aceita;
     - template pausado, desativado ou inexistente na conta (`templateStatus` / `template_unavailable`): `failed` com "O template de teste da Meta não está disponível nesta conta.";
     - outra recusa: `failed` com "O provedor recusou o envio de teste.";
     - nunca expõe a resposta bruta do provedor.
   - Não marca status no catálogo, porque o template de teste não faz parte dele.
3. **Catálogo** (`backend/src/services/whatsapp-catalog.js`): `normalizeWhatsappCatalog` descarta as entradas do template de teste. É um ponto só para a sincronização, a lista da tela, o vínculo a um aviso (que já recusa template fora do catálogo) e o catálogo já guardado no banco (toda leitura passa por essa normalização).
4. **Parâmetros de exemplo** (`whatsapp-template-parameters.js`): `previewRequest` deixa de ser exportado, porque só a pré-visualização interna do próprio arquivo o usa.

### Banco de dados

Sem impacto esperado. Nenhuma migration.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

Sem impacto esperado. Nenhuma variável nova.

---

## Arquivos provavelmente afetados

- `shared/whatsapp-templates-contract.js`
- `backend/src/routes/whatsapp.js`
- `backend/src/services/whatsapp-catalog.js`
- `backend/src/services/notifications/whatsapp-template-parameters.js`
- `backend/test/whatsapp-credentials.test.js`
- `backend/test/config-security.test.js`
- `backend/test/whatsapp-catalog.test.js`

---

## O que será removido

- Em `backend/src/routes/whatsapp.js`:
  - a busca do template ativo do agendamento confirmado (`resolveActiveTemplate(mId, NotificationEvent.SCHEDULE_CONFIRMED)`) e o bloco que trata `resolved.ok`;
  - as mensagens "Ative o template do aviso de agendamento confirmado na lista de templates antes de testar." e "O template ativo do aviso de agendamento confirmado não está aprovado ou mudou.";
  - a montagem dos parâmetros de exemplo (`buildBodyComponents(...)` com `previewRequest()` e `tutor_name: "Teste"`);
  - o uso de `sendResolvedTemplate`;
  - os imports que ficarem órfãos (`resolveActiveTemplate`, `sendResolvedTemplate`, `buildBodyComponents`, `previewRequest`, `NotificationEvent`, `DeliveryCode`, se deixarem de ser usados).
- Em `backend/src/services/notifications/whatsapp-template-parameters.js`: o `export` de `previewRequest`, se nenhum outro módulo o importar.
- Nos testes: as verificações do comportamento antigo do envio de teste (exigir template ativo, parâmetros de exemplo, status do catálogo marcado como pausado pelo teste).

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Acrescentar `WHATSAPP_TEST_TEMPLATE` e `isWhatsappTestTemplate` ao contrato compartilhado.
2. Reescrever o corpo da rota `POST /api/whatsapp/test` para enviar o template de teste, mantendo validações e formato da resposta (`status`, `reason`, `providerMessageId`).
3. Descartar o template de teste em `normalizeWhatsappCatalog`.
4. Remover o `export` de `previewRequest`, se ficar sem uso externo, e os imports órfãos da rota.
5. Atualizar os testes do envio de teste e acrescentar o teste do catálogo.
6. Rodar as validações do projeto.

---

## Regras de negócio identificadas

- O teste de envio usa sempre `3p_direct_integration_test_template` (en_US), de texto fixo e sem parâmetros.
- O teste não depende de nenhum template ativo nem de vínculo com aviso.
- O template de teste não aparece na lista de templates e não pode ser vinculado a nenhum aviso do sistema.
- Só o master testa o envio, e só para um município com token e Phone Number ID configurados (como hoje).

---

## Regras multi-tenant e segurança

- O município vem de `pickMunicipalityId` com o master autenticado, como hoje. O envio usa só a configuração de WhatsApp desse município.
- O token continua lido só do servidor (`getRuntimeConfig`). A resposta nunca traz token nem dados do provedor.
- Sem impacto em relatórios ou PDFs.

---

## Validações necessárias

- Telefone válido com DDD (como hoje); 400 quando inválido.
- Município identificado; 400 quando ausente.
- Token e Phone Number ID configurados; senão `skipped` com a mensagem atual.

---

## Testes necessários

### Frontend

- Sem testes novos (a tela não muda).

### Backend

- Envio de teste com token e Phone Number ID:
  - manda `3p_direct_integration_test_template` / `en_US` sem `components` de parâmetros;
  - responde `sent`;
  - não precisa de template ativo nem de catálogo.
- Sem token ou sem Phone Number ID: `skipped` com a mensagem atual e nada enviado.
- Template de teste pausado ou inexistente na Meta: `failed` com "O template de teste da Meta não está disponível nesta conta.", sem dados do provedor.
- Outra recusa da Meta: `failed` com "O provedor recusou o envio de teste.", sem dados do provedor.
- Permissões: só o master (testes atuais mantidos).
- Catálogo: `normalizeWhatsappCatalog` descarta o template de teste e mantém os demais.

### Conferência manual (tela)

- Em Configurações › Integrações › WhatsApp de Içara (token e IDs salvos), informar o próprio número em "Teste de envio" e tocar em "Enviar teste". A mensagem "Welcome! This is a test message from the WhatsApp Business Platform…" deve chegar no celular.
- Depois de sincronizar os templates, `3p_direct_integration_test_template` não deve aparecer na lista.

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

- Uma conta da Meta sem o template de teste faz o envio falhar com a mensagem de "não disponível". Isso fica claro na tela.
- Cada teste é um template de utilidade, cobrado pela Meta como hoje.
- Um vínculo antigo que use o template de teste deixa de valer, e o aviso fica sem template, como acontece com qualquer template que some do catálogo. Na base local isso não ocorre.
- Produção: commit e push direto em `main`, sem `staging`.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada. O formato do template (texto fixo, en_US) foi confirmado pelo usuário.

---

## Critérios de aceite

- "Enviar teste" envia `3p_direct_integration_test_template` (en_US) sem parâmetros e sem exigir template ativo.
- As mensagens de recusa são claras e sem dados do provedor.
- O template de teste não aparece na lista de templates nem pode ser vinculado a um aviso.
- O envio dos avisos continua igual.
- Typecheck, testes do frontend, testes do backend e build passam.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Atualizar testes conforme descrito, só com valores falsos (nenhum telefone ou ID real).
