# Plano de Implementação: Revisão do fluxo do START e do Flow do WhatsApp

## Origem

- Arquivo de especificação: pedido do usuário em 2026-11-30 ("analise o start também, vamos rever todo o fluxo"), depois de não conseguir publicar o primeiro Flow na Meta ("fizemos um emaranhado, foi o primeiro que fiz").
- Planos relacionados: `.plans/start-atendimento-whatsapp.md`, `.plans/start-flow-producao.md`, `.plans/revisao-publicacao-whatsapp.md`, `.plans/central-atendimento-whatsapp.md`.
- Data do planejamento: `2026-11-30`
- Classificação: `backend + database + documentação`. O START muda no servidor; um SQL novo amplia os tipos de resposta do START (o SQL do START já está em produção e não pode ser editado); o `flow_final.json` e o roteiro da Meta são revistos. Sem mudança de tela.

---

## Resumo

Rever o fluxo inteiro do WhatsApp, do "oi" ao protocolo, e criar um Flow novo e coerente na Meta.

- O **formulário (Flow) está coerente com o código**: as 15 telas e as 22 ações do JSON batem uma a uma com o servidor, e os testes já conferem, a cada passo, os campos de cada tela e as rotas do JSON. O emaranhado está na configuração do Flow antigo na Meta. O Flow novo usa o mesmo conteúdo, com os dados de exemplo neutros.
- O **START tem quatro furos**, corrigidos aqui: texto com o menu em aberto ficava sem resposta; "Falar com atendente" não confirmava nada; município inativo abria atendimento que ninguém vê; o menu não cumprimentava nem dizia o município.

---

## Decisões do usuário (2026-11-30)

1. **Texto com o menu em aberto:** o menu chega de novo, e só o mais novo vale.
2. **"Falar com atendente":** sai a confirmação "Pronto! Encaminhamos sua conversa para a nossa equipe, que vai responder por aqui.", gravada no atendimento como mensagem do sistema.
3. **Município inativo (cadastro desativado):** a pessoa recebe "No momento este serviço de WhatsApp está indisponível. Procure a prefeitura pelos canais oficiais." no máximo uma vez a cada 24 horas por contato; não abre atendimento nem menu. (Sem contrato de mensagens, a cota, o fluxo segue normal: respostas dentro da janela não gastam cota.)
4. **Cumprimento do menu:** "Olá! Aqui é a Proteção Animal de Içara. Como podemos ajudar? Escolha uma opção em Ver serviços.", com o nome do município do número.
5. **Conteúdo do formulário:** continua o mesmo (telas, perguntas e ordem), só organizado.
6. **Flow antigo na Meta:** pode ser apagado depois que o novo estiver publicado.
7. **START fora do Flow:** o menu continua uma mensagem de lista do WhatsApp; o Flow só abre em "Solicitar procedimentos". Nada do START precisa ser criado na Meta.

---

## Fluxo revisado

```
Cidadão escreve para o número do município
  ├─ município inativo ──► aviso de indisponível (1x a cada 24 h), sem atendimento
  ├─ atendimento aberto ──► a mensagem entra no atendimento (central)
  ├─ START desligado ─────► atendimento na Triagem
  └─ START ligado ────────► MENU "Olá! Aqui é a Proteção Animal de <município>. Como podemos ajudar?..."
        │  escreveu em vez de tocar numa opção ──► o menu chega de novo (só o mais novo vale)
        ├─ Solicitar procedimentos ──► mensagem com o botão "Iniciar solicitação" ──► formulário ──► protocolo
        │     ├─ escreve de novo sem concluir ──► menu de novo (pedir outra vez substitui o formulário antigo)
        │     └─ a Meta recusa o formulário ──► aviso + Triagem
        ├─ Acompanhar solicitação / Consultar microchip / Animais para adoção ──► link do portal
        └─ Falar com atendente ──► Triagem + confirmação "Pronto! Encaminhamos sua conversa..."
```

---

## Escopo

### Dentro do escopo

