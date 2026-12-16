# Plano de Implementação: Central de Atendimento — horários, mensagens automáticas e inatividade

## Origem

- Especificação aprovada em conversa em 16/12/2026, incluindo a imagem com 12 mensagens automáticas e oito controles de inatividade.
- Data do planejamento — 2026-12-16.
- Classificação — `frontend + backend + database`.
- Referência anterior — [Central de atendimento nas Configurações](central-atendimento-configuracoes.md). Este plano complementa a primeira rodada já implementada e atualiza o escopo da segunda. Em caso de divergência sobre horários, mensagens ou encerramento automático, prevalecem as decisões deste plano.

---

## Resumo

Expandir **Configurações → Central de Atendimento** para quatro abas por município, preservando o menu, os setores, as etiquetas e as permissões existentes. A prefeitura poderá configurar o expediente, personalizar 12 mensagens e definir quando encerrar um atendimento que aguarda resposta do cidadão.

A equipe indicará explicitamente quando começar a espera. O sistema calculará o tempo, enviará o aviso configurado e verificará se ainda pode encerrar o ticket. A janela de atendimento do WhatsApp continuará independente desse prazo.

---

## Escopo

### Dentro do escopo

#### 1. Menu

- Manter cadastro, edição, exclusão, ordenação, direcionamento para setor ou Triagem, etiquetas automáticas e validações atuais.
- Preservar as opções fixas **Solicitar procedimento** e **Falar com atendente**, a integração com o formulário ou portal e o comportamento do START.
- Permitir personalizar a apresentação usando a mesma configuração de **Boas-vindas** da aba Mensagens automáticas. Evitar dois textos independentes ou dois envios para a mesma saudação.

#### 2. Horários

- Ativar ou desativar o controle de expediente.
- Configurar os dias de funcionamento, o início, o término e o intervalo de almoço por dia, com opção de replicar horários.
- Cadastrar manualmente feriados e períodos de recesso por município.
- Permitir ou impedir a entrada na fila fora do expediente. O padrão será permitir.
- Usar o fuso do município, com `America/Sao_Paulo` como padrão.
- Preservar o autoatendimento e os tickets já abertos fora do expediente. Aplicar a restrição de entrada apenas à abertura de atendimento humano.
- Distinguir intervalo, feriado ou recesso e demais períodos fora do expediente para escolher o aviso correspondente. Evitar confirmações incompatíveis com a disponibilidade real da equipe.

#### 3. Mensagens automáticas

Exibir uma lista com as colunas **Mensagem**, **Ativar** e **Personalizar**. Cada linha terá controle próprio e ação de edição.

| Mensagem | Momento de uso |
|---|---|
| Boas-vindas | Apresentação do menu |
| Abertura de protocolo | Criação de um novo protocolo de atendimento |
| Entrada na fila | Entrada efetiva em espera por atendimento |
| Início do atendimento | Atendente assume a conversa |
| Transferência de setor | Mudança de setor |
| Fora do expediente | Contato fora do horário regular |
| Intervalo | Contato durante o intervalo configurado |
| Feriado e recesso | Contato em data ou período cadastrado |
| Aviso de inatividade | Aproximação do prazo de encerramento |
| Encerramento automático | Ticket encerrado por falta de resposta |
| Encerramento manual | Ticket encerrado pela equipe |
| Serviço indisponível | Indisponibilidade do serviço |

O editor deverá oferecer texto personalizado, contador de caracteres, inserção de variáveis, modelo aprovado pela Meta quando aplicável, pré-visualização, restauração do texto padrão, salvar e cancelar. Usar dados fictícios na prévia. Reutilizar o catálogo e os vínculos da integração do WhatsApp.

| Variável | Conteúdo |
|---|---|
| `{{nome}}` | Nome do cidadão |
| `{{municipio}}` | Nome do município |
| `{{protocolo}}` | Protocolo do atendimento |
| `{{atendente}}` | Nome do atendente |
| `{{setor}}` | Setor responsável |
| `{{horario}}` | Horário de funcionamento |
| `{{retorno}}` | Próximo expediente |
| `{{tempo}}` | Tempo restante para encerramento |

Oferecer e aceitar somente as variáveis disponíveis para cada evento. Preservar o conteúdo e os envios atuais como padrão de compatibilidade. Novos disparos dependem de ativação pela prefeitura.

#### 4. Inatividade

| Configuração | Valor sugerido na configuração |
|---|---|
| Encerramento automático | Ativado |
| Tempo de inatividade | 4 horas |
| Enviar aviso prévio | Sim |
| Antecedência do aviso | 30 minutos |
| Considerar somente horas úteis | Sim |
| Desconsiderar feriados | Sim |
| Permitir pausar timeout | Sim |
| Enviar mensagem de encerramento | Sim |

