# Plano de Implementação: Assumir leva o atendimento ao setor de quem assumiu

## Origem

- Arquivo de especificação: pedido do usuário em 2026-11-30 ("triagem não é setor, é padrão de entrada... ao aceitar um chamado a conversa deve ir para o setor e responsável automaticamente, o que assumiu").
- Planos relacionados: `.plans/central-atendimento-whatsapp.md`, `.plans/central-whatsapp-producao.md`.
- Data do planejamento: `2026-11-30`
- Classificação: `fullstack` (regra no backend, rótulos no frontend). Sem SQL: `whatsapp_attendance_events` já tem `from_sector_id` e `to_sector_id`.

---

## Resumo

Hoje, ao assumir, o atendimento passa a "Em atendimento" com o responsável, mas continua sem setor (aparece como Triagem) até alguém transferir. A Triagem é a entrada de todo atendimento novo, não um setor.

Com este plano:

- Assumir um atendimento da Triagem leva o atendimento ao **primeiro setor ativo do cadastro** de quem assumiu, com a pessoa como responsável.
- Quem assume sem ter setor ativo fica como responsável, e o atendimento aparece como **"Sem setor"**.
- Atendimento que já está num setor mantém o setor ao ser assumido.
- O histórico registra a mudança de setor ao assumir.

---

## Decisões do usuário (2026-11-30)

Plano aprovado com "1", com as recomendações:

1. Pessoa com mais de um setor: vai para o **primeiro setor ativo e cadastrado** da pessoa (ordem do cadastro da equipe), sem pergunta.
2. Pessoa sem setor ativo (ex.: gestor, master): responsável definido, atendimento sem setor, rótulo **"Sem setor"** (não mais "Triagem").
3. Atendimento que já está num setor: **mantém o setor** ao ser assumido.
4. Transferência: a opção de destino "Triagem" continua igual (sem setor); se a transferência escolher uma pessoa, o atendimento aparece como "Sem setor".

---

## Escopo

### Dentro do escopo

- Regra de setor ao assumir (`assignAttendance`).
- Histórico do "assumiu" com setor de origem e destino.
- Rótulo único: setor, "Sem setor" ou "Triagem", usado no cartão, no chat, nos detalhes e na janela de ações.
- Texto do histórico ao assumir mostrando o setor quando muda.
- Testes no Postgres e no front.

### Fora do escopo

- Mudanças na transferência, nas permissões ou na regra de visibilidade.
- Escolher o setor na hora de assumir.
- SQL ou mudança de esquema.
- Assunto do atendimento (adiado pelo usuário).

---

## Leitura de contexto

- `/AGENT.md`
- `backend/src/services/whatsapp-attendance/attendance-actions.js` (`assignAttendance`, `withLockedAttendance`, `transferAttendance`)
- `backend/src/services/whatsapp-attendance/attendance-access.js` (`loadAttendanceActor`: `sectorIds` da pessoa na ordem do cadastro, `sectors` com `active`; `visibilityScope`)
- `backend/src/repositories/whatsapp-attendances.js` (`updateAttendance`), `backend/src/repositories/whatsapp-attendance-events.js` (`insertAttendanceEvent` com `fromSectorId`/`toSectorId`)
- `backend/src/services/whatsapp-attendance/attendance-views.js` (`cardView`, `sectorView`) e a visão dos eventos (setores do evento)
- `src/features/whatsapp-attendance/attendance-format.ts` (`TRIAGE_LABEL`, `eventText`), `attendance-card.tsx`, `attendance-chat.tsx`, `attendance-details.tsx`, `attendance-dialogs.tsx`, `attendance-types.ts`
- `backend/test/whatsapp-attendance-postgres.test.js` (fixture com setor `desk` e grupo `agents`)

---

## Impacto por área

### Frontend

- `attendance-format.ts`: função única do rótulo de lugar do atendimento: nome do setor; "Sem setor" quando há responsável e nenhum setor; "Triagem" quando não há setor nem responsável.
- Cartão, chat, detalhes e janela de ações usam essa função no lugar da expressão repetida.
- `eventText`: "Fulano assumiu o atendimento · <setor>" quando o setor muda ao assumir (mantendo "(estava com …)" quando havia responsável antes).

### Backend

- `assignAttendance`: se o atendimento não tem setor, o setor passa a ser o primeiro de `actor.sectorIds` que exista em `actor.sectors` e esteja ativo; sem nenhum, continua sem setor. Atendimento com setor mantém o setor. Setor, responsável, situação e não lidas na mesma atualização, dentro da trava que já existe.
- O evento `assigned` grava `fromSectorId` e `toSectorId` quando o setor muda.
- A visão do evento entrega o setor de destino também para o "assumiu" (conferir se já entrega para todos os eventos).

