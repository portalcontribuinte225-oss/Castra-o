# Plano de implementação — Padronização das grades e protocolo de credenciamento

## Origem

- Especificação inicial no anexo `Texto colado.txt`, com ajustes e aprovação registrados no chat.
- Data do planejamento e da aprovação por opção 1: 06/12/2026.
- Classificação **frontend + backend + banco**. A entrega altera as grades, os contratos de credenciamento e busca de animais e o schema de credenciamento.

## Resumo

Solicitações, Credenciamentos e Registro de animais passam a compartilhar o padrão de grade, filtros e paginação. O credenciamento recebe protocolo obrigatório na criação. O Registro de animais apresenta o protocolo da primeira solicitação de atendimento e passa a consultar páginas e contagens no servidor.

## Escopo

### Dentro do escopo

- Padronizar as três grades, com linha clicável e acionável por teclado, cabeçalho fixo, rolagem interna, estados comuns e paginação de 30, 50 ou 100 registros.
- Reaproveitar o painel lateral e a barra de filtros, inclusive nos consumidores atuais de Agenda e Relatórios. Usar atalhos vinculados ao mesmo estado dos filtros em Solicitações e Credenciamentos.
- Gerar, armazenar e apresentar o protocolo de credenciamento na grade dedicada, na lista mista de Solicitações, no modal de análise e na confirmação do formulário público.
- Corrigir o escopo por município para Credenciamentos, incluindo a lista mista de Solicitações.
- Paginar a busca de Registro de animais no servidor e apresentar total, contagens filtradas e protocolo de entrada municipal.
- Preparar o schema para a recriação dos bancos local e web. A execução da recriação depende de autorização separada.

### Fora do escopo

- Paginação de Procedimento e mudanças na sua seleção em lote.
- Paginação do endpoint principal de Solicitações e mudanças nas fontes de Painel, Agenda e Relatórios.
- Acompanhamento público de credenciamento por protocolo.
- Backfill de protocolos e compatibilidade com o formato de credenciamento substituído.

## Leitura de contexto

- `AGENT.md` e especificação anexada na conversa.
- `src/App.tsx`, `src/api.ts`, `src/components/data-grid.tsx`, filtros de Solicitações e seus consumidores em Agenda e Relatórios.
- Formulário público, lista e modal de Credenciamentos e `src/features/clinical-records/clinical-record-view.tsx`.
- `backend/src/routes/accessRequests.js`, `backend/src/repositories/document-numbers.js`, `backend/src/services/request-creation.js` e `shared/document-number-contract.js`.
- `backend/src/services/registered-animals/animal-history-handlers.js`, `backend/src/repositories/animal-history.js`, `shared/animal-history-contract.js` e `backend/src/db/migrations.js`.

## Impacto por área

### Frontend

- Estender `DataGrid` e os estilos existentes. A linha abre o detalhe com clique, Enter ou Espaço. Ações com foco próprio executam somente a sua função. Cabeçalho e área de ações da tela ficam visíveis durante a rolagem interna da lista.
- Compartilhar a paginação e a preferência de tamanho por tela, com tratamento de armazenamento indisponível. Voltar à primeira página ao mudar filtro, busca, prefeitura ou tamanho. Tratar o caso em que uma atualização reduz o total de páginas.
- Usar estados comuns para carregamento e vazio, preservando a exibição de falhas e a possibilidade de tentar novamente.
- Em Solicitações, aplicar os filtros existentes antes da paginação local. Na lista mista, mostrar o protocolo oficial de credenciamento e identificar o município quando o filtro abranger mais de um. Abrir diretamente o modal do credenciamento escolhido.
- Em Credenciamentos, exibir **Protocolo · Organização/Nome · Tipo · E-mail · Telefone · Setor · Data · Status**. Abrir com **Pendentes** marcado. O atalho alterna a opção **Pendente** do painel, que reúne **Status, Tipo e Setor** com contagens. Incluir busca por protocolo, nome, organização, e-mail e CPF. Mostrar o protocolo em **Dados enviados** no modal e na confirmação do formulário público.
- No Registro de animais, apresentar **Protocolo de entrada** em texto simples e filtros **Espécie**, **Microchip** e **Tutor**. Usar total e contagens devolvidos pelo servidor.

### Backend

