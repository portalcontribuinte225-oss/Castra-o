# Plano de implementação dos cards da home, do credenciamento e da agenda pública

## Origem

- Especificação consolidada no chat, com aprovação pela opção 1 da skill `planejar`.
- Ajuste do seletor de mês da etapa **Agenda** solicitado no chat após a aprovação.
- Data do planejamento em 28/11/2026.
- Classificação `frontend + backend + database`.

## Resumo

A home terá dois cards clicáveis no banner principal, com os totais reais de adoções e procedimentos do município. O credenciamento começa pela escolha entre ONG e protetor de animais, com duas seções no formulário e campos próprios de CPF e CNPJ no envio e no detalhe interno. A etapa **Agenda** da solicitação pública ganhará um seletor de meses em coluna e mais largura para o calendário.

## Escopo

- Home pública. Integrar os atalhos de adoção e procedimento ao banner e apresentar os totais do município selecionado.
- Credenciamento público. Organizar o formulário em **Dados** e **Endereço** de acordo com o tipo escolhido.
- Credenciamento interno. Gravar os documentos em campos distintos e apresentá-los no modal de análise.
- Agenda da solicitação pública. Compactar a coluna de seleção de mês para ampliar a grade de dias.

## Leitura de contexto

- `AGENT.md`, `.claude/skills/planejar/SKILL.md` e decisões aprovadas no chat.
- `src/features/public-home/hero-card.tsx`, `src/features/public-home/public-metrics.tsx`, `src/App.tsx` e `src/api.ts`.
- `backend/src/routes/municipalities.js`, `backend/src/repositories/municipality-identity.js`, `shared/adoption-contract.js` e `shared/request-procedure-contract.js`.
- Formulário de credenciamento, contratos de endereço e situação, rota de envio e revisão, normalização em `App.tsx` e modal interno.
- `src/features/schedule-picker/public-schedule-picker.tsx` e as regras da agenda pública em `src/styles.css`.
- [Documentação técnica da Receita Federal para o CNPJ alfanumérico](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj).

## Impacto por área

### Frontend

- Usar na variante inicial de `HeroCard` dois cards inteiramente clicáveis com ícone, rótulo da ação, seta e total quando disponível. Usar a mesma altura em duas colunas no desktop e empilhar em largura inteira no celular.
- **Ver animais para adoção** reutiliza o deslocamento para o carrossel público. **Solicitar procedimento** abre o formulário pelo fluxo atual.
- Buscar os totais da home a partir do município selecionado. Descartar respostas de seleções anteriores. Mostrar `0` apenas quando confirmado pela API e manter os atalhos disponíveis durante o carregamento ou falha.
- Iniciar a escolha de **ONG** e **Protetor de animais** com as duas opções desmarcadas. Após a escolha, renderizar as duas seções abaixo e permitir o envio conforme a validação.
- Em **Dados**, mostrar para ONG nome da organização, CNPJ, nome do responsável, CPF, e-mail e telefone. Para protetor, mostrar nome completo, CPF, e-mail e telefone. Ao alternar, reaproveitar os campos comuns e enviar dados da organização somente para ONG.
- Em **Endereço**, reutilizar `AddressFields`, a busca de CEP e os bairros do município para CEP, endereço, número, bairro, cidade e UF.
- Normalizar CPF e CNPJ recebidos pela tela interna e apresentar os dois com seus próprios rótulos no detalhe do credenciamento. O CNPJ aparece para ONG. O CPF identifica a pessoa responsável em ambos.
- Na etapa **Agenda** da solicitação pública, listar os meses um abaixo do outro ao abrir o seletor e destacar o mês ativo. Em telas largas, pôr o seletor numa coluna compacta à esquerda e atribuir ao calendário o espaço restante. Em telas estreitas, posicionar o seletor acima da grade para aproveitar a largura disponível.

### Backend