Os valores sugeridos orientam a configuração. Para municípios existentes ou sem configuração, manter o encerramento automático desligado até a ativação explícita. Não aplicar um prazo retroativo aos tickets já abertos.

Os controles de aviso prévio e mensagem de encerramento automático deverão refletir os mesmos valores nas abas **Inatividade** e **Mensagens automáticas**. O aviso de encerramento manual permanece independente.

### Fora do escopo

- Aba Geral, auditoria adicional, dashboards, relatórios, pesquisas de satisfação, distribuição automática, metas e SLA.
- Novas configurações de permissões, alterações nas credenciais, na ativação do START ou na configuração técnica do formulário.
- Mudanças de infraestrutura, CI/CD, deploy ou variáveis de ambiente.

---

## Leitura de contexto

- `AGENT.md`, especificação da conversa, imagem e `.plans/central-atendimento-configuracoes.md`.
- `shared/attendance-settings-contract.js`, `shared/config-permission-contract.js`, `shared/whatsapp-attendance-contract.js` e `shared/whatsapp-templates-contract.js`.
- `src/features/workspace/workspace-settings.tsx`, `src/features/attendance-settings/`, `src/features/whatsapp-attendance/`, `src/components/ui.tsx` e `src/api.ts`.
- `backend/src/routes/attendance-settings.js`, `backend/src/services/attendance-settings/attendance-menu.js` e `backend/src/services/whatsapp-active-templates.js`.
- Serviços de entrada e envio em `backend/src/services/whatsapp-start/`, `whatsapp-webhook/` e `whatsapp-attendance/`.
- Repositórios de atendimentos e mensagens, SQLs existentes de atendimentos e START, inicialização dos serviços periódicos em `backend/src/server.js`.
- [Política de mensagens do WhatsApp Business](https://business.whatsapp.com/policy).

---

## Impacto por área

### Frontend

- Renomear **Menu da Central** para **Central de Atendimento** e apresentar as quatro abas na ordem aprovada. Reutilizar a tela de Menu, os componentes de configuração e o padrão visual do projeto.
- Implementar formulários e hooks com estados de seleção de município, carregamento, ausência de registros, erro, nova tentativa e salvamento. Descartar respostas atrasadas de outro município.
- Incluir a situação **Aguardando cidadão** nas visualizações, filtros e contagens pertinentes da Central. Disponibilizar ações de iniciar espera, pausar e retomar de acordo com a configuração e as permissões do ator.

### Backend

Ampliar a API existente, mantendo autenticação e autorização. Salvar por seção com atualização transacional de `attendance_settings`, preservando as demais seções.

| Método | Endpoint | Responsabilidade |
|---|---|---|
| GET | `/api/attendance-settings` | Carregar configurações, padrões e setores do município |
| PUT | `/api/attendance-settings/menu` | Manter edição do menu |
| PUT | `/api/attendance-settings/hours` | Salvar expediente, intervalos, feriados, recessos e entrada na fila |
| PUT | `/api/attendance-settings/messages` | Salvar ativações, textos e referências aos modelos compatíveis |
| PUT | `/api/attendance-settings/inactivity` | Salvar regras de prazo, aviso, pausa e encerramento |

- Estender as ações de atendimento existentes para controlar espera e pausa. Preservar o responsável e o protocolo ao entrar e sair da espera.
- Separar o cálculo do expediente, a renderização de mensagens, a validação de envio e o processamento da inatividade em serviços testáveis.
- Integrar as automações aos eventos existentes sem duplicar o envio do START ou o aviso de encerramento. Reutilizar os mecanismos de modelos, cotas e transporte.
- Manter relatórios e PDFs sem alterações.

### Banco de dados

Reutilizar a chave municipal `attendance_settings` na tabela de configurações, com as seções `menu`, `hours`, `messages` e `inactivity`. Configurações antigas contendo apenas o menu devem permanecer válidas.

Prever migration nova para suportar **Aguardando cidadão**, início do ciclo de espera, controle de pausa e retomada, aviso já processado, automações pendentes e índices para selecionar lotes vencidos. Revisar as restrições de status e os tipos de envio existentes. Preservar a unicidade de atendimento aberto por município e telefone.

A fila do START limita os registros por mensagem de origem. Eventos de atendimento podem ocorrer sem mensagem de origem ou coexistir no mesmo ciclo. Garantir identificação por município, atendimento, evento e ocorrência, sem depender apenas dessa fila. Não editar migrations aplicadas, apagar históricos ou reprocessar atendimentos antigos.

**Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.**

### Infra/Deploy

Usar o padrão de processamento periódico já existente no backend, a cada cinco minutos, com lotes limitados e proteção contra execuções concorrentes. O processamento deve funcionar com o navegador fechado. Não criar um serviço de infraestrutura adicional. Considerar que o servidor executa migrations no boot.

---

## Arquivos provavelmente afetados

- `shared/attendance-settings-contract.js`, `shared/config-permission-contract.js`, `shared/whatsapp-attendance-contract.js`, `shared/whatsapp-start-contract.js` e `shared/whatsapp-templates-contract.js`.
- `src/features/workspace/workspace-settings.tsx`, `src/features/attendance-settings/`, `src/features/whatsapp-attendance/` e `src/api.ts`.
- `backend/src/routes/attendance-settings.js` e `backend/src/routes/whatsapp-attendance.js`.
- `backend/src/services/attendance-settings/`, `backend/src/services/whatsapp-start/`, `backend/src/services/whatsapp-attendance/` e serviços de modelos do WhatsApp.
- `backend/src/repositories/whatsapp-attendances.js` e repositórios de mensagens e automações.
- `backend/src/db/sql/` (migration nova), `backend/src/db/migrations.js` e `backend/src/server.js`.
- Testes das features no frontend e `backend/test/`.

---

## O que será removido

- Deletar as cópias fixas da saudação em `startMenuText`, de `ATTENDANT_CONFIRMATION_TEXT`, `SERVICE_UNAVAILABLE_TEXT` e `CLOSE_NOTICE_TEXT` nos serviços após migrar os padrões para o contrato compartilhado. Preservar o aviso específico de falha do formulário.
- Substituir a renderização exclusiva de `AttendanceMenuSettings` na área de configurações pelo contêiner das quatro abas. Reutilizar o componente na aba Menu.
- Deletar imports, funções, constantes e tipos que perderem uso. Substituir testes exclusivos dos textos fixos por testes dos padrões e dos textos personalizados.
- Não ocultar código substituído nem remover menus, vínculos válidos, setores, etiquetas, protocolos ou históricos.

---

## Estratégia de implementação

1. Definir contratos compartilhados, padrões compatíveis, eventos, variáveis permitidas e validações.
2. Ampliar serviços, repositórios e rotas por município. Planejar a migration nova conforme a autorização de banco.
3. Integrar as quatro abas à navegação e manter o menu atual funcional.
4. Implementar horários, intervalos, feriados, recessos e decisões de entrada na fila.
5. Criar a lista das 12 mensagens e o editor com prévia, modelos e restauração.
6. Integrar os eventos aos envios e validar as regras da Meta no momento do disparo.
7. Implementar **Aguardando cidadão**, pausa, retomada e cancelamento da espera por resposta.
8. Processar avisos e encerramentos em lotes, com revalidação transacional e prevenção de duplicidade.
9. Executar testes e validações completas da implementação.

---

## Regras de negócio identificadas

- Manter um único ticket aberto por município e contato. Uma nova demanda após encerramento seguirá o fluxo atual de abertura e receberá novo protocolo. Preservar a reabertura manual autorizada.
- Iniciar a contagem somente quando o atendente marcar **Aguardando cidadão**. Uma mensagem enviada pela equipe, isoladamente, não inicia a contagem. Tickets na fila ou em atendimento normal não expiram.
- Contabilizar o tempo conforme expediente, intervalos, exclusão de feriados e pausas. Retomar com o tempo restante. Avisar uma única vez por ciclo.
- A resposta do cidadão cancela o ciclo e os avisos pendentes, retornando a **Em atendimento** com o mesmo protocolo e responsável. Mensagens automáticas não reiniciam a contagem. Reações e eventos passivos seguem a classificação existente.
- Revalidar situação, pausa, resposta mais recente e prazo sob bloqueio antes de encerrar. Reutilizar o fluxo de encerramento e registrar o motivo de falta de resposta no histórico existente.
- A janela da Meta é de 24 horas corridas desde a última mensagem elegível do cidadão. Expediente, feriados, pausa e envios da prefeitura não prolongam essa janela.
- No envio, validar autorização e recusas aplicáveis, janela, disponibilidade e finalidade do modelo, cota e duplicidade. Fora da janela, enviar somente modelo aprovado, ativo e compatível. Sem modelo válido, impedir o envio sem bloquear o encerramento interno. Preservar acesso claro a suporte humano.
- Evitar avisos contraditórios, como confirmar entrada na fila quando a entrada estiver bloqueada. Usar o aviso específico de feriado, recesso ou intervalo quando aplicável.

---

## Regras multi-tenant e segurança

- Resolver o município por `pickMunicipalityId` no servidor e exigir a permissão existente de configuração da Central. Manter as verificações de acesso, setor e responsabilidade nas ações do ticket.
- Restringir configurações, setores, modelos, mensagens, consultas e processamento periódico ao município correspondente. Não aceitar identificadores de outro município.
- Manter validações no backend, consultas parametrizadas e erros humanizados. Não expor tokens, dados pessoais ou respostas brutas do provedor nas prévias e nos erros.

---

## Validações necessárias

- Dias e horários válidos, início anterior ao término, intervalo dentro do expediente e datas de recesso em ordem. Tratar a combinação de horas úteis com expediente desativado sem deixar prazos indefinidamente suspensos.
- Duração positiva e antecedência do aviso inferior ao prazo de inatividade. Exigir situação e permissões compatíveis para iniciar, pausar e retomar.
- Validar tipos de evento, campos, variáveis, limites após substituição e modelos do município. Rejeitar combinações incompatíveis com o evento.
- Preservar os campos das demais abas em cada salvamento, inclusive quando duas abas editarem configurações relacionadas.

---

## Testes necessários

### Frontend

- Navegação e permissão das quatro abas, troca de município, carregamento, falha, nova tentativa e persistência.
- Regressão do menu e das opções fixas. Edição e replicação de horários, intervalos, períodos e regras da fila.
- Verificar as 12 linhas, editor, variáveis, prévia, restauração e sincronização dos controles de aviso e encerramento.
- Verificar situação, filtros, pausa e retomada conforme a permissão.

### Backend

- Compatibilidade com configurações antigas, isolamento entre municípios, permissões e salvamento concorrente por seção.
- Usar relógio controlado para testar limites de expediente, sexta a segunda, intervalos, feriados, recessos, pausas e retomadas.
- Cobrir START ligado e desligado, fila permitida e bloqueada, manutenção do autoatendimento e de tickets abertos.
- Cobrir aviso único por ciclo, resposta simultânea ao encerramento, execuções concorrentes, reinício do processo e preservação do protocolo.
- Testar janela aberta e expirada, consentimento, recusa, modelo ausente ou suspenso, indisponibilidade do provedor e encerramento sem envio. Usar dados fictícios e transporte simulado.

### Conferência manual (tela)

- Conferir as quatro abas, as 12 mensagens, os oito controles e a persistência ao navegar entre municípios.
- Simular expediente e ausência, pré-visualizar mensagens e acompanhar um ciclo de espera com pausa, resposta e encerramento em ambiente de teste.

---

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

---

## Riscos e pontos de atenção

- Novos envios ou encerramentos inesperados em municípios já ativos. Preservar padrões de compatibilidade até ativação explícita.
- Corrida entre resposta e encerramento, duplicação de mensagens e avisos vencidos. Revalidar cada ciclo antes de agir.
- Divergência entre horas úteis e janela da Meta, principalmente em fins de semana e feriados.
- Restrições de status e filas existentes, custo das consultas periódicas e efeito de migrations no boot em produção.
- Configurações compartilhadas entre abas ou municípios. Evitar sobrescrita de seções e vazamento de dados.

---

## Perguntas em aberto

Nenhuma pendência de escopo. A aprovação incorporou as recomendações de espera explícita, situação **Aguardando cidadão**, quatro horas úteis, aviso com 30 minutos de antecedência, entrada na fila permitida por padrão, feriados manuais, novos disparos condicionados à ativação e verificação a cada cinco minutos.

---

## Critérios de aceite

- As quatro abas estão disponíveis para quem tem permissão, com configurações independentes por município e sem perda do menu, das etiquetas ou do histórico existente.
- O expediente diferencia período normal, intervalo, feriado e recesso. A regra de entrada na fila funciona sem interromper o autoatendimento ou tickets já abertos.
- As 12 mensagens são configuráveis, com variáveis e prévia compatíveis. Os oito controles de inatividade funcionam e não geram configurações contraditórias.
- Somente tickets marcados como **Aguardando cidadão** podem expirar. Pausa e resposta impedem encerramento indevido. Cada ciclo gera no máximo um aviso prévio.
- As automações funcionam sem navegador aberto e respeitam a janela da Meta no envio. A falta de modelo válido não impede o encerramento interno.
- Nenhuma automação nova dispara em município sem ativação. Os testes de isolamento, regressão e concorrência e os comandos de validação passam.

---

## Observações para a skill implementar

- Usar este plano como referência principal para a segunda etapa e seguir `AGENT.md`.
- Preservar a primeira etapa já entregue. Manter as alterações focadas e reutilizar componentes, contratos e serviços existentes.
- Deletar os itens substituídos descritos em **O que será removido** e atualizar os testes correspondentes.
- A aprovação deste plano autoriza somente seu salvamento. A implementação depende de uma invocação separada de `/implementar`. Não executar migrations sem confirmação explícita.
