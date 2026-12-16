# Configurações da Central de Atendimento

O item de permissão existente da Central permite acessar as quatro abas por município. A API usa o município autenticado ou o selecionado pela administração global. O menu, os setores, a integração START e o catálogo de modelos continuam nas estruturas existentes.

## API

- `GET /api/attendance-settings` retorna menu, setores, horários, mensagens, regras de inatividade e os modelos ativos compatíveis.
- `PUT /api/attendance-settings/menu` conserva o contrato atual.
- `PUT /api/attendance-settings/hours` salva a semana (domingo no índice zero), fuso, intervalos, períodos inclusivos de feriado e entrada na fila.
- `PUT /api/attendance-settings/messages` salva um evento com `key`, `enabled`, `text` e `template`. O modelo aponta para a finalidade ativa no catálogo do município.
- `PUT /api/attendance-settings/inactivity` salva o prazo e a antecedência em minutos, as opções de calendário, pausa e os dois interruptores de mensagem. Os controles `warn` e `notify` modificam as mesmas mensagens da aba Mensagens automáticas.

## Operação

O expediente e o encerramento automático começam desligados. Ativar o expediente permite limitar a fila de novos atendimentos humanos. O aviso de ausência habilitado substitui a confirmação da fila. Sem expediente ativo, a contagem usa horas corridas, respeitando a opção de excluir feriados. Para personalizar o texto do menu, edite Boas-vindas.

O responsável usa os detalhes da conversa para indicar que aguarda o cidadão. As ações são `POST /api/whatsapp/attendances/:id/{wait,pause,resume,cancel-wait}`. Após iniciar, envie o `cycleId` retornado nos detalhes para alterar o ciclo. Uma resposta do cidadão volta ao atendimento com o mesmo responsável. A pausa preserva o tempo acumulado.

O servidor verifica lotes a cada cinco minutos. Avisos dependem de um ciclo válido e podem sofrer atraso até a próxima verificação. O trabalhador de saída do WhatsApp também processa a fila de avisos, com reserva antes do envio para evitar duplicação em caso de resultado incerto.

A janela de 24 horas usa a última mensagem elegível do cidadão. Avisos livres só podem sair dentro dela. Fora da janela, os avisos da Central precisam de autorização, cota e modelo ativo aprovado para a finalidade. No WhatsApp, a pessoa pode enviar **RECEBER AVISOS** para autorizar os avisos da Central ou **SAIR**, **PARAR**, **STOP** ou **CANCELAR AVISOS** para interrompê-los. A preferência pertence ao município e telefone. A indisponibilidade de aviso não impede encerrar o ticket.

## Banco

A migration `2026-12-16-attendance-automation.sql` acompanha o boot do servidor. Antes de iniciar o servidor ou publicar, confirmar a autorização para aplicar a migration no banco de destino. Não há variáveis de ambiente novas.
