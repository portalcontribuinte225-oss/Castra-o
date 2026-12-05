# Atendimento rápido em Solicitações

Use **Procedimento** para exibir uma linha por animal com procedimentos agendados. O grupo precisa de **Solicitações → Registrar procedimentos → Atendimento rápido**. O registro usa o nome do profissional na sessão e inclui o CRMV quando cadastrado. **Hoje** e **Filtros** aplicam as mesmas seleções da lista principal.

Informe o peso aferido, revise os procedimentos realizados e registre o microchip quando selecionar microchipagem. A medicação vinculada a um procedimento aparece na linha conforme suas regras aprovadas. A equipe pode adicionar medicamentos manualmente ou remover uma sugestão. Se o peso ou a versão do medicamento mudar, revise e confirme novamente a dose manual. Se uma sugestão precisar de arredondamento, ficar fora dos limites ou depender de dados ambíguos, a equipe informa a dose manualmente.

Use **Selecionar prontos** e **Finalizar** para confirmar o lote. O servidor grava por solicitação, preserva a versão revisada e vincula o atendimento ao histórico do animal. Uma falha em uma solicitação não desfaz as demais. Procedimentos pendentes permanecem agendados.

- `GET /api/requests/quick-attendance/options` consulta medicamentos, regras aprovadas e catálogos do município.
- `POST /api/requests/:id/procedures/action` com a ação `quick_attendance` confirma as linhas daquela solicitação usando a versão existente do processo.

A medicação registrada representa o que foi aplicado na unidade. As receitas domiciliares continuam no fluxo de emissão do atendimento completo.
