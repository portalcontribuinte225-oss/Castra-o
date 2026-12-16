# Plano de implementação — Paginação compacta nas três grades

## Origem

- Modelo de paginação anexado pelo usuário e esboço das três telas apresentado na conversa.
- Plano aprovado em 16/12/2026.
- Classificação `frontend-only`. O ajuste abrange o componente compartilhado, seus estilos e testes. As consultas e os contratos de paginação existentes serão preservados.

## Resumo

Padronizar o rodapé de **Solicitações**, **Credenciamentos** e **Registro de animais**. Agrupar o seletor de quantidade, os botões e a página atual à esquerda, logo abaixo da grade. Manter a paginação visível durante a rolagem dos registros.

## Escopo

### Dentro do escopo

Reproduzir a ordem e o alinhamento do modelo aprovado nas três telas.

```text
Por página  [ 30 ⌄ ]  [ Anterior ]  Página 1  [ Próxima ]
```

- Usar controles com 36 px de altura, bordas discretas e arredondadas e espaçamento uniforme de 8 px.
- Manter “Por página” em uma linha e o número da página entre Anterior e Próxima.
- Exibir os controles em uma linha quando houver espaço. Em telas estreitas, permitir que o grupo de navegação passe inteiro para a linha seguinte, sem rolagem horizontal no rodapé.
- Manter a contagem de registros acessível aos leitores de tela.
- Aproveitar os ajustes locais já existentes e conferir sua aplicação nas três grades.

### Fora do escopo

- Outras grades, relatórios, histórico individual dos animais e fila de Procedimentos, incluindo a seleção em lote.
- Mudanças nas colunas, nos filtros, nas consultas, nas permissões, nos contratos de API ou no banco de dados.
- Alterações de infraestrutura, publicação e mudanças locais de outras tarefas.

## Leitura de contexto

- `AGENT.md` e referências visuais da conversa.
- [Padronização das grades e protocolo de credenciamento](padronizacao-grades-e-protocolo-credenciamento.md).
- [Rolagem das grades e cabeçalho dos filtros](ajuste-rolagem-grades-e-cabecalho-filtros.md).
- `src/components/grid-pagination.tsx`, `src/components/use-grid-pagination.ts`, `src/components/data-grid.tsx`, `src/components/data-grid.css`, `src/components/button.tsx` e `src/components/input.tsx`.
- `src/features/workspace/request-dashboard.tsx`, `src/features/access-requests/access-requests-view.tsx` e `src/features/clinical-records/clinical-record-view.tsx`.
- `shared/list-page-contract.js`, `backend/src/routes/accessRequests.js` e `backend/src/services/registered-animals/animal-history-handlers.js`.

## Impacto por área

### Frontend

Concentrar a apresentação em `GridPagination`, já usado nas três telas. Reutilizar os controles do projeto e o hook `useGridPagination`. Preservar o cabeçalho fixo e a rolagem interna da grade. Manter os estados de carregamento, erro e lista vazia, o foco visível e a navegação por teclado.

### Backend

Sem alterações previstas. Solicitações continua paginando localmente após aplicar os filtros. Credenciamentos e Registro de animais continuam consultando páginas no servidor. Preservar os parâmetros, a página efetiva e os totais retornados pelas APIs.

### Banco de dados

Nenhuma alteração de esquema ou migration necessária.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

Sem mudanças em variáveis de ambiente, dependências, build, Render ou rotinas de publicação.

## Arquivos provavelmente afetados

- `src/components/grid-pagination.tsx` — estrutura, ordem dos controles e anúncio da página atual.
- `src/components/data-grid.css` — dimensões e bordas específicas da paginação.
- `src/components/use-grid-pagination.ts` — conferir o comportamento existente e alterar somente se houver divergência com o plano.
- `src/features/access-requests/access-requests-view.test.tsx` — atualizar as expectativas sobre a paginação compartilhada.
- `src/components/grid-pagination.test.tsx` — incluir testes específicos se a cobertura existente for insuficiente.

## O que será removido

- Excluir o texto “Exibir” e o rótulo fragmentado que colocava “por página” depois do seletor.
- Excluir o elemento visual central “Mostrando 1–50 de 67”. Manter o intervalo e o total no anúncio acessível da página atual.
- Excluir a distribuição dos controles pelas extremidades do rodapé e os estilos locais obsoletos de espaçamento e dimensionamento.
- Remover imports e marcação que perderem a função. Não manter uma segunda barra oculta nem alterar os estilos globais dos demais botões e campos.

## Estratégia de implementação