- Os quatro ajustes do START (decisões 1 a 4).
- SQL novo e idempotente ampliando os tipos de resposta do START.
- `flow/flow_final.json` com exemplos neutros (conteúdo igual) e `flow/contrato_endpoint.md` atualizado.
- Testes do START, do webhook e do formulário.
- Roteiro para criar o Flow novo na Meta, publicar, trocar o ID e apagar o antigo.

### Fora do escopo

- Mudanças nas telas, perguntas ou ordem do formulário.
- Pôr o menu dentro do Flow.
- Mensagens automáticas além da confirmação do atendente e do aviso de indisponível (encerrar atendimento continua sem mensagem).
- Telas do sistema.
- Ações na Meta (são do usuário, pelo roteiro).

---

## Leitura de contexto

- `/AGENT.md`
- `flow/flow_final.json`, `flow/contrato_endpoint.md`
- `backend/src/services/whatsapp-flow/flow-contract.js` (telas e ações), `backend/test/fixtures/whatsapp-flow.js` e `backend/test/whatsapp-flow-journey.test.js` (validação das respostas contra o JSON e as rotas)
- `backend/src/services/whatsapp-start/start-inbound.js`, `start-dispatch.js`, `start-message.js`, `start-settings.js`
- `backend/src/repositories/whatsapp-start-replies.js`, `whatsapp-events.js` (`findWhatsappMunicipality` devolve `active`)
- `backend/src/db/sql/2026-11-30-whatsapp-start.sql` (já aplicado em produção no deploy `67b3067`)
- `backend/src/services/auth/auth-session.js` (equipe de município inativo não entra)
- `shared/whatsapp-start-contract.js`

---

## Impacto por área

### Frontend

Sem impacto esperado.

### Backend

- `shared/whatsapp-start-contract.js`: dois tipos novos de resposta do START, por exemplo `ATTENDANT_CONFIRMATION` ("atendente encaminhado") e `SERVICE_UNAVAILABLE` ("serviço indisponível"), ao lado de `START_MENU_REPLY` e das opções do menu.
- `start-message.js`: textos novos (confirmação do atendente, aviso de indisponível) e o menu com o nome do município; revisão dos textos do START para falar com o cidadão.
- `start-inbound.js`:
  - município inativo: grava a mensagem, não abre atendimento nem menu; enfileira o aviso de indisponível se não houver aviso nas últimas 24 h para o contato;
  - texto com o menu em aberto: se o menu atual já foi enviado (ou está incerto), ele é consumido e outro entra na fila; se ainda está pendente ou saindo, nada muda;
  - "Falar com atendente": abre a Triagem e enfileira a confirmação.
- `start-dispatch.js`:
  - a confirmação do atendente é a única resposta enviada com atendimento aberto, e a mensagem fica ligada ao atendimento;
  - o aviso de indisponível é a única resposta enviada para município inativo (o remetente é lido mesmo com o município inativo só para esse tipo);
  - o menu usa o nome do município.
- `whatsapp-start-replies.js`: consultas para "aviso de indisponível nas últimas 24 h", leitura do remetente para município inativo e consumo do menu ao reenviar.
- `whatsapp-events.js`: sem mudança de regra (já devolve `active`); conferir o uso.

### Banco de dados

- SQL novo e idempotente (por exemplo `backend/src/db/sql/2026-11-30-whatsapp-start-replies-kinds.sql`), lido no boot depois do SQL do START: troca o `CHECK` de `whatsapp_start_replies.kind` para incluir os dois tipos novos, só quando a definição atual ainda não os tem (bloco `DO` conferindo a definição, para não travar a tabela a cada boot).
- `migrations.js`: lê o SQL novo.
- O `2026-11-30-whatsapp-start.sql` não é editado: já rodou em produção.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. Os testes no Postgres usam só o banco local, num esquema temporário apagado no fim, e só com autorização do usuário.

### Infra/Deploy

