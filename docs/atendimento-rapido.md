# Atendimento rápido em Solicitações

Antes da data, confira os documentos exigidos e confirme a agenda em **Solicitações**. No dia, em **Hoje**, registre a chegada e salve o peso aferido de cada animal. Essas ações usam a permissão **Gerenciar solicitações**. Se um protocolo reúne vários animais, registre apenas os que chegaram.

Em **Procedimento**, a grade mostra os animais com agenda confirmada, chegada registrada e peso aferido para aquela visita. Em **Solicitações**, habilite **Registrar procedimentos** e **Atendimento rápido** no grupo de permissões. O registro usa o nome do profissional na sessão e inclui o CRMV quando cadastrado. Use **Filtros** para ajustar a fila de Procedimento. O atalho **Hoje** fica na lista principal, acessível pelo botão **Voltar à lista**.

Confira o peso aferido, selecione os procedimentos realizados e registre o microchip quando houver microchipagem. Os medicamentos vinculados aos procedimentos selecionados aparecem uma vez por animal. O volume usa a regra da espécie, do sexo e da faixa de peso. Use **Adicionar medicamento** para incluir uma dose avulsa. Quando a tela exibir um valor aproximado, registre manualmente a dose aplicada.

Use o ícone **Emitir receita** na linha do animal para baixar o PDF de teste com os dados informados. Depois de **Confirmar registro**, use **Emitir receitas do lote** para baixar um PDF com os animais registrados. **Emitir receitas de hoje** permite recuperar os atendimentos do dia ao reabrir a tela.

Em **Medicamentos**, quem tem a permissão **Configurar dosagens** pode salvar regras de volume fixo em mL por faixa ou proporcionais ao peso em mg/kg, UI/kg ou mL/kg. O simulador usa a espécie, o sexo e o peso digitados. Os limites aparecem como **A partir de** e **Abaixo de**. Regras antigas sem faixa ficam disponíveis para revisão no cadastro.

No painel **Animais**, **Peso aferido** conta o último peso de cada animal no período, incluindo atendimentos já concluídos. O formulário da solicitação usa espécie, sexo e as demais informações do animal. A pesagem é registrada na recepção.

Use a seleção no cabeçalho da grade e **Finalizar** para confirmar o lote. O servidor grava por solicitação, preserva a versão revisada e vincula o atendimento ao histórico do animal. Os protocolos concluídos com sucesso são preservados em caso de falha em outro. Os procedimentos pendentes permanecem agendados.

- `GET /api/requests/quick-attendance/options` consulta medicamentos, regras por faixa e catálogos do município.
- `POST /api/requests/:id/procedures/action` com `register_arrival` ou `record_weight` registra a recepção do animal no horário confirmado.
- `POST /api/requests/:id/procedures/action` com `quick_attendance` confirma as linhas usando a versão existente do processo e o peso salvo.

A medicação registrada representa o que foi aplicado na unidade.

A limpeza das colunas de porte tem um SQL manual. Aplique-o após a atualização do aplicativo e a execução da migração de prontuário de 03/12/2026, com a autorização prevista no projeto. A versão sem porte do formulário do WhatsApp está no JSON do Flow e deve ser publicada junto com o backend compatível. [SQL de limpeza](../backend/src/db/sql/2026-12-06-remove-animal-sizes.sql) · [Contrato do Flow](../flow/contrato_endpoint.md)