1. Comparar as alterações locais de paginação com o modelo aprovado e identificar o que ainda precisa de ajuste.
2. Consolidar a apresentação no componente compartilhado, com o seletor à esquerda e o indicador de página entre os botões.
3. Conferir a integração nas três telas, preservando a origem dos dados e o espaço reservado ao rodapé fora da área de rolagem da tabela.
4. Validar a preferência por tela e o retorno à primeira página nas mudanças de tamanho, busca, filtros ou município.
5. Verificar os limites de navegação, os estados de carregamento e erro, a lista vazia e a redução do número de páginas após uma atualização.
6. Atualizar os testes e executar as validações do projeto ao final da implementação.

## Regras de negócio identificadas

| Situação | Comportamento |
|---|---|
| Primeiro acesso ou preferência inválida | Usar 30 registros por página |
| Seletor | Oferecer 30, 50 e 100, conforme o contrato compartilhado |
| Preferência salva | Recuperar a quantidade escolhida separadamente em cada tela |
| Alteração de quantidade, busca, filtros ou município | Voltar à página 1 |
| Primeira página | Desabilitar Anterior |
| Última página | Desabilitar Próxima |
| Página única ou lista vazia | Desabilitar os dois botões |
| Carregamento ou erro | Impedir avanços e retornos com dados indisponíveis |
| Redução do total | Exibir uma página válida e respeitar a página efetiva do servidor |

## Regras multi-tenant e segurança

Preservar o município selecionado, as permissões do usuário e o escopo das consultas. Ao trocar de município, não reaproveitar resultados da consulta anterior. Manter apenas a preferência de quantidade no armazenamento já utilizado por cada tela. Não persistir registros ou dados pessoais adicionais.

## Validações necessárias

- Reutilizar `LIST_PAGE_SIZES` e `DEFAULT_LIST_PAGE_SIZE` de `shared/list-page-contract.js`.
- Preservar o funcionamento quando o armazenamento local estiver indisponível ou contiver valor inválido.
- Garantir que a navegação respeite os limites e que o intervalo anunciado não ultrapasse o total de registros.
- Manter rótulos acessíveis para a navegação e o seletor. Anunciar a página atual e a contagem sem duplicar informações visuais.

## Testes necessários

### Frontend

- Conferir a ordem dos controles, o texto “Por página”, as três opções e a ausência de “Exibir” e da contagem central visível.
- Cobrir primeira página, página intermediária, última página incompleta, página única, lista vazia, carregamento e erro.
- Com 67 registros e 30 por página, verificar que a página 1 permite apenas avançar, a 2 permite as duas ações e a 3 permite apenas voltar. Na última página, o intervalo acessível deve ser de 61 a 67.
- Testar alteração de quantidade, restauração da preferência por tela e retorno à primeira página após mudar filtros, busca ou município.

### Backend

Executar a suíte existente para verificar a compatibilidade das consultas paginadas e o isolamento entre municípios. Não há mudanças previstas em endpoints.

### Conferência manual (tela)

Em Solicitações, Credenciamentos e Registro de animais, comparar o rodapé com o modelo aprovado. Conferir alinhamento à esquerda, leitura dos rótulos, espaçamento, foco pelo teclado, botões desabilitados e visibilidade durante a rolagem. Testar as opções de quantidade e verificar a adaptação em telas estreitas.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Quebra do rótulo ou corte dos controles em larguras pequenas.
- Deslocamento do rodapé para dentro da área de rolagem dos registros.
- Divergência entre a página indicada e os dados recebidos do servidor após alterações no total.
- Perda da preferência individual ou impacto em componentes compartilhados fora das três telas.
- Inclusão acidental de edições locais de outras tarefas na entrega.

## Perguntas em aberto

Nenhuma. O modelo e o esboço aprovados definem a apresentação das três grades.

## Critérios de aceite

- As três telas exibem o mesmo rodapé compacto, na ordem aprovada, com os controles alinhados à esquerda.
- A contagem central foi removida da apresentação visual e continua disponível aos leitores de tela.
- Os limites de navegação, a preferência por tela, os filtros, a busca e o recorte municipal continuam funcionando.
- O rodapé permanece visível durante a rolagem interna da grade e se adapta ao celular sem transbordar.
- As validações do projeto passam sem novas falhas.

## Observações para a skill `implementar`

Usar este plano e o `AGENT.md` como referência. Revisar o trabalho local existente e completar apenas os ajustes necessários. Preservar as alterações de outras tarefas. A aprovação do plano autoriza o salvamento deste documento. A implementação depende de uma chamada separada a `/implementar`.
