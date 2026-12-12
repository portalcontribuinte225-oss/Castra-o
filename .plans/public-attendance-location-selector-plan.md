# Plano de implementação — Onde ser atendido

## Origem

- Especificação: `.plans/public-attendance-location-selector.md`
- Data: 2026-12-12
- Classificação: `frontend-only`

## Resumo

Destacar o seletor do portal público com um botão verde “Onde ser atendido” e manter a busca de municípios no controle existente.

## Escopo

### Dentro do escopo

Botão público, composição junto aos brasões, adaptação a telas estreitas, rótulo da busca e interação por teclado.

### Fora do escopo

Painel administrativo, cadastro de municípios, permissões e regras de atendimento.

## Leitura de contexto

- `AGENT.md`
- `.plans/public-attendance-location-selector.md`
- `src/features/public-home/public-home.tsx`
- `src/features/public-home/public-home-controls.tsx`
- `src/styles.css`
- `src/App.tsx`, na integração com `PublicHome`.

## Impacto por área

### Frontend

Atualizar o acionador e o layout do cabeçalho. Reutilizar a lista, o filtro e o callback do seletor.

### Backend

O fluxo usa os contratos existentes.

### Banco de dados

A alteração dispensa migração. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/public-home/public-home.tsx`
- `src/features/public-home/public-home-controls.tsx`
- `src/styles.css`

## O que será removido

- A variante `compact`, sua passagem no cabeçalho e o ramo que exibe somente “trocar”.
- O nome acessível específico do ramo compacto, substituído pelo texto visível do botão.
- As declarações do acionador antigo que o deixam pequeno e transparente no cabeçalho público.

## Estratégia de implementação

1. Usar um único botão verde com o texto “Onde ser atendido” e uma seta de abertura nos estados com e sem seleção. Posicioná-lo ao lado dos brasões no desktop e permitir a quebra para uma segunda linha dentro do bloco em telas estreitas.
2. Exibir “Buscar município” no campo existente. Preservar filtro por nome ou UF, indicação da opção atual, foco inicial na busca e retorno ao acionador ao fechar.
3. Verificar a troca entre dois municípios e conferir o cabeçalho e os serviços correspondentes. Cobrir teclado, nomes longos e telas com os dois brasões. Executar os checks do projeto.

## Regras de negócio identificadas

A escolha do município usa as opções públicas existentes. O botão mantém o mesmo texto independentemente da opção atual.

## Regras multi-tenant e segurança

Usar a lista e o callback fornecidos ao portal. Manter a resolução existente de município e conferir que a identidade visual e os serviços correspondem ao mesmo município após a troca.

## Validações necessárias

Conferir pesquisa por nome e UF, lista vazia após filtro, estado selecionado, abertura e fechamento pelo teclado e foco após fechar.

## Testes necessários

### Frontend

Verificar o rótulo com e sem seleção, pesquisa, troca de município e interação por teclado.

### Backend

Executar a regressão exigida pelo projeto.

### Conferência manual

Conferir a composição em desktop e mobile com nomes longos e dois brasões. Selecionar outro município e verificar cabeçalho e serviços.

## Comandos de validação

```text
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

O botão mais largo pode disputar espaço com nomes longos e com o menu no celular. A troca precisa preservar a correspondência entre município selecionado, cabeçalho e serviços.

## Perguntas em aberto

Nenhuma decisão bloqueia a implementação. O botão pode ocupar uma segunda linha quando faltar espaço no cabeçalho.

## Critérios de aceite

- O botão público verde exibe “Onde ser atendido” com e sem seleção.
- No desktop, fica ao lado dos brasões. No mobile, o texto e as ações do cabeçalho permanecem legíveis e acessíveis.
- A abertura mostra o campo “Buscar município”, com filtro por nome ou UF e indicação da opção atual.
- A seleção fecha o controle e atualiza o contexto do portal.
- O controle oferece foco visível, fechamento por Escape e retorno do foco ao botão.

## Observações para a skill implementar

Seguir `AGENT.md`, usar os componentes e estilos existentes e remover os itens substituídos. Usar inglês em novos identificadores técnicos.