- Adicionar a consulta pública `GET /api/municipalities/:id/public-metrics` na rota de municípios. Validar o município ativo com o padrão de `assertActiveMunicipality` e responder com dois totais inteiros, de adoções e procedimentos.
- Contar registros de adoção marcados como adotados pelo contrato existente. Usar o resolvedor de procedimentos do projeto e contar os itens com `ProcedureStatus.DONE` por animal. Um pedido com vacinação e microchipagem realizadas contribui com dois. Um procedimento realizado vale mesmo quando outro item do pedido ainda está aberto.
- Usar consultas parametrizadas com recorte pelo `municipality_id`, buscando apenas os campos necessários ao cálculo. A resposta pública contém os totais agregados.
- Adaptar `POST /api/access-requests` à escolha explícita de tipo e a `responsible_cpf` e `organization_cnpj`. Validar os documentos de forma independente antes de gravar. Associar o CNPJ e o nome da organização ao tipo ONG. Reutilizar o mapeamento de tipo, setor e perfil na criação de conta.
- Responder ao envio público com os dados da confirmação. Entregar os documentos na leitura do credenciamento para o pessoal autorizado pelo fluxo interno.

### Banco de dados

- Preparar uma migration incremental em `backend/src/db/sql/` para adicionar as colunas opcionais de texto `responsible_cpf` e `organization_cnpj` em `access_requests`.
- Preservar os valores já gravados em `document`, que também aceitava matrícula. Os novos envios gravam cada documento na sua própria coluna.
- Usar as tabelas e índices por município existentes na consulta dos totais.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e deploy

- A publicação da API que grava os campos novos depende da aplicação autorizada da migration no banco do ambiente de destino.

## Arquivos provavelmente afetados

- `src/features/public-home/hero-card.tsx`, componente e testes dos indicadores da home, e `src/api.ts`.
- Trechos da home, consulta e normalização de credenciamento em `src/App.tsx`.
- Estilos públicos da etapa Agenda em `src/styles.css` e marcação do seletor em `src/features/schedule-picker/public-schedule-picker.tsx`, conforme a necessidade do ajuste.
- `src/features/access-request/public-access-request-form.tsx`, `src/features/access-requests/access-requests-view.tsx` e testes correspondentes.
- `backend/src/routes/municipalities.js`, serviço ou repositório da consulta de totais e testes de isolamento.
- `backend/src/routes/accessRequests.js`, contrato e validadores de documentos, testes de credenciamento e novo SQL em `backend/src/db/sql/`.

## O que será removido

- Chamada avulsa de `PublicMetrics` abaixo do banner, container antigo dos indicadores e valores fixos `0`. Limpar imports e o modo compacto de `Metric` se ele ficar sem uso.
- Botões de adoção e castração substituídos pelos cards na variante inicial do banner.
- Inicialização ou fallback que escolhia ONG, título de seção **Responsável**, bloco separado **Contato** e campo de formulário misto **CPF / CNPJ / matrícula**.
- Envio do campo misto e suas máscaras e validações combinadas que perderem todos os usos.
- Proporção de um terço para os controles no calendário público. Substituir a grade horizontal e a largura mínima de 300 px do menu de meses no escopo da solicitação pública.

## Estratégia de implementação

1. Implementar e testar os totais por município com as fontes de adoção e de status por procedimento.
2. Integrar a API à home e transformar os dois indicadores em ações do banner. Conferir os dois destinos e os estados de carregamento, falha, zero e troca de município.
3. Preparar o SQL incremental e ligar os campos próprios ao envio, à gravação e à normalização de dados do credenciamento.
4. Reorganizar o formulário em duas seções e mostrar os documentos no modal interno. Conferir a aprovação e o indeferimento de pedidos dos dois tipos.
5. Ajustar a etapa Agenda pública. Conferir o menu vertical, o espaço da grade e a escolha de mês e dia em tela larga e estreita.
6. Executar as validações do projeto e revisar os critérios de aceite.

## Regras de negócio

- Os totais são acumulados por município. A unidade de contagem de procedimentos é o serviço realizado em cada animal.
- A escolha do tipo, o nome do responsável e o e-mail são obrigatórios. CPF, CNPJ e telefone são validados quando preenchidos. O endereço segue a validação atual.
- O CPF pertence à pessoa responsável. O CNPJ pertence à organização e é aplicável a ONG.
- A validação de CNPJ aceita os formatos numérico e alfanumérico com dígitos verificadores conforme a Receita Federal.

