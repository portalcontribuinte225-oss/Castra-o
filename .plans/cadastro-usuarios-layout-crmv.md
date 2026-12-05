# Plano de implementação do modal de usuários e do CRMV

## Origem

- Especificação aprovada na conversa sobre o cadastro de usuários.
- Data do planejamento: 2026-12-05.
- Classificação: fullstack. O modal muda no frontend e a obrigatoriedade do CRMV muda nas regras da interface e da API.

## Resumo

Organizar o modal de criação e edição para aproveitar melhor a largura disponível. Usar o seletor padrão no grupo de permissão. Tratar o CRMV como informação opcional para preencher a identificação profissional nos documentos, inclusive receitas.

## Escopo

- Primeira linha com **Nome** à esquerda e **Nº de matrícula** à direita. Em outra linha, **Cargo** à esquerda e **CRMV** à direita.
- Nome e Cargo recebem a maior parte da largura. A coluna direita comporta uma matrícula como `00123` e um CRMV como `CRMV-SC 12345`. Em larguras estreitas, os pares se empilham na ordem de leitura.
- A ordem do corpo do modal é Nome e Matrícula, E-mail, Setores vinculados, Grupo de permissão, Cargo e CRMV, Senha de login.
- Nome e E-mail têm asterisco vermelho e são obrigatórios na criação e na edição. Senha de login tem asterisco vermelho e é obrigatória apenas na criação. O rótulo **CRMV** fica sem asterisco e sem o sufixo “opcional”.
- Grupo de permissão usa o seletor compartilhado logo abaixo de Setores vinculados. A lista oferece **Sem grupo** e os grupos ativos aplicáveis ao município do cadastro.
- A regra de CRMV informativo abrange atendimento rápido, registro clínico, emissão de receitas e aprovação de regras de dosagem, pois esses fluxos hoje consultam a presença do registro.

## Leitura de contexto

- `AGENT.md`
- `src/App.tsx`, `src/styles.css` e `src/components/ui.tsx`
- `src/features/clinical-records/` e `src/features/process-modal/`
- `backend/src/services/procedure-actions/`, `backend/src/services/registered-animals/` e `backend/src/services/medication-settings/`
- `backend/src/db/sql/2026-12-03-animal-clinical-records.sql`

## Impacto por área

### Frontend

- Reusar `ConfigField`, a classe `required-asterisk`, `ConfigSelectField` e o seletor de setores já adotado. Aplicar as colunas apenas ao modal de usuários e associar ao CRMV a mensagem de falha de carregamento existente.
- Manter a matrícula como texto, inclusive zeros à esquerda. O tamanho visual dos dois campos curtos acomoda o preenchimento usual sem impor um limite de cinco dígitos.
- Ajustar a exibição e as validações dos fluxos clínicos e da receita para que sigam as regras da API. O PDF já trata o número de registro como informação opcional na assinatura. Validar também os demais pontos de apresentação afetados.

### Backend

- Autorizar atendimento rápido, registro clínico, emissão de receitas e aprovação de regras de dosagem com as permissões e os limites de município de cada fluxo. A presença do CRMV deixa de fazer parte da autorização e da validação de emissão.
- Obter o CRMV informativo da sessão do profissional. Copiar o valor existente para os registros que já utilizam esse dado e aceitar sua ausência. Na aprovação de regras, manter a identidade da conta que aprovou e a data da aprovação. Manter a leitura de registros e receitas históricos.
- Continuar a validar o formato do CRMV quando informado e manter o comportamento atual de criação e edição de usuários com o campo vazio.

### Banco de dados e infraestrutura

A implementação reutiliza `users.professional_registry` e os campos já existentes nos registros. A migration de prontuário é a que disponibiliza a coluna no banco local. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/App.tsx` e `src/styles.css`, nos trechos do formulário de usuários e da visibilidade do atendimento rápido.
- `src/features/clinical-records/clinical-record-detail.tsx` e `src/features/clinical-records/clinical-record-view.tsx`.
- `src/features/process-modal/prescription-dialog.tsx` e testes do diálogo e do PDF.
- `backend/src/services/procedure-actions/quick-attendance.js`, `procedure-action-input.js` e os pontos de chamada afetados.
- `backend/src/services/registered-animals/animal-history-handlers.js`, `backend/src/services/medication-settings/medication-catalog.js` e testes das rotas e serviços afetados.
- Tipos de receita, registro clínico e aprovação, conforme necessário para representar um CRMV ausente e ler os dados anteriores.

## O que será removido

- O `select` avulso de Grupo de permissão e sua marcação específica, substituídos por `ConfigSelectField`.
- As condições que bloqueiam ações clínicas, emissão de receitas e aprovação de dosagem por CRMV vazio, na interface e no backend.
- Os avisos de bloqueio por CRMV ausente e os parâmetros, imports ou props que perderem todos os seus usos após esse ajuste.

## Estratégia de implementação

1. Reorganizar o modal, aplicar o seletor de grupo padrão e alinhar os asteriscos vermelhos à validação real de criação e edição.
2. Retirar a dependência entre presença do CRMV e acesso aos fluxos listados. Usar os controles de município e autorização existentes em cada ponto de entrada da API.
3. Preservar os valores já gravados e ajustar os tipos e renderizações que recebem o CRMV opcional. Exibir o número quando informado e omiti-lo quando ausente.
4. Rodar os testes de criação e edição, os testes de autorização e persistência e os testes de documentos. Conferir os pares de campos em larguras ampla e estreita.

## Validações e critérios de aceite

- Nome e Cargo são mais largos que os campos da direita. Matrícula e CRMV aparecem nos pares aprovados e ficam legíveis em telas estreitas.
- Grupo de permissão aparece imediatamente abaixo de Setores vinculados com o controle padrão e as opções aplicáveis ao município.
- O asterisco indica apenas os campos obrigatórios na operação atual. Criar ou editar usuário com CRMV vazio funciona.
- Usuários autorizados acessam os quatro fluxos com e sem CRMV. Informar o número não concede acesso. Usuários sem permissão ou de outro município continuam bloqueados na API.
- Receitas com CRMV exibem o registro profissional. Receitas sem CRMV exibem a identificação disponível. Documentos históricos continuam mostrando o valor gravado na emissão.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`.

## Riscos e pontos de atenção

- Ao substituir as condições baseadas em CRMV, manter o isolamento por município e as verificações de permissão das rotas. Testar tanto a interface quanto a chamada direta autorizada ou negada.
- A migração existente é necessária para persistir um CRMV novo no ambiente local que ainda não possui a coluna.

## Perguntas em aberto

Nenhuma pergunta em aberto.
