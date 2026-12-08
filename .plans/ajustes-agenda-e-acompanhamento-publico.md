# Ajustes da agenda e do acompanhamento público

## Origem

- Escopo acordado na conversa sobre a agenda pública e aprovado em 08/12/2026.
- Planos relacionados em `.plans/readequacao-agendamento-publico.md` e `.plans/acompanhamento-por-protocolo.md`.
- Classificação `frontend-only`. A consulta por CPF usa o acesso do tutor e a listagem autenticada já disponíveis.

## Resumo

Organizar as paradas do BusCão, reaproveitar os cards da home na lateral e melhorar o uso do espaço na agenda. O calendário público deve abrir no primeiro mês em que há vaga para a solicitação. A pessoa que perdeu o protocolo deve poder encontrar seus pedidos pelo CPF, após identificação.

## Escopo

### Dentro do escopo

- Paradas do BusCão abaixo do seletor de mês, uma por linha, com largura e altura uniformes.
- Consulta por protocolo ou CPF na mesma tela de acompanhamento.
- Cards **Ver animais para adoção** e **Solicitar procedimento** na lateral, com o mesmo componente, títulos, ícones e aparência da home.
- Somente meses com vagas suficientes na agenda pública Normal e BusCão.
- Grade que ocupa a altura disponível no desktop e permanece compacta no celular.

### Fora do escopo

- Mudanças no rótulo **Mutirão**, na configuração municipal da agenda, no calendário interno e na agenda de adoção.
- Novas rotas, mudanças nos vínculos entre contas e solicitações, alterações de banco ou de deploy.

## Leitura de contexto

- `AGENT.md` e os planos de readequação do agendamento público e acompanhamento por protocolo.
- `src/features/public-home/hero-card.tsx` e `src/features/public-home/public-home.tsx`.
- `src/features/request-access/public-request-tracking.tsx`, `first-access.tsx`, `use-request-access.ts` e `src/features/tutor-access/auth-entry.tsx`, `use-auth-login.ts`, `tutor-area.tsx`.
- `src/features/schedule-picker/public-schedule-picker.tsx`, `public-appointment-picker.tsx`, `schedule-months.ts` e `src/features/registered-animals/use-schedule-availability.ts`.
- `src/features/procedure-request/procedure-request-form.tsx`, `src/features/request-steps/request-form-layout.tsx` e `src/styles.css`.
- `backend/src/routes/request-access.js`, `backend/src/routes/requests.js` e `backend/src/repositories/request-list.js`.

## Impacto por área

