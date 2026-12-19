# Animal já cadastrado — fase 6

## Schema

O esquema de `backend/src/db/migrations.js`, criado no boot, já traz o microchip opcional e único de `animals` e os índices de propriedade, município e agenda.

## Identidade dos animais

- Cada animal de uma nova solicitação de procedimento ganha UUID e registro municipal na transação do pedido, inclusive sem chip. A referência primária de `requests` continua por compatibilidade; `requests.animals[]` contém os IDs de todos os animais.
- Microchip declarado pelo cidadão fica em metadata. Somente conferência interna autorizada confirma o valor no índice global; um chip informado não permite apropriar cadastro existente.
- No formulário web, o número confirmado ou declarado vem da ficha do animal selecionado. Para declarar um número quando a ficha está sem chip, marque **Microchipado**. **Microchipagem** fica no catálogo interno e sai das opções públicas do portal e do WhatsApp.
- A listagem exige sessão completa de tutor, vínculo ativo por usuário e relação municipal. Nome, CPF e chip não concedem propriedade.
- Solicitações próprias anteriores sem UUID podem fornecer candidatos. A seleção faz um POST explícito e idempotente, verificando vínculos canônicos anteriores antes de criar registro. GETs não materializam animais.
- O pedido de animal já cadastrado usa um animal e snapshots carregados pelo servidor. Mudança de proprietário ou óbito entre seleção e envio impede a operação.

## Documentos

O catálogo municipal recebe `reuseScope` (`tutor`, `animal`, `request`) e `reuseValidityDays` (inteiro positivo ou `null`). Configuração anterior usa `request`, portanto o administrador precisa classificar documentos que podem ser reaproveitados. Ausência de prazo não dispensa análise, abrangência ou validade do conteúdo.

Prazo é contado do recebimento original, em períodos de 24 horas. Reaproveitar ou revisar não renova a idade do arquivo. Essa regra não comprova sua data de emissão. Arquivos anteriores sem procedência comprovada são tratados conservadoramente e não herdam aprovação somente porque o JSON dizia `approved`.

O cliente envia referências de origem; o servidor confere proprietário, município, animal, conteúdo, política, prazo e estado antes de copiar o arquivo. Receipts HMAC vinculam os metadados de autoridade ao conteúdo e à origem, sem serem credenciais de acesso. Mudança do segredo existente pode exigir nova conferência; nunca renova automaticamente prazo/aprovação.

Declaração, aceite e data do novo pedido são próprios daquele envio. PDFs gerados, evidências internas e assinaturas anteriores não são arquivos reaproveitáveis do tutor. O catálogo retorna metadados; o conteúdo só é servido sob demanda a sessão autorizada.

O limite final de 16 MiB inclui JSON UTF-8, expansão base64, foto e documentos copiados, além dos limites individuais. Não há novo storage ou aumento do limite HTTP nesta fase.

## Agenda e transações

`GET /api/schedule/availability` retorna ocorrências/horários e vagas restantes, sem dados dos pedidos que as ocupam. O envio revalida a ocorrência, horário e quantidade real de animais, gravando sua chave estável no workflow.

Escritores de pedidos e calendário compartilham um advisory lock municipal para manter ordem consistente entre reserva, documentos e vínculos. É um lock conservador por município; provedores de mensagem ficam fora da transação. Cancelamentos não ocupam vaga; atribuição ambígua de registros antigos consome capacidade conservadoramente.

### Atendimento de animais

- A equipe interna pode informar `excludeRequestId` em `GET /api/schedule/availability` para consultar a capacidade que poderá realocar em um reagendamento. A consulta usa a prefeitura autorizada.
- `POST /api/requests/:id/procedures/action` requer `action` e `expectedUpdatedAt`. `confirm_schedule` usa o horário vigente da reserva dos procedimentos abertos. Para `reschedule`, envie `data.schedule` com `date`, `occurrenceKey` e `time`. Se a reserva pendente perder disponibilidade, ela pode ser substituída e continua aguardando a confirmação. A equipe pode então confirmar o novo horário e disparar o aviso de confirmação.
- Salvar saúde e resultados, registrar falta, encerrar e emitir receitas usam lotes validados pelo servidor. A versão desatualizada recebe HTTP 409. A confirmação de horário indisponível retorna HTTP 409 com `RESERVATION_UNAVAILABLE`. A tentativa de substituir uma reserva pendente ainda válida retorna HTTP 409 com `RESERVATION_AVAILABLE`.
- Em **Animais da solicitação**, a ação **Confirmar microchip** usa `confirm_microchip` com `data.animalIndex` e a permissão **Registrar procedimentos**. A equipe confirma o número declarado após conferência. A ação de conferência é independente do resultado do procedimento.
- Na grade **Procedimento**, a lista de cada animal traz os procedimentos agendados para o horário e os demais procedimentos ativos do município que o animal ainda não tem na solicitação, para o veterinário registrar o que decidir fazer na hora. `quick_attendance` recebe em `data.visits[]` o `slotKey` da visita e os `requestTypeIds` realizados; os que não estavam agendados entram como procedimentos complementares já realizados, ficam no histórico clínico e preservam os tipos originalmente solicitados. Microchipagem complementar exige o número do microchip.
- A reserva conta uma vaga por animal na mesma data, local e horário. Salvar o último resultado libera a vaga correspondente. A situação final do processo é publicada após a confirmação explícita de encerramento.
- A receita unificada registra emissões por animal, com vínculo opcional a um procedimento. O PDF reúne as emissões numeradas, incluindo versões anteriores em consulta.

## Verificação

- A grade interna consulta `POST /api/animals/search` com busca, filtros por espécie, microchip e tutor, página e tamanho de 30, 50 ou 100. A resposta inclui itens, total, página, tamanho e contagens que consideram os demais grupos de filtros.
- O **Protocolo de entrada** vem da primeira solicitação de atendimento vinculada ao animal no município. Sem solicitação vinculada, a grade exibe `—`.

Testes de HTTP e transação usam dependências simuladas, sem `server.js`, banco real, mensagens ou migrations. Após o schema autorizado, uma conferência real local pode verificar primeira solicitação, troca de senha, lista de animais, novo pedido e revisão de documentos. Envio real a provedores e inspeção em navegador dependem de solicitação própria.
