# Plano de implementação do modal de setores

## Origem

- Especificação aprovada na conversa sobre o modal de criação e edição de setores.
- Data do planejamento: 2026-12-05.
- Classificação: frontend-only. A interface reutiliza o contrato e o fluxo atual de salvamento dos setores.

## Resumo

Simplificar a escolha de cor e concentrar o vínculo de usuários em um campo de seleção múltipla logo abaixo do nome. Reduzir a altura do modal fechado ao espaço necessário para o conteúdo.

## Escopo

- Na primeira linha, **Nome do setor** ocupa a largura disponível. À direita, **Cor** exibe somente a amostra clicável que abre o seletor nativo de cores do navegador.
- A amostra acompanha a cor escolhida no rascunho. A cor é persistida ao salvar o setor. Setores sem cor usam o tom neutro padrão.
- Na lista de setores, um ponto colorido acompanha o nome e reflete a cor gravada.
- **Usuários vinculados** fica logo abaixo da primeira linha e usa o seletor múltiplo compartilhado com o cadastro de usuários. Os vínculos atuais elegíveis aparecem marcados. O campo fechado mostra os nomes selecionados ou um resumo por quantidade quando houver muitos. A lista usa a busca existente do componente quando houver muitas opções.
- O modal ajusta a altura ao conteúdo e acomoda a lista aberta em telas estreitas. O seletor deve permanecer utilizável quando a área de conteúdo tiver rolagem.

## Leitura de contexto

- `AGENT.md`
- `src/App.tsx` e `src/styles.css`
- `src/features/teams/sector-color-field.tsx` e `src/features/teams/sector-color.ts`
- `src/components/multi-select-dropdown.tsx`
- `shared/sector-color-contract.js` e a validação de configuração em `backend/src/routes/config.js`

## Impacto por área

### Frontend

- Simplificar `SectorColorField` para um `input type="color"` com rótulo acessível. Reutilizar os valores neutros e normalização já adotados. Na linha do setor, usar a cor resultante no ponto ao lado do nome.
- Reusar `MultiSelectDropdown` com a seleção no rascunho do setor. Mostrar um estado vazio quando o município não tiver usuários ativos disponíveis.
- Ajustar a altura apenas do modal de setores. Reservar espaço para o seletor aberto ou usar uma disposição que participe da rolagem do corpo do modal, mantendo o rodapé acessível.

### Backend, banco e infraestrutura

- Reutilizar o contrato de cor e o salvamento existente de setores e vínculos. A proposta dispensa alterações de schema ou infraestrutura.
- Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/App.tsx`
- `src/styles.css`
- `src/features/teams/sector-color-field.tsx`
- `src/features/teams/sector-color.test.tsx`
- `src/components/multi-select-dropdown.tsx` e seus testes, somente se o seletor precisar de uma opção reutilizável para se ajustar ao corpo rolável do modal.

## O que será removido

- Entrada de texto para `#RRGGBB`, botão separado para restaurar a cor, card de prévia, mensagem de erro voltada à digitação do código e props e imports usados apenas por esses elementos.
- Card de vínculos com interruptores por usuário, interruptor geral **Todos**, contador próprio do card e estilos exclusivos dessa apresentação. Manter as regras compartilhadas que atendem ao modal de permissões.
- Altura fixa do modal de setores que deixa espaço sobrando abaixo do formulário.

## Estratégia de implementação

1. Simplificar o campo de cor e manter o quadrado à direita de **Nome do setor**. Acrescentar o ponto ao lado do nome na lista de setores.
2. Substituir o bloco de vínculos pelo seletor múltiplo padrão e adequar a altura e a rolagem do modal.
3. Manter os valores no rascunho até **Salvar**. Preservar a cor vazia em setores que apenas exibem o tom neutro, os vínculos com outros setores e os vínculos de usuários inativos ausentes da seleção.
4. Testar criação, edição, cancelamento, persistência e a seleção de vários usuários no mesmo município.

## Regras de município e vínculos

- A criação usa o município selecionado no topo da página. A visão **Todos os municípios** exige selecionar um município para criar o setor.
- A edição usa o município gravado do setor. As opções e mudanças de vínculo são restritas aos usuários elegíveis desse município.
- Marcar ou desmarcar um usuário altera apenas o vínculo com o setor em edição. Usuários inativos fora da lista mantêm seus vínculos atuais.

## Validação e critérios de aceite

- Um único quadrado de cor aparece à direita do nome e abre o seletor nativo pelo mouse ou teclado.
- A cor atual aparece ao abrir a edição. Selecionar e salvar uma cor atualiza o ponto na lista. Fechar o modal descarta as mudanças pendentes de cor e vínculos.
- O seletor abre abaixo da primeira linha, inicia com os vínculos elegíveis marcados e permite marcar ou desmarcar vários usuários. O rodapé e a lista são utilizáveis em tela estreita.
- Editar um setor preserva vínculos fora do conjunto de usuários elegíveis, vínculos com outros setores e dados de outros municípios.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`.

## Riscos e pontos de atenção

- Uma atualização de vínculos baseada somente na lista visível pode remover vínculos de pessoas inativas. A alteração deve se limitar aos usuários elegíveis apresentados no seletor.
- O seletor aberto precisa caber no fluxo de rolagem do modal compacto para que as opções continuem acessíveis.

## Perguntas em aberto

Nenhuma pergunta em aberto.
