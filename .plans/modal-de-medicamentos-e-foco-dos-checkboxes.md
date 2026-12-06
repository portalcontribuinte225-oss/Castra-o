# Plano de implementação — Modal de Medicamentos e foco dos checkboxes

## Origem

- Especificação e aprovação registradas na conversa sobre o modal de Medicamentos e a aparência dos checkboxes.
- Data do planejamento — 2026-12-05.
- Classificação — `frontend-only`.

## Resumo

Dar altura maior e estável ao modal de criação e edição de medicamentos, preservar o acesso aos controles e corrigir na origem o contorno de campo de texto aplicado aos checkboxes. Simplificar a seleção de procedimentos.

## Escopo

- Modal de **Criar medicamento** e **Editar medicamento** com altura de até 800 px e limite pelo espaço disponível em telas menores.
- Cabeçalho e ações visíveis durante a rolagem do corpo. Listas abertas, regras adicionadas e mensagens de validação ficam acessíveis com rolagem.
- Remover dos checkboxes a borda e o halo de foco herdados dos campos de texto, incluindo as ocorrências fora de Medicamentos que usam as mesmas regras.
- Remover **Limpar** de **Sugerir nos procedimentos**. Cada opção é marcada ou desmarcada pelo checkbox.
- Reutilizar os componentes de modal, formulário e seleção existentes.

## Leitura de contexto

- `AGENT.md`.
- `src/features/medication-settings/medication-form-modal.tsx` e `medication-settings.test.tsx`.
- `src/components/config-dialog.tsx`, `src/components/multi-select-dropdown.tsx` e o layout dos modais de Configurações.
- Regras de formulário, foco e layout em `src/styles.css`.

## Impacto por área

### Frontend

- Organizar o modal em cabeçalho, corpo flexível com rolagem e rodapé de ações. Manter mensagens de validação e controles dentro da área útil.
- Ajustar os seletores compartilhados de campos de formulário para que altura, borda, sombra e foco de campo de texto não atinjam checkboxes. Preservar o indicador de foco pelo teclado no rótulo ou na linha.
- Usar o multisseletor existente na seção de procedimentos com seleção e remoção individuais. Garantir que a lista aberta permaneça dentro da área rolável.

### Backend, banco e infraestrutura

- Reutilizar os serviços, as regras de negócio e a configuração existentes.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/features/medication-settings/medication-form-modal.tsx`.
- `src/styles.css`.
- Testes dos componentes envolvidos, quando necessários para cobrir a regressão.

## O que será removido

- Botão **Limpar** da seleção **Sugerir nos procedimentos** e seu callback nesse ponto de uso.
- Aplicação das regras de tamanho e foco de campos de texto aos checkboxes nos seletores compartilhados que causam a borda extra.
- Comportamento de rolagem da caixa inteira e posicionamento do rodapé que conflitem com o novo layout do modal de Medicamentos.
- Seletores, props e imports que perderem todos os usos com a substituição.

## Estratégia de implementação

1. Usar a altura maior no modal e distribuir o espaço entre cabeçalho, conteúdo rolável e rodapé. Testar a mesma estrutura com um medicamento vazio e outro com regras.
2. Reaproveitar a seleção atual de procedimentos e retirar a ação de limpeza em lote desse campo. Deixar acessíveis a lista expandida, os limites e as regras de dosagem.
3. Corrigir na origem os estilos que tratam checkboxes como campos de texto. Conferir os estilos locais de foco e preservar uma indicação clara na navegação por teclado.
4. Rodar as validações do projeto e conferir os critérios de aceite.

## Validações necessárias

- Criar e editar medicamentos com campos vazios e preenchidos, incluindo muitas regras e mensagens de erro.
- Abrir e fechar a lista de procedimentos e marcar ou desmarcar itens pelo mouse e teclado.
- Conferir o acesso ao começo e ao fim do corpo em telas menores, com os botões de ação visíveis.
- Conferir checkboxes comuns de Medicamentos e Permissões, incluindo foco pelo teclado e seleção. Confirmar que o estilo de foco dos campos de texto continua funcionando.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Remover o contorno sem uma indicação alternativa pode dificultar a navegação por teclado.
- Seletores genéricos de formulários aparecem em mais de um bloco do CSS e precisam ser conferidos para evitar que uma regra antiga continue prevalecendo.
- Listas flutuantes podem ser cortadas em um corpo rolável. Usar o comportamento existente que as mantém dentro desse conteúdo quando aplicável.

## Perguntas em aberto

Nenhuma.

## Critérios de aceite

- A altura do modal é estável ao abrir listas e inserir regras, e cabe em telas menores.
- Cabeçalho e ações ficam visíveis, e todos os campos podem ser alcançados pela rolagem do corpo.
- Os checkboxes exibem o controle no tamanho correto, com indicação de foco por teclado e sem o contorno extra de campo de texto.
- A seleção de procedimentos funciona clicando em cada checkbox e o botão **Limpar** foi retirado desse campo.

## Observações para a skill `implementar`

- Seguir `AGENT.md` e reaproveitar o padrão dos modais de Configurações.
- Restringir a limpeza aos estilos e controles substituídos.