- Nenhuma variável nova. O deploy aplica o SQL novo no boot, com a confirmação do usuário no `/finalizar`.
- As respostas do START continuam dentro da janela de 24 horas: não gastam cota nem pedem modelo aprovado.

---

## Arquivos provavelmente afetados

- `shared/whatsapp-start-contract.js`
- `backend/src/services/whatsapp-start/start-inbound.js`, `start-dispatch.js`, `start-message.js`
- `backend/src/repositories/whatsapp-start-replies.js`
- `backend/src/db/sql/2026-11-30-whatsapp-start-replies-kinds.sql` _(novo)_
- `backend/src/db/migrations.js`
- `flow/flow_final.json`, `flow/contrato_endpoint.md`
- `backend/test/whatsapp-start-postgres.test.js`, `backend/test/whatsapp-webhook-postgres.test.js` e testes unitários do START (novos, se a regra puder ser testada sem banco)

---

## O que será removido

- A abertura de atendimento na Triagem para município inativo (ramo de `start-inbound.js`).
- O "não responde" quando a pessoa escreve com o menu em aberto (o `return null` quando há menu atual).
- Os dados de exemplo com cara de teste no `flow/flow_final.json` ("Cidade Exemplo", "Maria Exemplo", "texto fictício", e-mail de exemplo), trocados por exemplos neutros que não pareçam dados reais nem de teste.
- Fora do repositório, pelo usuário: o Flow antigo na Meta (depois do novo publicado) e a cópia local de `flow/relatorio_flow_protecao_animal.md`.

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Contrato: tipos novos de resposta do START em `shared/whatsapp-start-contract.js`.
2. SQL novo (tipos de resposta) e leitura no `migrations.js`.
3. Textos em `start-message.js`: menu com o nome do município, confirmação do atendente, aviso de indisponível; revisar os demais textos do START.
4. `start-inbound.js`: município inativo, menu de novo, confirmação do atendente.
5. `whatsapp-start-replies.js` e `start-dispatch.js`: envio das respostas novas com as exceções (atendimento aberto para a confirmação; município inativo para o aviso), menu com o nome do município.
6. `flow/flow_final.json`: exemplos neutros, conteúdo igual; conferir que os testes do formulário seguem passando (eles leem o JSON). `flow/contrato_endpoint.md` atualizado com o fluxo revisado.
7. Testes: START no Postgres (menu de novo, confirmação do atendente ligada ao atendimento, município inativo com aviso único em 24 h, menu com o nome do município); webhook; formulário.
8. Validação: typecheck, testes, testes do back, build e os testes no Postgres local (com autorização).
9. Roteiro da Meta registrado no plano (abaixo).

---

## Regras de negócio identificadas

- Toda mensagem recebida tem uma resposta ou um destino: atendimento, menu, formulário, link, confirmação ou aviso de indisponível.
- O menu é um por vez: um novo invalida o anterior; só a escolha do menu mais novo vale.
- A confirmação do atendente sai uma vez, quando a pessoa escolhe "Falar com atendente".
- Município inativo: aviso no máximo uma vez a cada 24 horas por contato; nada é aberto.
- As respostas do START só saem dentro da janela de 24 horas da última mensagem da pessoa.
- O formulário concluído gera protocolo oficial; uma nova mensagem depois volta ao menu.

---

## Regras multi-tenant e segurança

- O município continua vindo do `phone_number_id`; número compartilhado ou desconhecido não recebe nada.
- O remetente de município inativo só é lido para o aviso de indisponível, nunca para menu, formulário ou atendimento.
- Logs sem telefone, texto ou token, como hoje.

---

## Validações necessárias

- Tipos de resposta do START só os do contrato (`CHECK` no banco e enum compartilhado).
- Nome do município no menu vindo do cadastro, com limite de tamanho do corpo da lista da Meta.

---

## Testes necessários

### Frontend

Sem impacto esperado.

### Backend