## Regras multi-tenant e segurança

- A consulta pública resolve um município ativo e filtra cada contagem pelo mesmo identificador no servidor.
- O envio de credenciamento valida o município antes da gravação. A consulta dos documentos segue o escopo por município e os papéis internos do credenciamento.
- Preservar a resposta de confirmação enxuta no envio público. Concentrar CPF e CNPJ no detalhamento interno e manter os avisos focados no resultado do credenciamento.

## Validações necessárias

- Conferir tipo de solicitante e vínculo de campos exclusivos de ONG nos dois lados.
- Validar formato e dígitos verificadores dos documentos quando fornecidos. Gravar CPF normalizado e CNPJ normalizado em maiúsculas, preservando zeros à esquerda.
- Reutilizar as validações de e-mail, telefone e endereço, com a indicação de erro no campo correspondente.
- Diferenciar município inválido ou inativo, indisponibilidade da consulta e total confirmado de zero.

## Testes necessários

### Frontend

- Cobrir os dois destinos dos cards, os totais quando disponíveis e a troca de município com resposta atrasada.
- Cobrir a escolha inicial desmarcada, as duas seções, os campos de ONG e protetor, a troca de tipo e o payload por opção.
- Conferir CPF formatado e CNPJ numérico ou alfanumérico no modal interno e atualizar os testes que esperavam o bloco **Contato** e o documento misto.

### Backend

- Cobrir totais de dois municípios, ausência de registros e município inválido ou inativo.
- Cobrir vários serviços no mesmo pedido, item realizado em pedido com outros pendentes e contagem restrita aos serviços realizados.
- Cobrir persistência separada, validações de CPF e CNPJ opcionais quando preenchidos, confirmação pública e leitura autorizada dos dados cadastrais. Conferir aprovação e indeferimento com os novos campos.

### Conferência manual

- Conferir o alinhamento dos cards no desktop e o toque no card inteiro no celular.
- Escolher cada tipo de credenciamento e conferir a ordem das seções, a validação e a apresentação dos documentos no modal da equipe.
- Abrir o seletor de meses na agenda pública. Conferir o empilhamento dos meses, o destaque do mês atual e a largura da grade. Trocar de mês, escolher um dia com vaga e avançar para **Documentos**. Repetir em largura de celular para conferir as sete colunas sem rolagem horizontal.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Uma consulta que apenas conta pedidos encerrados distorce o total de procedimentos com vários animais ou serviços. Conferir o estado de cada procedimento.
- Uma resposta atrasada pode exibir números de outro município após a troca. Vincular os resultados à seleção que os originou.
- O campo antigo pode conter CPF, CNPJ ou matrícula. Preservar os valores de origem na migration e gravar os novos em campos separados.
- A mudança de schema deve estar aplicada no ambiente correto antes da publicação da escrita dos novos campos.

## Perguntas em aberto

A aprovação confirma a obrigatoriedade do tipo, nome do responsável e e-mail. CPF e CNPJ são opcionais, com validação ao preencher.

## Critérios de aceite

- A home exibe dois cards integrados ao banner com as ações aprovadas e os totais do município selecionado.
- O formulário inicia sem marcação de tipo e, após a escolha, apresenta **Dados** e **Endereço**, com e-mail e telefone junto dos dados do responsável.
- A ONG informa os dados da organização e da pessoa responsável em campos distintos. O protetor informa os dados da pessoa responsável.
- A API grava e valida CPF e CNPJ separadamente, e o modal interno permite conferi-los de acordo com o tipo.
- Na etapa **Agenda** pública, os meses aparecem em lista vertical e a grade de dias ganha largura no desktop e ocupa a largura disponível no celular.
- As verificações de typecheck, testes do frontend e backend e build passam.

## Observações para a skill implementar

- Usar este plano aprovado e seguir `AGENT.md`.
- A execução da migration exige confirmação explícita.
- Deletar os elementos descritos em **O que será removido** e atualizar os testes associados.