### Banco de dados

- Sem SQL e sem mudança de esquema.

> **Atenção:** este plano não autoriza executar migrations automaticamente. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção. Os testes no Postgres usam só o banco local, num esquema temporário apagado no fim.

### Infra/Deploy

- Nenhum impacto.

---

## Arquivos provavelmente afetados

- `backend/src/services/whatsapp-attendance/attendance-actions.js`
- `backend/src/services/whatsapp-attendance/attendance-views.js` (só se a visão do evento não entregar o setor do "assumiu")
- `src/features/whatsapp-attendance/attendance-format.ts`, `attendance-card.tsx`, `attendance-chat.tsx`, `attendance-details.tsx`, `attendance-dialogs.tsx`
- `backend/test/whatsapp-attendance-postgres.test.js`, testes do front da central (formato e cartão)

---

## O que será removido

- A expressão repetida `sector?.name || TRIAGE_LABEL` no cartão, no chat, nos detalhes e na janela de ações (substituída pela função única).

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Backend: setor ao assumir e histórico com setores.
2. Conferir a visão dos eventos (setor de destino do "assumiu").
3. Frontend: função única de rótulo, uso nos quatro lugares, texto do histórico.
4. Testes (ver abaixo).
5. Validações: typecheck, testes do front, testes do back, build e testes no Postgres local.
6. Anotar o andamento no plano.

---

## Regras de negócio identificadas

- Triagem = sem setor e sem responsável; é a entrada de todo atendimento novo.
- Assumir da Triagem: setor = primeiro setor ativo e cadastrado da pessoa; sem setor ativo, fica sem setor ("Sem setor").
- Assumir um atendimento com setor: o setor não muda.
- O histórico registra a mudança de setor feita ao assumir.
- Visibilidade sem mudança: depois de ir para o setor, o atendimento some para quem não é do setor e não pode ver todos os setores.

---

## Regras multi-tenant e segurança

- O setor vem do cadastro da equipe do próprio município do atendimento (`actor.sectors` e `actor.sectorIds`); nada vem do cliente.
- Permissões de assumir sem mudança.

---

## Validações necessárias

- Setor escolhido só entre os setores ativos e cadastrados do município.

---

## Testes necessários

### Frontend

- Rótulo: setor; "Sem setor" com responsável e sem setor; "Triagem" sem nenhum dos dois.
- Texto do histórico do "assumiu" com e sem mudança de setor.

### Backend

- Postgres: assumir da Triagem leva ao setor da pessoa (`desk` na fixture); pessoa sem setor ativo fica com responsável e sem setor; atendimento já num setor mantém o setor; o evento `assigned` grava origem e destino do setor; setor inativo da pessoa é pulado.

### Conferência manual (tela)

- Mandar "oi" (START desligado ou "Falar com atendente"), assumir na central: o cartão sai de "Triagem" e mostra o setor de quem assumiu; o histórico mostra "assumiu · <setor>".
- Assumir com o master ou gestor sem setor: o cartão mostra "Sem setor".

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

## Riscos e pontos de atenção

- A ordem dos setores no cadastro de cada pessoa passa a definir o setor ao assumir.
- Quem atende a Triagem sem ser do setor deixa de ver o atendimento depois que alguém assume (comportamento esperado de setor).
- Produção: commit e push direto em `main`, só com autorização no `/finalizar`.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada.

---

## Critérios de aceite

- Assumir da Triagem leva o atendimento ao setor de quem assumiu, com ela como responsável.
- Sem setor ativo, o atendimento fica com o responsável e aparece como "Sem setor".
- Atendimento com setor mantém o setor ao ser assumido.
- O histórico mostra o setor quando muda ao assumir.
- O rótulo de lugar vem de uma função única no front.
- Typecheck, testes do front, do back, build e testes no Postgres passam.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Não executar migrations; não há SQL neste plano.
- Seguir `/AGENT.md`.
- Manter alterações pequenas e focadas.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Textos humanizados, em português.

---

## Andamento (2026-11-30)

- Implementado: `assignAttendance` leva o atendimento da Triagem ao primeiro setor ativo e cadastrado de quem assumiu (pula setor inativo ou fora do cadastro), mantém o setor de quem já estava num setor e grava setor de origem e destino no histórico; rótulo único `attendancePlaceLabel` (setor, "Sem setor", "Triagem") no cartão, no chat, nos detalhes e na janela de ações; texto do histórico "assumiu · <setor>" quando o setor muda. A visão dos eventos já entregava os setores: sem mudança no back além da ação.
- Testes: Postgres novo (setor inativo pulado, pessoa sem setor, setor mantido, histórico); front (rótulos e texto do histórico).
- Validado: typecheck, testes do front (635), do back (692) e build; 21 testes no Postgres local.
