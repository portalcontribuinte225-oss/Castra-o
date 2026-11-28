# Plano de implementação — Acompanhamento por protocolo e Minha área

## Origem

- Especificação aprovada na conversa sobre consulta pública por protocolo e acesso do tutor.
- Data do planejamento: 28/11/2026.
- Classificação: fullstack. A página pública recebe um formulário e uma linha do tempo. O backend fornece uma resposta pública com campos autorizados a partir do schema existente.

## Resumo

**Acompanhar solicitação** consulta a situação e as movimentações de um pedido de procedimento pelo protocolo no município selecionado. A consulta funciona sem conta, código ou adesão aos avisos. **Acessar minha área** abre o login de tutor existente. Os dados do tutor, os animais, a busca por microchip e os documentos autorizados ficam na área logada.

## Escopo

### Dentro do escopo

- Consulta pública de procedimentos, inclusive registrados no balcão e pedidos de animais sem tutor.
- Linha do tempo pública com a apresentação visual do histórico do modal de procedimento.
- Entrada na Minha área com CPF e senha. Primeiro acesso e recuperação usam os fluxos de código atuais.
- Atalho no comprovante com protocolo preenchido e ajuste da mensagem de solicitação registrada que já contém link.
- Download do requerimento na área logada para quem tem acesso autorizado ao pedido.

### Fora do escopo

- Consulta pública de denúncias, óbito, troca de tutor e registros sigilosos.
- Chat interno, mudanças na sessão do tutor, novos provedores e alterações de schema.
- Ampliação das permissões para editar cadastros, animais ou solicitações.

## Leitura de contexto

- `AGENT.md` orienta a arquitetura, o isolamento municipal e as validações.
- `src/features/request-access/` combina hoje a consulta por CPF e código, a lista de pedidos e a criação da senha.
- `src/features/tutor-access/` implementa login, recuperação, sessão e área do tutor.
- `src/features/process-modal/process-history-tab.tsx` reúne o componente visual da linha do tempo e o carregamento do histórico interno.
- `backend/src/routes/request-access.js`, `backend/src/services/request-access/` e `backend/src/repositories/request-access.js` sustentam a confirmação por código e a criação da senha.
- `backend/src/repositories/request-history.js`, `backend/src/services/request-history.js` e as ações de procedimento fornecem as datas, os estados e as movimentações existentes.

## Impacto por área

### Frontend

- Trocar a entrada de **Acompanhar solicitação** por um campo **Número do protocolo** e a ação **Consultar**. Mostrar a prefeitura selecionada. Aceitar colagem do número conforme aparece no comprovante, inclusive com `#` inicial.
- Tratar carregamento, consulta indisponível, protocolo inválido e indisponibilidade do serviço. Manter o protocolo para correção ou nova tentativa. Limpar o resultado ao mudar o município ou iniciar outra consulta e ignorar respostas de consultas anteriores.
- Mostrar situação atual e reaproveitar o componente visual da linha do tempo. Apresentar apenas o dia de cada movimentação, com a data interpretada no fuso usado pelo sistema.
- Oferecer **Acessar minha área** na tela de acompanhamento. Abrir o login de tutor com CPF e senha e permitir iniciar **Primeiro acesso** ou **Esqueci minha senha** pelo fluxo correspondente.
- No comprovante, **Acompanhar pedido** abre a consulta com o protocolo preenchido. Na área logada, reaproveitar o gerador e a ação de download do requerimento para os pedidos autorizados.

### Backend

- Criar uma operação pública de leitura no módulo de acompanhamento, proposta como `GET /api/request-access/status`, com município e protocolo. Usar validação e limite de consultas no servidor. A operação consulta um único registro e devolve apenas **protocolo**, **situação** e **movimentações públicas**.
- Buscar pelo protocolo normalizado e pelo município ativo. Exigir pedido de procedimento elegível e excluir registros sigilosos. Tratar protocolo inexistente, registro fora do escopo ou município incompatível como indisponíveis, sem devolver detalhes sobre o registro.
- Montar a linha do tempo por uma projeção própria. Usar datas confiáveis e rótulos fixos do sistema para **Pedido recebido**, **Agendamento confirmado**, **Data alterada**, **Concluído** e **Encerrado**. Distinguir o evento de alteração de data da confirmação do agendamento. Quando faltar data confiável para uma movimentação, mostrar a situação atual sem atribuir uma data.
- Manter a verificação por CPF e código para criar a senha. Após validar o código, devolver somente o necessário para seguir à criação da senha ou ao login da conta existente. Preservar a validação de conta e vínculo na criação da senha.
- Atualizar o texto da mensagem de solicitação registrada que já contém link. Usar a consulta pública municipal como destino e manter a preferência original de avisos.

### Banco de dados

A busca usa o índice de protocolo por município de `requests`. A projeção usa a situação e os eventos já gravados em `requests.history`. O trabalho previsto é de leitura, sem alteração de schema.

> **Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.**

### Infraestrutura e publicação

A consulta pública usa a API existente e independe de envio de código, templates ou cota de mensagens. O login, o primeiro acesso e a recuperação usam a infraestrutura atual.

## Arquivos provavelmente afetados

- `src/App.tsx`, `src/api.ts` e `src/features/request-access/` para navegação, consulta e primeiro acesso.
- `src/features/request-requester/request-done-card.tsx` e componentes de requerimento para comprovante e download.
- `src/features/process-modal/process-history-tab.tsx` e `src/features/tutor-access/` para a linha do tempo e a entrada do tutor.
- `backend/src/routes/request-access.js`, serviços e repositórios de acompanhamento e histórico e contratos compartilhados em `shared/`.
- `backend/src/services/notify-request-registered.js`, `backend/src/services/notifications/notification-message.js` e `docs/tutor-access.md`.

