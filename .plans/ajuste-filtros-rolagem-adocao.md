# Plano de implementação — Filtros e rolagem da Adoção

## Origem

- Escopo revisado e aprovado no chat em 07/12/2026.
- Referências: [Revisão da Adoção](revisao-adocao-rolagem-e-processo.md) e [Rolagem das grades e cabeçalho dos filtros](ajuste-rolagem-grades-e-cabecalho-filtros.md).
- Classificação `frontend-only`. A API da galeria já aceita a espécie e devolve lotes por município.

## Resumo

Concentrar os filtros internos de Adoção no painel lateral e pôr o acionador de **Filtros** no fim da barra. Na galeria pública, restaurar a seleção de espécie no formato original e continuar buscando os animais seguintes durante a rolagem.

## Escopo

### Dentro do escopo

- Retirar da barra interna os atalhos **Disponíveis** e **Com interessados**. Usar as opções equivalentes nos grupos **Status** e **Interesse** do painel já existente.
- Manter **Cadastrar animal** à esquerda e **Filtros** como último botão à direita. Ordenação, Grade, Lista e **Limpar filtros**, quando visível, aparecem antes dele.
- Manter a rolagem de resultados nas duas visualizações internas.
- Na galeria, restaurar os botões **Todos**, **Cães** e **Gatos** no estilo anterior, com a seleção atual indicada. Usar o filtro de espécie no pedido à API e reiniciar no primeiro lote ao trocar a espécie ou o município.
- Preservar a busca automática dos lotes seguintes e a opção de tentar novamente quando a consulta falhar.

### Fora do escopo

- Regras de negócio de adoção, interessados, notificações, permissões e configuração municipal.
- Filtros e barras de outras telas, contratos do backend, banco e deploy.

## Leitura de contexto

- `AGENT.md` e os planos de referência acima.
- `src/features/adoption/adoption-view.tsx`, `adoption-filters.ts`, `use-municipal-adoptions.ts` e `adoption-catalog.test.tsx`.
- `src/features/public-home/public-adoptions.tsx`, `use-public-adoptions.ts` e `use-public-adoptions.test.ts`.
- `src/components/filters-toolbar.tsx`, `src/components/filters-drawer.tsx`, `src/api.ts` e a rota pública em `backend/src/routes/adoptions.js`.
- Modelo visual dos botões públicos no commit `92ab569`.

## Impacto por área

- **Frontend.** Barra de ações, opções públicas de espécie, integração com o carregamento existente e testes.
- **Backend e banco.** O ajuste usa a API e o schema atuais e dispensa migration. Migrations não devem ser executadas sem confirmação explícita. O ambiente pode estar apontando para produção.
- **Infra/Deploy.** A publicação segue o fluxo do projeto após implementação e finalização.

## Arquivos provavelmente afetados

- `src/features/adoption/adoption-view.tsx`
- `src/components/filters-toolbar.tsx`
- `src/features/public-home/public-adoptions.tsx`
- `src/features/public-home/use-public-adoptions.ts`
- `src/features/adoption/adoption-catalog.test.tsx`
- `src/features/public-home/use-public-adoptions.test.ts`
- `src/api.ts`, se o ajuste dos parâmetros do cliente for necessário.

## O que será removido

- Os dois atalhos da barra interna e os estados derivados, eventos e imports usados exclusivamente por eles.
- Os seletores públicos de **Espécie**, **Sexo** e **Idade**, além do estado, estilos e referências que forem exclusivos desses seletores.
- A coleção de atalhos do componente compartilhado, caso a revisão confirme que Adoção é seu único consumidor. Preservar o suporte ao atalho **Hoje** dos outros usos.

## Estratégia de implementação

1. Reordenar a barra interna usando os componentes atuais. Retirar os atalhos e usar os grupos **Status** e **Interesse** do painel, com contagens e aplicação imediata. Manter **Filtros** no fim da ordem visual e de teclado.
2. Restaurar o seletor público de espécie com o padrão anterior. Enviar o recorte selecionado para a API em todas as consultas, inclusive as disparadas pela rolagem.
3. Aproveitar o controle existente de cancelamento e reinício por município e espécie. Conferir que as respostas de uma busca anterior ficam fora da lista atual.
4. Atualizar os testes do catálogo e da barra de filtros. Executar as validações do projeto e conferir o layout nos tamanhos de tela usuais.

## Regras de negócio

- **Disponível** continua no grupo **Status** e **Com interessados** no grupo **Interesse**. A seleção inicial e **Limpar filtros** usam o estado padrão atual.
- Na galeria, **Todos** consulta todas as espécies publicadas, **Cães** consulta caninos e **Gatos** consulta felinos.
- A lista e a grade internas exibem os resultados por rolagem. Na galeria, a paginação da API ocorre nos bastidores, acionada automaticamente ao chegar ao fim.

## Regras multi-tenant e segurança

- Consultar os lotes da galeria com o município ativo. A troca de município reinicia a busca e descarta respostas pendentes da seleção anterior.
- Reusar a visibilidade pública e as permissões existentes para os controles internos.

## Validações e testes

- **Painel interno.** Confirmar atalhos ausentes da barra, opções presentes nos grupos existentes e **Filtros** por último mesmo quando **Limpar filtros** aparece. Conferir Grade e Lista com lista longa.
- **Galeria.** Confirmar os três botões, o estado selecionado, a busca por espécie em todos os lotes, o carregamento durante a rolagem e a nova tentativa em caso de falha.
- **Trocas de recorte.** Simular resposta atrasada ao trocar a espécie ou o município. Confirmar reinício no primeiro lote e ausência de duplicatas.
- **Volume e layout.** Conferir catálogos vazios, com 30 e com mais de 100 animais e a disposição dos controles em desktop e celular.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
git diff --check
```

## Riscos e pontos de atenção

- Filtrar só os animais já carregados omite resultados. O recorte por espécie deve ser aplicado na consulta ao catálogo.
- O componente de filtros é compartilhado. A ordem nova pertence à barra de Adoção.

## Perguntas em aberto

Nenhuma.

## Critérios de aceite

- A barra interna termina em **Filtros** e as opções de disponibilidade e interesse são operáveis no painel.
- Grade e Lista exibem os registros por rolagem.
- A galeria pública mostra **Todos**, **Cães** e **Gatos** no formato original e carrega automaticamente os lotes da seleção ativa.
- Trocar espécie ou município traz os resultados correspondentes desde o primeiro lote.

## Observações para a skill `implementar`

- Seguir este plano e `AGENT.md`.
- Reusar os controles e a lógica de rolagem do projeto. Remover o código substituído.
