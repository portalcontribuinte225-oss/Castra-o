# Plano de implementação — Pesagem e regras de medicamentos

## Origem

- Especificação aprovada na conversa de 06/12/2026 e referência em [Medicamentos e dosagem](../docs/configuracao-medicamentos.md).
- Classificação **frontend + backend + banco de dados**. A substituição de porte por peso aferido afeta o cadastro, a recepção, Procedimento, o painel e os dados persistidos.

## Resumo

O tutor envia a solicitação sem informar porte. A equipe registra o peso na recepção e Procedimento usa essa pesagem para calcular o volume de cada medicamento vinculado. O catálogo continua por município e o mesmo modal atende criação e edição. O painel usa as pesagens efetivas para mostrar a distribuição por faixa de peso.

## Escopo

### Dentro do escopo

- Remover Portes do formulário web, do WhatsApp Flow, das validações de cadastro e reaproveitamento do animal, de Configurações, das fichas, dos PDFs e dos contratos que ainda carregam a classificação.
- Trocar o gráfico de porte por **Peso aferido**, usando a data da pesagem e o último peso válido de cada animal no período selecionado.
- Manter vínculos com tipos de solicitação e regras por espécie, sexo, faixa de peso e método. Suportar volume fixo em mL e cálculo proporcional com mg/kg, UI/kg ou mL/kg. Exibir a fórmula e preservar o botão **Simular**.
- Remover o atalho **Anestesia** e carregar os medicamentos pelos procedimentos selecionados, uma vez por medicamento para o animal naquela linha de atendimento. Manter a inclusão avulsa com registro manual.
- Preparar a retirada das colunas e configurações de porte em migration própria, sujeita à autorização exigida pelo projeto.

### Tarefa posterior

O fluxo de microchip, as regras de receita por apresentação comercial e as regras de dose específicas por procedimento têm escopo próprio. A regra específica por procedimento pode ser avaliada quando a equipe identificar uma diferença real de dose entre tipos de solicitação.

## Leitura de contexto

- [AGENT.md](../AGENT.md)
- [Referência de medicamentos](../docs/configuracao-medicamentos.md)
- [Plano anterior de dosagem e simulador](dosagem-por-faixa-e-simulador.md)
- [Atendimento rápido](../docs/atendimento-rapido.md)
- Formulário web, WhatsApp Flow, cadastro de animais, contratos de recepção e dosagem, configuração municipal, painel e schema.

## Impacto por área

### Frontend

- Remover o seletor de porte, os dados auxiliares e as validações do formulário compartilhado. Conferir envio externo e interno, novo animal, animal já cadastrado e o preenchimento de vários animais.
- Retirar a seção Portes de Configurações, o editor e os usos em fichas, históricos exibidos e PDFs. Reaproveitar os componentes e estilos vigentes para os campos que permanecem.
- Ajustar o modal de medicamentos com unidade de concentração e campo de dose coerente com a unidade do cálculo. A regra fixa exibe volume em mL. A proporcional exibe a dose por kg e a fórmula correspondente. O simulador calcula com a ficha aberta ao acionar **Simular**.
- Retirar o botão Anestesia da grade e a caixa do modal. Reusar a inclusão automática existente, a edição manual e a prevenção de duplicados.
- Substituir o gráfico de porte pelo de peso aferido no painel de animais, utilizando os componentes de gráfico e os filtros do painel.

### Backend

- Ajustar as validações do animal, criação de solicitação, recepção do WhatsApp Flow e reaproveitamento do cadastro. Remover porte das leituras e escritas aplicáveis à solicitação, ao cadastro canônico e aos vínculos com adoção.
- Centralizar unidades, intervalos e cálculo nos contratos compartilhados. O backend valida os dados da ficha e recalcula o volume sugerido ao registrar o procedimento, conferindo o peso e a versão atuais.
- Reutilizar as rotas de catálogo e atendimento existentes. Remover `anesthesia` dos parâmetros, do catálogo, das respostas e da persistência ativa. A edição segue versionada e auditada.
- Obter pesagens do registro existente da recepção e considerar o peso persistido no atendimento concluído quando necessário para preservar a contagem. Usar a data da pesagem, inclusive para atendimentos concluídos, e deduplicar por município e animal. Conferir casos de reagendamento e nova visita em que o registro transitório de recepção pode ser substituído. Entregar ao painel apenas a projeção necessária, com seu controle de acesso.

### Banco de dados

