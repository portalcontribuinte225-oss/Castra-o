# Plano de implementação — Cabeçalho dos filtros e rolagem das grades internas

## Origem

- Escopo revisado e aprovado no chat em 07/12/2026.
- Referências: [Padronização das grades](padronizacao-grades-e-protocolo-credenciamento.md) e [Painéis laterais de filtros](filtros-painel-lateral-padrao.md).
- Classificação `frontend-only`. A entrega trata do layout e da rolagem.

## Resumo

Alinhar o cabeçalho do painel de filtros e dimensionar o espaço que a área interna entrega à grade. A rolagem dos registros fica na região de resultados, com o cabeçalho das colunas, as ações da tela e a paginação existente visíveis.

## Escopo

### Dentro do escopo

- Alinhar nome da seção, título **Filtros** e botão de fechar. Manter o cabeçalho visível, a divisória em toda a largura e as opções na área rolável do painel.
- Aplicar a rolagem interna em **Solicitações, Procedimento, Credenciamentos, Registro de animais e Adoção**. Em Adoção, abranger as duas apresentações internas dos resultados.
- Em telas estreitas, reservar o espaço da navegação inferior para que a última linha e os controles fiquem acessíveis. Preservar a rolagem horizontal dentro da grade quando necessária.
- Conferir os painéis de Notificações e Agenda devido ao uso compartilhado do painel lateral.

### Fora do escopo

- Regras, opções e ordem dos filtros. Regras e tamanho das páginas de resultados.
- Dados, etapas ou ações das linhas. Galeria pública de Adoção e próximas mudanças específicas da barra de Adoção.
- API, banco, permissões e deploy.

## Leitura de contexto

- `AGENT.md` e os planos de referência acima.
- `src/components/data-grid.tsx` e `src/components/data-grid.css`.
- `src/components/side-panel.tsx`, `src/components/filters-drawer.tsx`, `src/components/modal-focus.ts` e `src/components/workspace-mobile-navigation.tsx`.
- Estrutura da área interna em `src/App.tsx` e regras do layout em `src/styles.css`.
- Consumidores das grades e do painel nos módulos de Solicitações, Procedimento, Credenciamentos, Registro de animais, Adoção, Agenda e Notificações.

## Impacto por área

- **Frontend.** Layout do painel, altura disponível para os resultados, rolagem e navegação nas grades internas.
- **Backend e banco.** O ajuste usa os contratos existentes e dispensa migration. Migrations não devem ser executadas sem confirmação explícita. O ambiente pode estar apontando para produção.
- **Infra/Deploy.** A publicação segue o fluxo do projeto após implementação e finalização.

## Arquivos provavelmente afetados

- `src/components/data-grid.css`
- `src/components/side-panel.tsx`
- `src/components/filters-drawer.tsx`, conforme o ajuste do painel compartilhado.
- `src/App.tsx` e `src/styles.css`, apenas nos trechos que delimitam o espaço das telas de grade, se necessário.
- Testes existentes do painel e dos consumidores afetados.

## O que será removido

- Regras de altura e espaçamento que permitam a rolagem vertical da página nas telas com região de resultados própria. Substituir as declarações concorrentes no ponto em que forem definidas.
- Espaçamentos do cabeçalho substituídos pelo alinhamento do painel compartilhado.

## Estratégia de implementação

1. Usar o `SidePanel` existente para alinhar o cabeçalho e dimensionar o corpo rolável. Manter título acessível, fechamento pelo X e pelo Esc e retorno do foco.
2. Revisar a relação entre o contêiner da área interna, `.data-grid-page`, `.data-grid-pane` e a região rolável do `DataGrid`. Delimitar a altura útil das telas de grade e considerar a navegação inferior e a área segura móvel.
3. Conferir Solicitações e sua aba Procedimento, Credenciamentos, Registro de animais e Adoção. A barra de ações e a paginação existente ocupam o espaço necessário antes de a região de resultados receber a altura restante.
4. Validar as telas afetadas e os consumidores do painel compartilhado. Executar os testes, typecheck, build e revisão do diff.

## Regras de negócio, segurança e permissões

- Reusar os controles, a filtragem, a paginação e as ações de linha existentes.
- O recorte por município e a exibição de ações seguem as permissões atuais.

## Validações e testes

- **Painel.** Verificar cabeçalho e divisória, rolagem do corpo com muitos filtros, X, Esc e retorno de foco. Conferir também Notificações e Agenda.
- **Grades.** Usar listas longas em desktop e celular. Confirmar uma única rolagem vertical nos resultados, cabeçalhos de coluna e ações visíveis, última linha acessível e paginação onde já existe.
- **Responsividade.** Conferir rótulos longos, rolagem horizontal em tela estreita e espaço acima da navegação móvel. Exercitar foco por teclado, abertura de linhas e comandos da grade.
- **Estados.** Conferir listas vazias, carregamento e erro quando previstos pela tela.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
git diff --check
```

## Riscos e pontos de atenção

- O painel lateral atende outros módulos. Ajustes compartilhados precisam comportar cabeçalhos curtos e longos, com ou sem rodapé.
- A altura útil varia com a barra de ações, a navegação móvel e o tamanho da tela. Verificar se os controles continuam alcançáveis mesmo quando a barra quebra em mais de uma linha.

## Perguntas em aberto

Nenhuma.

## Critérios de aceite

- O painel tem cabeçalho alinhado e visível enquanto as opções rolam sob ele.
- Nas telas do escopo, a rolagem vertical ocorre dentro dos resultados e a última linha fica acessível.
- Cabeçalhos das colunas, ações e paginação existente ficam visíveis durante a rolagem.
- O fechamento do painel e a navegação por teclado funcionam nas telas verificadas.

## Observações para a skill `implementar`

- Seguir este plano e `AGENT.md`.
- Atualizar os componentes e regras existentes. Remover os estilos substituídos na origem.