- START (Postgres): texto com menu enviado gera menu novo e a escolha do antigo é ignorada; menu ainda saindo não duplica; "Falar com atendente" abre a Triagem e envia a confirmação ligada ao atendimento; município inativo recebe o aviso uma vez em 24 h, sem atendimento; menu com o nome do município.
- Webhook (Postgres): município inativo não abre atendimento.
- SQL novo aplicado duas vezes sem erro e aceitando os tipos novos.
- Formulário: os testes que comparam o servidor com o `flow_final.json` continuam passando com os exemplos novos.

### Conferência manual (tela)

- Pelo celular, depois do Flow novo publicado e do START ligado: "oi" → menu com o nome do município; escrever um texto com o menu aberto → menu de novo; "Falar com atendente" → confirmação e atendimento na Triagem da central; "Solicitar procedimentos" → formulário até o protocolo.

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

1. Antes de tudo, no Flow antigo: ver a dica do ⚠ no "Postar" e a aba "Endpoint", para saber o que a Meta exige; isso vale também para o Flow novo.
2. Criar o Flow novo na mesma conta do WhatsApp Business e colar o `flow/flow_final.json` revisado.
3. Aba "Endpoint": URL de produção + `/api/whatsapp/flow` (`APP_PUBLIC_URL`), conectar o app do `WHATSAPP_APP_SECRET`, rodar a verificação de integridade. A chave pública fica no número (já cadastrada; "Verificar Flow" confirma).
4. Publicar ("Postar").
5. No sistema, cartão "START e formulário": trocar o ID do Flow, "Verificar Flow" (tudo verde), ligar o START e salvar.
6. Testar pelo celular (conferência manual acima).
7. Apagar o Flow antigo na Meta e a cópia local do relatório antigo.

---

## Riscos e pontos de atenção

- O SQL novo troca o `CHECK` de uma tabela que já está em produção; pequeno e idempotente, mas aplicado só no deploy, com confirmação.
- Mensagens automáticas novas: só a confirmação do atendente e o aviso de indisponível; o aviso tem limite de uma vez em 24 h por contato.
- Reenvio do menu a cada texto: limitado a um menu válido por vez; mensagens em rajada não geram vários menus enquanto um está saindo.
- O "Postar" da Meta pode seguir travado por exigência da Meta; o roteiro começa por descobrir o motivo.
- Produção: commit e push direto em `main`, só com autorização no `/finalizar`.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada.

---

## Critérios de aceite

- Nenhuma mensagem do cidadão fica sem resposta ou destino no START.
- Texto com o menu em aberto recebe o menu de novo; só a escolha do mais novo vale.
- "Falar com atendente" confirma para o cidadão e abre a Triagem, com a confirmação visível no atendimento.
- Município inativo recebe o aviso no máximo uma vez a cada 24 h e não abre atendimento.
- O menu cumprimenta com o nome do município.
- O `flow_final.json` tem o mesmo conteúdo, exemplos neutros, e os testes do formulário passam.
- Typecheck, testes, testes do back e build passam; os testes no Postgres passam quando autorizados.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations sem confirmação explícita; não editar SQL já aplicado em produção.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Nunca criar rota, tela ou caminho de teste no código de produção.
- Textos humanizados, falando com o cidadão.

---

## Andamento (2026-11-30)

- Implementado: tipos novos (`WhatsappStartNotice`), SQL `2026-11-30-whatsapp-start-replies-kinds.sql` (troca o `CHECK` só se faltar o tipo novo + índice do aviso), menu com o nome do município, menu de novo para texto com o menu enviado ou incerto, confirmação do atendente ligada ao atendimento, aviso de indisponível (1x em 24 h, nunca enviado por município ativo), exemplos neutros no `flow_final.json` (iguais aos textos do servidor), `contrato_endpoint.md` com o START e sem o ID do Flow antigo.
- Validado: typecheck, testes do front, testes do back, build e os 18 testes no Postgres local (esquema temporário, nenhum esquema restante).
- Sem corte do nome do município no menu: o corpo da lista da Meta aceita 4096 caracteres.
- Falta: `/finalizar` (o SQL novo roda no boot do deploy, com confirmação) e o roteiro na Meta.