## O que será removido

- A consulta por CPF como formulário principal de **Acompanhar solicitação** e a instrução **Use o botão Entrar**.
- A lista de pedidos, o download e o card de resultados da etapa de confirmação do código. Mover o download para a área logada antes de retirar o componente antigo.
- A chamada de frontend que carrega essa lista e a resposta de detalhes do endpoint `GET /api/request-access/request`. Remover a rota, a projeção e os tipos que ficarem sem consumidores depois de ligar a confirmação do código ao primeiro acesso.
- Textos do aviso registrado que orientam a baixar o requerimento ou criar senha pelo link da consulta pública.

## Estratégia de implementação

1. Definir o contrato público e os eventos autorizados. Implementar a leitura indexada por município e protocolo, com validação e limite de consultas.
2. Implementar o formulário e o resultado público. Reaproveitar o componente de linha do tempo e manter separada a leitura do histórico interno.
3. Conectar **Acessar minha área**, **Primeiro acesso** e recuperação aos fluxos existentes. Mover o download autorizado para a área logada.
4. Ligar o comprovante e o aviso registrado ao acompanhamento por protocolo. Retirar o fluxo de consulta por CPF substituído e atualizar a documentação.
5. Rodar os testes e revisar o que a API efetivamente devolve, além do que a tela renderiza.

## Regras de negócio

- O protocolo identifica um pedido no município selecionado. A consulta pública é limitada à situação e a movimentações de procedimento publicáveis.
- Pedidos de procedimento com ou sem tutor podem ser consultados, inclusive quando o solicitante recusou avisos.
- O código confirma o primeiro acesso ou a recuperação na Minha área. A entrada habitual do tutor usa CPF e senha.
- A Minha área continua sendo o caminho para os registros e downloads que a sessão do tutor autoriza.

## Regras multi-tenant e segurança

- Restringir a consulta ao município ativo e ao protocolo exato. Usar parâmetros SQL e a resposta pública com lista explícita de campos. O índice já considera o par município e protocolo.
- Omitir CPF, nome, contatos, microchip, dados dos animais, data e local do atendimento, anexos, motivos, notas, atores e histórico bruto da resposta pública.
- Usar estados e eventos autorizados para a projeção. Uma anotação livre ou o envio de um aviso não cria uma movimentação pública. Usar a data do evento para o dia da movimentação.
- O protocolo é sequencial. O limite de consultas reduz tentativas em volume e a resposta mínima limita o que pode ser visto com o número.
- Manter os downloads sujeitos ao vínculo de acesso do tutor. A consulta pública e sua resposta não emitem credenciais nem enviam mensagens.

## Validações necessárias

- Validar formato e tamanho do protocolo, preservando número e ano. Normalizar espaços externos e `#` antes da consulta.
- Validar o município ativo e a elegibilidade do pedido no servidor. Retornar erro genérico para protocolo indisponível e tratamento específico para limite de consultas.
- Validar situação, tipo de evento e data antes de construir a linha do tempo. Usar a situação atual quando faltar histórico com data confiável.

## Testes necessários

### Frontend

- Consultar com protocolo copiado do comprovante, ver situação e linha do tempo, corrigir protocolo e trocar município.
- Abrir a consulta pelo comprovante e pelo link do aviso. Confirmar que a consulta funciona sem conta, código e aceite de avisos.
- Abrir login de tutor, primeiro acesso e recuperação a partir do acompanhamento. Verificar o download autorizado na Minha área.

### Backend

- Mesmo protocolo em municípios diferentes, município inativo, protocolo inválido, inexistente e limite de consultas.
- Pedido de procedimento sem tutor, pedido de balcão e exclusão de denúncias, óbito, troca de tutor e registros sigilosos.
- Validar resposta exata com registro que contém notas privadas, atores, contatos, microchip e anexos. Cobrir reagendamento, encerramento e histórico incompleto.
- Exercitar código válido e inválido, conta existente e criação de senha pelo fluxo preservado. Confirmar que o código de primeiro acesso não entrega a lista detalhada.

### Conferência manual

Conferir em tela estreita o campo de protocolo, o atalho do comprovante, a linha do tempo e o retorno da Minha área. Validar o login usual e o acesso ao requerimento autorizado.

## Comandos de validação da implementação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- O mesmo protocolo pode existir em municípios diferentes. A seleção da prefeitura precisa ficar clara e a consulta precisa usar esse vínculo.
- O histórico interno inclui dados que não pertencem à visualização pública. O servidor precisa montar a resposta a partir de campos autorizados.
- A primeira ativação usa parte do fluxo de consulta por CPF que será substituído. A implementação deve ligar o novo ponto de entrada e preservar a criação de senha antes de remover a leitura antiga.

## Perguntas em aberto

O escopo aprovado inclui consulta pública de **procedimentos**, inclusive no balcão e de animais sem tutor. Chat interno e os demais tipos de pedido ficam fora deste recorte.

## Critérios de aceite

- A pessoa encontra um pedido elegível pelo protocolo e pelo município, sem autenticação e independentemente dos avisos.
- A tela pública mostra a situação e as movimentações autorizadas, usando a apresentação visual do modal interno.
- **Acessar minha área** abre o login do tutor e mantém primeiro acesso, recuperação, dados e documentos autorizados disponíveis pelos caminhos previstos.
- O comprovante abre a consulta com protocolo preenchido. O aviso registrado que já contém link orienta a pessoa a acompanhar pelo protocolo.
- A verificação no backend confirma que atributos privados, registros sigilosos e pedidos de outro município ficam fora da resposta pública.

## Observações para a skill `implementar`

Seguir `AGENT.md`, reutilizar os componentes e serviços indicados e retirar os itens listados na seção de remoção. Usar fixtures e transportes simulados para os testes.
