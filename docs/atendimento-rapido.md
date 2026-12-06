# Atendimento rápido em Solicitações

Antes da data, confira os documentos exigidos e confirme a agenda em **Solicitações**. No dia, em **Hoje**, registre a chegada e salve o peso aferido de cada animal. Essas ações usam a permissão **Gerenciar solicitações**. Se um protocolo reúne vários animais, registre apenas os que chegaram.

Em **Procedimento**, a grade mostra os animais com agenda confirmada, chegada registrada e peso aferido para aquela visita. Em **Solicitações**, habilite **Registrar procedimentos** e **Atendimento rápido** no grupo de permissões. O registro usa o nome do profissional na sessão e inclui o CRMV quando cadastrado. **Hoje** e **Filtros** aplicam as mesmas seleções da lista principal.

Confira o peso aferido, selecione os procedimentos realizados e registre o microchip quando houver microchipagem. Os medicamentos vinculados aparecem juntos abaixo de cada animal. Em outros procedimentos, o botão **Anestesia** carrega o conjunto configurado. O volume usa a regra da espécie, do sexo e da faixa de peso. A equipe pode adicionar ou remover medicamentos e revisar a dose antes de finalizar. O botão **Saúde e receita** abre os dados clínicos e a receita de acordo com as permissões.

Em **Medicamentos**, quem tem a permissão **Configurar dosagens** pode salvar regras de volume fixo por faixa ou proporcionais ao peso. O simulador usa a espécie, o sexo e o peso digitados. Regras antigas ficam disponíveis para revisão no cadastro e passam a calcular volumes após o salvamento com a faixa explícita.

Use a seleção no cabeçalho da grade e **Finalizar** para confirmar o lote. O servidor grava por solicitação, preserva a versão revisada e vincula o atendimento ao histórico do animal. Os protocolos concluídos com sucesso são preservados em caso de falha em outro. Os procedimentos pendentes permanecem agendados.

- `GET /api/requests/quick-attendance/options` consulta medicamentos, regras por faixa e catálogos do município.
- `POST /api/requests/:id/procedures/action` com `register_arrival` ou `record_weight` registra a recepção do animal no horário confirmado.
- `POST /api/requests/:id/procedures/action` com `quick_attendance` confirma as linhas usando a versão existente do processo e o peso salvo.

A medicação registrada representa o que foi aplicado na unidade. O ícone **Fluxo de atendimento**, perto das notificações, exibe as etapas com a opção **Baixar PDF**.
