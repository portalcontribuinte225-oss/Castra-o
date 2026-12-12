# Destacar o seletor de atendimento no portal público

## Contexto

O portal público do sistema de castração animal mostra a prefeitura e a identidade do órgão no cabeçalho. Em `public-home.tsx`, o componente `MunicipalitySelectorChip` recebe a lista de municípios, a seleção e o callback de troca. Ao abrir, oferece busca por nome ou UF. A referência visual discutida mostra um botão verde “Alterar ambiente” junto aos brasões.

## Problema

No código inspecionado, com um município selecionado, o controle compacto exibe apenas “trocar” em tamanho reduzido e sem fundo. Na referência visual, o botão já tem destaque, mas “Alterar ambiente” usa vocabulário interno e deixa pouco claro para o cidadão o que pode consultar ali.

## Objetivo

Dar visibilidade à escolha do local de atendimento e orientar o cidadão com o rótulo “Onde ser atendido”.

## Decisão Técnica Desejada

Reutilizar o seletor existente. Usar “Onde ser atendido” no acionador e “Buscar município” no campo de pesquisa. Adotar como referência o botão verde ao lado dos brasões, no mesmo bloco do cabeçalho, com indicação visual de abertura.

## Escopo Funcional

### Dentro do escopo

- Rótulo, destaque e composição do seletor no cabeçalho público.
- Apresentação da busca e da opção selecionada.

### Fora do escopo inicial

- Filtro de município do painel administrativo.
- Cadastro de municípios, serviços disponíveis, regras de acesso e fluxo de solicitação.

## Requisitos de Frontend

- Exibir o rótulo completo com e sem município selecionado.
- Manter o seletor associado à identidade da prefeitura, com espaço para brasões, nomes longos e ações do cabeçalho em telas estreitas.
- Preservar busca por nome ou UF, estado selecionado, fechamento via Escape e retorno do foco ao botão.
- Garantir nome acessível coerente com o rótulo visível, foco visível e estado expandido identificável.
- Usar inglês em novos identificadores e arquivos de código.

## Requisitos de Backend

A proposta usa a seleção e a lista fornecidas pelo fluxo atual.

## Requisitos de Banco de Dados

A proposta usa o cadastro de municípios existente.

## Requisitos de Segurança e Multi-Tenant

- Listar os municípios disponibilizados pelo fluxo público existente.
- Usar o callback atual para aplicar a seleção e manter a resolução e a validação de tenant existentes.
- Verificar que, após a troca, o cabeçalho e a experiência de atendimento refletem o mesmo município.

## Requisitos de Migração ou Compatibilidade

A alteração visual usa os identificadores e contratos atuais e dispensa migração.

## Requisitos de Testes

### Frontend

- Verificar o rótulo em ambos os estados de seleção, a pesquisa, a troca e a navegação por teclado.
- Conferir o cabeçalho em desktop e mobile, incluindo nomes longos.

### Backend

- Executar as validações de regressão exigidas pelo projeto.

### E2E

- Validar a troca entre dois municípios disponíveis pelo portal público e conferir o contexto exibido após a seleção. Usar a cobertura existente ou uma verificação manual conforme o planejamento.

## Arquivos Provavelmente Afetados

### Frontend

- `src/features/public-home/public-home.tsx`
- `src/features/public-home/public-home-controls.tsx`
- `src/styles.css`

### Backend

A mudança prevista se concentra no cabeçalho público.

### Banco de Dados

A mudança prevista usa o cadastro existente.

## Critérios de Aceite

- O botão público exibe “Onde ser atendido” com e sem município selecionado.
- No desktop, o botão verde fica junto aos brasões no bloco de identidade. No mobile, o rótulo e as ações do cabeçalho permanecem legíveis e acessíveis.
- Ao abrir, o campo “Buscar município” filtra a lista existente e a opção atual é identificável.
- Ao escolher outro município, o seletor fecha e o portal exibe o contexto correspondente.
- O seletor pode ser aberto e fechado pelo teclado, com foco visível e devolvido ao acionador ao fechar.

## Perguntas Para o Planejamento

- Quais estilos e componentes existentes reproduzem o destaque da referência visual?
- Como acomodar o botão no cabeçalho estreito quando ambos os brasões estão presentes?

## Instruções Para a Skill Planejar

- Use esta task como entrada, leia `AGENT.md` e inspecione os arquivos citados.
- Classifique a mudança como `frontend` se a inspeção confirmar o escopo descrito.
- Gere um plano em `.plans/` com etapas pequenas e revisáveis. Considere o fluxo do projeto em `main`.
- Reserve implementação, instalação de dependências e execução de migrations para etapas fora do planejamento.

## Arquivos Considerados

- `AGENT.md` e os três arquivos de frontend listados acima.