- **Frontend.** Muda a apresentação dos cards públicos, as opções de consulta, a passagem do CPF para o acesso do tutor e a seleção e altura dos meses no calendário público.
- **Backend.** Reutilizar a consulta pública por protocolo, os fluxos de autenticação e primeiro acesso e a listagem autenticada de solicitações.
- **Banco de dados e infraestrutura.** O esquema, os endpoints e a configuração de deploy atuais atendem ao escopo.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/features/public-home/hero-card.tsx`, `public-home.tsx` e os testes dos cards e da navegação pública.
- `src/features/request-access/public-request-tracking.tsx`, `first-access.tsx`, `use-request-access.ts` e os testes de acompanhamento e primeiro acesso.
- `src/features/tutor-access/auth-entry-context.ts`, `auth-entry.tsx` e `use-auth-login.ts`, nos trechos que recebem e inicializam o CPF.
- `src/features/schedule-picker/public-schedule-picker.tsx`, `public-appointment-picker.tsx`, `schedule-months.ts` e os testes do calendário.
- `src/features/procedure-request/procedure-request-form.tsx`, `src/features/request-steps/request-form-layout.tsx` e `src/styles.css` para delimitar a altura da etapa Agenda pública.

## O que será removido

- O bloco lateral de botões **Quero adotar** e **Agendar castração**, seus estilos exclusivos e os imports que ficarem sem uso.
- As classes de distribuição horizontal das paradas na agenda pública. O ajuste local de coluna única já substitui essas classes.
- Na seleção pública, a inclusão automática do mês de início da consulta no seletor quando ele não tem vagas suficientes e a renderização da grade vazia quando nenhum mês atende ao grupo.

## Estratégia de implementação

1. Revisar o ajuste local já existente das paradas. Manter a lista em coluna única, com botões de largura integral e altura uniforme. Permitir quebra de texto para nomes longos e endereços de paradas homônimas.
2. Adicionar as opções **Por protocolo** e **Por CPF** acima do campo de consulta. Cada opção mostra seu rótulo, exemplo e validação, com um único botão **Consultar**. Quando a tela for aberta pelo comprovante, iniciar no protocolo recebido. Na opção CPF, usar a máscara e validação existentes e abrir o acesso do tutor com o CPF preenchido. Reaproveitar senha, recuperação e primeiro acesso com código, incluindo a criação de senha quando aplicável. Após a sessão ser aceita, abrir **Minhas solicitações** e usar os detalhes já disponíveis.
3. Usar `HomeActionCard` para renderizar os dois atalhos tanto na home quanto na lateral. Usar uma coluna na lateral e manter as ações atuais de abrir adoção e solicitar procedimento.
4. Derivar os meses elegíveis das ocorrências ativas, com data atual ou futura e uma faixa com vagas suficientes para a quantidade de animais. Usar a ordem cronológica. No BusCão, mostrar em cada mês as paradas com capacidade suficiente e manter a parada escolhida quando ela estiver disponível no mês exibido. Preservar a seleção automática quando houver uma única parada elegível. Se um agendamento válido já estiver selecionado ao reabrir a agenda, usar o mês dele. Se nenhum mês atender à capacidade, mostrar apenas a mensagem de indisponibilidade na área do calendário.
5. Dar à grade da etapa Agenda pública a altura restante no desktop. Distribuir essa altura entre as semanas, com tamanho uniforme. Manter espaço para o cabeçalho, o seletor de mês, os avisos e a navegação, com o botão **Continuar** visível. Em telas estreitas ou baixas, manter as linhas compactas e a navegação acessível.

## Regras de negócio e segurança

- A consulta pública por protocolo continua vinculada ao município escolhido e abre o andamento do pedido informado.
- Na opção CPF, o número serve para iniciar a identificação. A lista de solicitações e seus detalhes são carregados após a sessão autorizada. O CPF digitado fica no estado do formulário enquanto necessário, fora da URL e de logs.
- Usar os vínculos de conta existentes. A listagem autenticada aplica `tutor_id` e `municipality_id` a partir da sessão. Limpar o contexto de consulta quando mudar o município.
- A capacidade do mês vem da disponibilidade já consultada. Somar vagas de faixas diferentes não torna uma data elegível. Antes do cadastro, basta uma vaga. Com vários animais no rascunho, o grupo inteiro precisa caber na mesma faixa.
- Ao recalcular a disponibilidade, preservar os dados do rascunho e ignorar o mês atual ou selecionado quando ele deixar de ter faixa elegível, usando o primeiro mês que atende ao grupo.

## Validações necessárias

- CPF formatado e válido, município selecionado e protocolos vindos do comprovante.
- Troca de modo de consulta e de município sem carregar erro ou resultado do contexto anterior.
- Meses compostos apenas de datas passadas, agendas inativas ou faixas lotadas ficam de fora do seletor. Um dia com vagas espalhadas em várias faixas só atende um grupo se alguma faixa for suficiente.
- Paradas com nomes iguais, meses com quatro, cinco ou seis semanas e calendário com avisos e resumo da faixa selecionada.

## Testes necessários

### Frontend

- Conferir consulta por protocolo, modo CPF, validação de CPF e repasse do valor correto ao acesso do tutor, inclusive no primeiro acesso.
- Cobrir o primeiro mês com vagas, a remoção de meses sem capacidade, a preservação de um mês selecionado válido, a troca de parada e a ausência de opções para o grupo.
- Verificar que a home e a lateral renderizam os mesmos cards de ação e que o calendário compartilhado mantém os usos da equipe e da adoção.

### Backend

- Rodar a suíte existente, com atenção aos testes de autenticação, primeiro acesso, consulta pública e isolamento municipal.

### Conferência manual

- Conferir a coluna de paradas, os cards laterais e a grade em monitor e celular, inclusive com nomes longos e meses com seis semanas.
- Conferir acesso por CPF com conta existente, primeiro acesso e município diferente. Abrir os detalhes a partir de **Minhas solicitações** e repetir a consulta por protocolo.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- O calendário é compartilhado. Aplicar a seleção de meses por vagas e a altura ampliada à solicitação pública de procedimento.
- A seletividade por capacidade precisa ser recalculada quando a quantidade de animais muda ou quando a disponibilidade é atualizada.
- A navegação por CPF depende da autenticação e dos vínculos existentes. Preservar o escopo de conta e de município em todas as etapas.

## Perguntas em aberto

Nenhuma para os cinco ajustes aprovados.

## Critérios de aceite

- As paradas aparecem em uma coluna, com botões de mesmo tamanho.
- A tela permite encontrar um pedido por protocolo ou localizar as solicitações vinculadas ao CPF depois da identificação.
- A lateral usa os mesmos dois cards da home.
- A agenda pública abre em um mês com vaga e lista somente meses com capacidade para o grupo. Se não houver opções, apresenta a mensagem de indisponibilidade.
- No desktop, o calendário ocupa a área vertical disponível com semanas uniformes e botão de avanço visível. No celular, a grade mantém proporções compactas.

## Observações para a skill implementar

- Usar este plano como fonte principal, seguir `AGENT.md` e aproveitar o ajuste de paradas já salvo localmente.
- Reutilizar os componentes e os serviços de acesso e agenda do portal. Apagar o bloco lateral antigo e os estilos exclusivos dele.