Referências verificadas em `animals.size`, `requests.size`, `adoptions.size`, na configuração municipal `castragestao:sizes` e em campos de porte dentro dos dados JSON. Identificar todos os leitores e escritores antes da retirada e preservar as migrations aplicadas. Descrever na implementação a ordem para retirar o uso no aplicativo e fazer a limpeza no banco. A mudança das regras de dose usa o catálogo municipal em JSON, com tratamento explícito dos valores previamente gravados.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e publicação

O código e o JSON do WhatsApp Flow passam pela mesma validação de contrato. A publicação da nova versão do formulário na Meta deve ser coordenada com a atualização do backend e com a transição de sessões já abertas. A publicação será tratada pelo fluxo de autorização existente.

## Arquivos provavelmente afetados

- `src/App.tsx`, `src/domain.ts`, `src/features/public-home/`, `src/features/procedure-request/`, `src/features/request-procedures/` e `src/features/registered-animals/`
- `src/features/dashboard/animal-metrics.ts`, `src/features/dashboard/tabs/animals-tab.tsx`, `src/features/municipal-documents/` e `src/features/request-document/`
- `src/features/medication-settings/`, `src/features/quick-attendance/` e estilos diretamente ligados aos campos removidos
- `backend/src/routes/config.js`, `backend/src/routes/animals.js`, `backend/src/routes/requests.js`, `backend/src/municipalityDefaults.js` e os repositórios de animais, solicitações e atendimentos
- `backend/src/services/registered-animals/`, `backend/src/services/whatsapp-flow/`, `backend/src/services/medication-settings/` e `backend/src/services/procedure-actions/`
- `shared/animal-size-contract.js`, `shared/config-permission-contract.js`, `shared/medication-settings-contract.js`, `shared/quick-attendance-contract.js` e `shared/request-reception-contract.js`
- `flow/flow_final.json`, `flow/contrato_endpoint.md`, a documentação do catálogo e do atendimento e os testes correspondentes

## O que será removido

- Campo de porte, opção de menu, tela de cadastro, modal, catálogos padrão, carregadores, validadores, contratos, helpers e estilos que servem exclusivamente a Portes.
- Campos de porte das fichas e PDFs gerados, do payload do formulário web e do WhatsApp, e o gráfico de porte no dashboard.
- Leituras e escritas das colunas de porte. Sua remoção física e a limpeza dos valores de configuração dependem da etapa autorizada de banco.
- Botão Anestesia, caixa **Incluir no botão Anestesia**, filtro do conjunto, ramo de inclusão em lote e propriedade `anesthesia` na configuração ativa.
- Representação rígida que presume mg/kg como única dose proporcional, após a migração de formato ou a normalização dos valores já gravados.

## Estratégia de implementação

1. Retirar a dependência de porte nos canais de entrada e no registro do animal. Atualizar a interface e a validação junto com o contrato do WhatsApp. Conferir fichas, PDFs e opções municipais, e mapear a limpeza de banco.
2. Implementar o gráfico de peso aferido no período. Conte um animal por município no último peso válido do período. Usar as divisões de referência do painel, como menos de 5 kg, 5 a menos de 10 kg, 10 a menos de 20 kg e 20 kg ou mais. Estas divisões são do gráfico.
3. Estender o cálculo compartilhado e o modal. Para novas regras, usar limite inferior inclusivo e superior exclusivo, com textos como **A partir de** e **Abaixo de**. Normalizar as faixas já cadastradas de modo a preservar os pesos que elas cobrem na precisão aceita. Registrar a unidade mg/kg ou mg/mL para os campos antigos que já tinham essa unidade por contrato. Configurações cuja intenção não puder ser determinada exigem revisão.
4. Remover Anestesia e consolidar a inclusão automática pelos vínculos. Preservar a seleção e a edição avulsa, o controle de versão e o registro do volume efetivamente aplicado.
5. Validar os fluxos completos e atualizar a documentação. Coordenar a limpeza física do banco e a publicação do Flow quando houver autorização para essas etapas.

## Regras de negócio

| Método | Campos usados | Volume calculado |
| --- | --- | --- |
| Proporcional em massa | mg/kg, mg/mL e peso aferido | Dose × peso ÷ concentração |
| Proporcional em atividade | UI/kg, UI/mL e peso aferido | Dose × peso ÷ concentração |
| Proporcional direto | mL/kg e peso aferido | Dose × peso |
| Fixo por faixa | mL e faixa de peso | Volume cadastrado para a faixa |