- Mover a criação do credenciamento para o serviço `access-request-creation.js`, no padrão de `request-creation.js`. Gerar o número pelo contador `DocumentSequence.PROTOCOL` e inserir o pedido na mesma transação. Responder `{ id, status, protocol }` após sucesso.
- Adotar um contrato canônico para criação, listagem e dados consumidos pelo frontend. Usar os nomes enviados pelo formulário atualizado. Alinhar o consumo do resultado da análise ao formato da lista. Preservar as validações e permissões vigentes.
- Aplicar o escopo selecionado na listagem de usuários globais. Para contas municipais, usar o município da sessão. A mesma lista alimenta as duas telas com credenciamentos.
- `POST /api/animals/search` recebe busca, filtros, `page` e `pageSize` e devolve `{ items, total, page, pageSize, counts }`. Ordenar por data de cadastro decrescente com desempate estável pelo identificador. Cada contagem aplica a busca e os filtros dos demais grupos. Resolver o protocolo de entrada pelo vínculo de solicitação de atendimento em `animal_records.request_id`, com a solicitação e o vínculo no município autorizado.

### Banco de dados

- Atualizar o schema base de `access_requests` com `protocol TEXT NOT NULL`, `municipality_id NOT NULL` e unicidade por `(municipality_id, protocol)`. Reutilizar o contador existente, que reinicia a cada ano por município.
- A estratégia aprovada prevê recriar os bancos local e web. Os dados atuais serão apagados na execução aprovada. Usar dados novos de teste para os critérios de aceite.
- O boot cria as tabelas ausentes. Uma tabela de credenciamentos já existente conserva seu schema antigo. A versão nova depende da preparação da base antes da entrada em operação.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

- Coordenar a recriação da base web com a publicação que exige o schema novo. A aprovação do plano diz respeito ao escopo. A recriação e a publicação exigem autorização na etapa própria.
- Após a virada autorizada, verificar a inicialização do sistema e o acesso aos municípios antes de validar os fluxos de cadastro e listagem.

## Arquivos provavelmente afetados

- `src/components/data-grid.tsx`, `data-grid.css` e o novo `grid-pagination.tsx`, mais o hook de paginação.
- `src/features/request-filters/filters-drawer.tsx` e `request-filters-toolbar.tsx`, com o componente comum movido para `src/components/` e imports atualizados em Solicitações, Agenda e Relatórios.
- `src/App.tsx`, `src/api.ts`, `src/features/access-requests/access-requests-view.tsx`, `src/features/access-request/public-access-request-form.tsx` e `src/features/clinical-records/clinical-record-view.tsx`.
- `src/features/animal-services/animal-service-types.ts`, novo `shared/list-page-contract.js` e `shared/access-request-contract.js` conforme o contrato adotado.
- `backend/src/routes/accessRequests.js`, o novo `backend/src/services/access-request-creation.js`, `backend/src/services/registered-animals/animal-history-handlers.js`, `backend/src/repositories/animal-history.js` e `backend/src/db/migrations.js`.
- Testes de credenciamento, numeração de documentos, Registro de animais, componentes de grade, filtros e formulário público.

## O que será removido

- Abas Pendentes, Aprovados, Indeferidos e Todos, com seus estados, contagens e mensagens específicas. O painel e o atalho usam o mesmo filtro de status.
- Link do nome e coluna **Endereço** da grade de Credenciamentos. O endereço continua no modal de análise.
- Apelidos de tipo em `normalizeType`, conversão de `RECUSADO`, leituras duplicadas de nomes na rota e cadeias de compatibilidade de `normalizeAccessRequest` substituídas pelo contrato canônico.
- Link do protocolo na grade de Solicitações e geração de pseudo-protocolo por trecho do UUID ou `SEM-ID`.
- `cursor`, `nextCursor` e pilha de cursores da **busca da grade** de Registro de animais, junto do controle de paginação anterior e do filtro binário `confirmed/unconfirmed`. A navegação do histórico individual tem contrato próprio.
- Implementações específicas de carregamento e vazio substituídas pelos estados comuns, arquivos movidos nas localizações antigas e respectivos imports, props e estilos órfãos.

## Estratégia de implementação

1. Isolar o escopo da entrega das alterações locais de chegada, filtros e grades. O commit `191259b` já contém a entrega de microchip.
2. Estender `DataGrid`, extrair os componentes comuns de paginação e filtros e validar a interação com ações de linha e teclado.
3. Integrar Solicitações à paginação local e ao detalhe de credenciamento na lista mista, preservando os atalhos atuais e a fila de Procedimento.
4. Preparar schema, serviço de criação, contrato e escopo por município do credenciamento. Integrar protocolo, filtros, busca, modal e confirmação pública.
5. Implementar a consulta paginada de Registro de animais com recorte municipal, contagens por grupo e protocolo de entrada. Integrar a grade e aproveitar o mesmo controle de paginação.
6. Validar o código e os fluxos. A execução de mudanças no banco e a publicação seguem o fluxo de autorização do projeto.

## Regras de negócio identificadas