- Cada ficha identifica uma apresentação do medicamento. A unidade da concentração deve corresponder à unidade da dose proporcional.
- A mesma lógica escolhe a regra e faz o cálculo no simulador, na grade e na validação do servidor. A faixa usa a precisão do peso aceito na recepção.
- Um medicamento ligado a vários procedimentos selecionados aparece uma vez na mesma linha do animal. Quando faltar regra aplicável, a interface indica o motivo e permite a entrada manual pelo profissional.
- Conserva-se a precisão da operação durante o cálculo. A proposta para um resultado decimal não terminante é apresentar uma aproximação identificada para conferência e solicitar o registro explícito da dose aplicada. Uma política de arredondamento automático depende de um padrão validado pela equipe veterinária.

## Regras multi-tenant e segurança

- Manter a seleção do município pelo contexto autorizado da sessão e conferir os vínculos com espécies, procedimentos e medicamentos do município.
- Preservar as permissões atuais de **Configurar dosagens**, de registro de procedimento e de consulta ao painel. A projeção de pesagem do painel deve respeitar o escopo autorizado e a necessidade do gráfico.
- Validar no servidor os limites, a compatibilidade das unidades, a versão do medicamento e a pesagem efetiva, inclusive em operações simultâneas e ao salvar uma ficha alterada em outra sessão.
- Os dados do simulador são temporários. A dose registrada no atendimento permanece vinculada à versão consultada e ao peso aferido.

## Validações necessárias

- Aceitar cadastros novos e reutilizados sem porte no site e no WhatsApp, com reserva da agenda e geração dos documentos previstos.
- Validar valores decimais positivos e unidades compatíveis. Para regras de mesma prioridade e escopo, rejeitar sobreposição e mostrar a ausência de cobertura quando o peso ficar fora das faixas.
- Cobrir a fronteira entre faixas com os pesos fictícios de 5,999 kg, 6 kg e 6,001 kg. Conferir também o último limite e a equivalência de faixas já existentes.
- Conferir volumes fixos e proporcionais nos três formatos de unidade, resposta do simulador ao editar campos, valores exatos e resultados aproximados.
- Conferir inclusão por vínculo, deduplicação, dose avulsa, revalidação após alteração de peso ou versão e histórico do volume aplicado.
- Validar o gráfico após pesagem, nova pesagem, finalização e reagendamento. Conferir o recorte de período pela data da pesagem e o isolamento entre municípios.

## Testes e conferência

### Frontend

Testar o formulário com animal novo e reaproveitado, o modal de criar e editar, a fórmula e o simulador, a grade de Procedimento e o painel. Conferir no fluxo normal de tela o encaminhamento após a pesagem e a exibição antes e depois da finalização.

### Backend

Testar contratos de submissão web e WhatsApp, permissões, normalização de faixas já gravadas, unidades, cálculo compartilhado, peso aferido, versionamento, gravação clínica e deduplicação das métricas por município.

### Comandos

```text
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Retirar porte apenas de um formulário ainda deixaria bloqueios no reaproveitamento do cadastro e no WhatsApp. O pacote deve revisar todos os consumidores identificados.
- Trocar a interpretação das unidades ou dos limites de uma regra existente pode alterar o volume retornado. Preservar a interpretação das regras válidas e exigir revisão quando houver ambiguidade.
- A grade exibida ao vivo representa procedimentos agendados. O gráfico precisa considerar os atendimentos concluídos e as novas pesagens com base nos registros persistidos.
- O Flow publicado e o backend devem usar a mesma versão do contrato durante a transição.

## Pergunta em aberto

Qual precisão e regra de arredondamento a equipe veterinária admite para registrar um resultado não terminante? Para essa situação, a proposta aprovada mantém a aproximação como informação de conferência e solicita o valor efetivamente aplicado.

## Critérios de aceite

- Um tutor consegue enviar e repetir solicitações sem preencher porte no site e no WhatsApp.
- A ficha e os documentos gerados usam os campos restantes. O painel mostra a distribuição dos animais pesados no período, inclusive os concluídos.
- O mesmo modal cria e edita medicamentos com faixa, unidade, fórmula e simulador.
- O peso aferido gera o mesmo resultado no simulador e na grade, respeitando os limites e a unidade configurados.
- A grade inclui os medicamentos pelos procedimentos selecionados, identifica um único item por medicamento na linha e permite registro avulso.
- Os testes e o build passam. A limpeza física do banco segue a autorização expressa do projeto.

## Para a implementação

Usar este plano e o AGENT.md como referência. Preservar as alterações locais já existentes, incluindo o botão Simular, a retirada do teto de dose e a referência dos áudios. Aplicar as remoções no código e rever os contratos, os testes e a documentação afetados.