- O protocolo de Credenciamentos usa a sequência anual por município compartilhada com Solicitações e WhatsApp. Podem existir saltos na visualização de uma grade.
- O atalho **Pendentes** controla a mesma seleção **Pendente** do painel. A lista abre com essa seleção ativa.
- **Protocolo de entrada** é o protocolo da primeira solicitação de atendimento vinculada ao animal no município. Exibir `—` sem vínculo aplicável.
- Microchip **Confirmado** tem número confirmado. **A conferir** tem declaração e segue pendente de confirmação. **Sem microchip** corresponde à ausência de ambos os números.
- Aplicar busca e filtros antes de paginar. As contagens do painel preservam o recorte municipal e consideram os demais grupos ativos.

## Regras multi-tenant e segurança

- Resolver o município pela sessão ou pela seleção autorizada para contas globais. Preservar as permissões dos endpoints de credenciamento, busca e análise.
- Aplicar o recorte municipal à lista, ao total, às contagens, à tutoria e ao vínculo de protocolo. O escopo **Todos os municípios** é reservado aos perfis autorizados.
- Retornar ao formulário público somente os campos necessários para a confirmação da criação. Preservar as restrições sobre CPF e credenciais no acesso interno e nas respostas.

## Validações necessárias

- Aceitar os tamanhos de página 30, 50 ou 100 e páginas inteiras positivas. Validar formato, tamanho e valores admitidos da busca e dos filtros.
- Conferir o contrato do formulário contra o contrato de criação, a autorização para município e a atomicidade de numeração e inserção.
- Tratar busca sem resultados, troca de página durante carregamento, atualização que reduz o total e contagens de opções filtradas.

## Testes necessários

### Frontend

- Linha por clique e teclado, foco em botões internos, cabeçalho fixo, estados comuns e paginação com recuperação da preferência. Testar retorno à primeira página depois de alterações no recorte.
- Lista mista com protocolo e município, abertura do modal do item correto, filtros de Credenciamentos, atalho **Pendentes** e protocolo na confirmação pública.
- Registro de animais com os três estados de microchip, protocolo de entrada, paginação e total. Testar os controles reutilizados em Agenda e Relatórios.

### Backend

- Criação do credenciamento com número único por município, consumo concorrente do contador compartilhado, rollback em falha de criação e rejeição do formato substituído.
- Busca de animais com paginação, ordem estável, total, contagens, protocolo de entrada e isolamento entre municípios. Cobrir animal sem solicitação vinculada.
- Listagem e abertura restritas por papel e município. Verificar a seleção feita por conta global e o recorte fixo da conta municipal.

### Conferência manual (tela)

- Percorrer as três grades com mouse e teclado, alternar tamanho de página e acionar filtros com a lista rolada.
- Criar um credenciamento e conferir o mesmo protocolo na confirmação, nas duas listas e no modal. Selecionar uma prefeitura e depois **Todos os municípios** com conta autorizada.
- Consultar animais com e sem protocolo de entrada e conferir o total após combinar filtros.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A recriação dos bancos local e web elimina os registros atuais. A validação em bases novas depende de dados representativos de cada município e fluxo.
- O backend novo depende do schema atualizado antes de receber solicitações. Planejar a ordem da virada web e o retorno ao serviço na etapa autorizada.
- O contador compartilhado pode avançar entre duas solicitações visíveis. Testar unicidade e compartilhamento, considerando o consumo por outros fluxos.
- Alterações de chegada, filtros e grades já estão em andamento no workspace. Preservar esses diffs e manter a revisão desta entrega identificável.

## Perguntas em aberto

Nenhuma dúvida de escopo. A recriação dos bancos e a publicação permanecem sujeitas à autorização própria.

## Critérios de aceite

- As três telas usam a mesma base de grade e paginação, respeitando filtros, busca e município. A fila **Procedimento** mantém a seleção em lote.
- Todo credenciamento novo recebe protocolo na criação e o mesmo número é exibido na confirmação pública, nas grades e no modal. O clique na lista mista abre o registro correto.
- Registro de animais apresenta a primeira solicitação de atendimento no município, pagina no servidor e mostra totais e contagens corretos.
- Os testes de frontend, backend, typecheck e build passam na versão da entrega. O schema de base nova está pronto para a etapa de recriação autorizada.

## Observações para a skill `implementar`

- Usar este plano como fonte principal e seguir `AGENT.md`.
- Preservar as mudanças locais de outras tarefas e remover o código que ficou obsoleto pela substituição.
- Validar os contratos e os recortes de município em cada entrada normal do sistema.
- Guardar qualquer migration, operação destrutiva ou publicação para a etapa com autorização correspondente.
