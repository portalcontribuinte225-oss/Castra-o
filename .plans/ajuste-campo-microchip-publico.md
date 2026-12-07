# Plano de implementação — Campo Microchip no formulário público

## Origem

- Escopo revisado e aprovado no chat em 07/12/2026.
- Referência funcional: [Microchip nas solicitações](microchip-solicitacoes.md).
- Classificação `frontend-only`.

## Resumo

Deixar o número do microchip visível e alinhado com Bairro no formulário público. O checkbox **Microchipado** controla a edição quando o animal ainda está sem número na ficha. Para um animal cadastrado, usar os dados da ficha selecionada.

## Escopo

### Dentro do escopo

- Exibir **Número do microchip** ao lado de **Bairro** no cadastro de animal novo. Em telas estreitas, usar o empilhamento já previsto pelo formulário.
- Posicionar **Microchipado** junto ao campo. Começar com a caixa desmarcada e o campo bloqueado. Ao marcar, habilitar a digitação e exibir o asterisco vermelho. Ao desmarcar, limpar e bloquear o campo. Manter o campo e o checkbox na mesma posição durante essas transições.
- Para um animal cadastrado, mostrar o número da ficha somente para leitura, com **Confirmado** ou **A conferir** conforme o estado atual. Se a ficha estiver sem número, usar o mesmo campo com checkbox.

### Fora do escopo

- Formulário de balcão, WhatsApp, Registro de animais, catálogo de procedimentos e grade de Procedimento.
- Regras de persistência, permissões, rotas, schema e deploy.

## Leitura de contexto

- `AGENT.md` e `.plans/microchip-solicitacoes.md`.
- Campo, layout e testes em `src/features/request-procedures/`.
- `src/features/request-steps/request-text-field.tsx` e o layout responsivo em `src/styles.css`.
- Seleção de animal cadastrado em `src/features/registered-animals/` e integração em `src/features/procedure-request/`.

## Impacto por área

- **Frontend.** Apresentação, estado bloqueado, indicação de obrigatoriedade e testes do formulário público para animal novo e cadastrado.
- **Backend.** O ajuste usa o contrato atual de declaração e confirmação.
- **Banco de dados.** O ajuste dispensa migration. Migrations não devem ser executadas sem confirmação explícita. O ambiente pode estar apontando para produção.
- **Infra/Deploy.** A publicação segue o fluxo do projeto após implementação e finalização.

## Arquivos provavelmente afetados

- `src/features/request-procedures/request-microchip-field.tsx`
- `src/features/request-procedures/animal-fields.tsx`
- `src/features/registered-animals/registered-request-selection.tsx`
- `src/features/procedure-request/procedure-request-form.tsx`
- `src/features/request-procedures/request-procedure-components.test.tsx`
- `src/features/registered-animals/registered-animals.test.tsx`
- `src/styles.css`, se o alinhamento exigir ajuste na regra existente de `.animal-location-row`.

## O que será removido

- No formulário público, a renderização que insere o input abaixo do checkbox somente após marcar **Microchipado**.
- Estilos e expectativas de testes que atendam exclusivamente à renderização pública substituída.

## Estratégia de implementação

1. Reusar `RequestMicrochipField` e `RequestTextField` para montar o input e o checkbox no mesmo conjunto. Aplicar o layout pela entrada pública do formulário compartilhado com o balcão.
2. Alinhar o campo com **Bairro** usando a grade existente. Mostrar o asterisco padrão somente enquanto o número for obrigatório.
3. Para animal cadastrado sem número, usar o mesmo componente. Para ficha com número, reaproveitar o campo somente para leitura e o estado atual de confirmação.
4. Atualizar os testes do formulário e da seleção de animal cadastrado. Validar a versão com os comandos do projeto.

## Regras de negócio

- O estado de **Microchipado** e o número pertencem ao animal em edição.
- Marcar o checkbox exige um número no formato já aceito pelo sistema. Desmarcar limpa a declaração local.
- O número vindo da ficha é somente para leitura. O número declarado mantém a indicação **A conferir** até a conferência interna.

## Regras multi-tenant e segurança

- Obter os números já cadastrados exclusivamente do contexto autorizado do animal selecionado.
- Usar o mesmo vínculo entre animal, tutor e município durante a troca de seleção e a montagem do envio.

## Validações necessárias

- Reusar `microchipIssue` e a normalização atual tanto ao avançar quanto ao enviar.
- Verificar que o campo bloqueado fica fora da navegação pelo teclado, que o checkbox tem rótulo acessível e que o número da ficha pode ser lido.
- Conferir que desmarcar evita o envio do valor anterior.

## Testes necessários

### Frontend

- Renderização inicial com input visível e bloqueado, sem asterisco.
- Ativação, preenchimento inválido e desativação com limpeza do valor.
- Independência do estado em uma solicitação com vários animais e na troca da ficha selecionada.
- Ficha com número confirmado, declarado ou ausente.

### Backend

- Executar a suíte existente para verificar a compatibilidade do envio.

### Conferência visual

- Conferir o alinhamento ao lado de Bairro no desktop e o empilhamento no celular. Comparar a posição dos campos antes e depois de marcar **Microchipado**.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
git diff --check
```

## Riscos e pontos de atenção

- O formulário público compartilha componentes com o balcão. Restringir a mudança de apresentação à entrada pública.
- Na troca do animal cadastrado, o campo deve usar o estado da ficha atual e descartar uma declaração que pertença à seleção anterior.

## Perguntas em aberto

Nenhuma.

## Critérios de aceite

- Animal novo ou cadastrado sem número tem o campo visível, com edição controlada pelo checkbox.
- Marcar ou desmarcar mantém a posição dos campos vizinhos. O asterisco aparece somente quando o número é obrigatório.
- Fichas com número mostram o valor e seu estado correto em um campo somente para leitura.
- As validações de formato, o isolamento por animal e o fluxo de envio passam nos testes.

## Observações para a skill `implementar`

- Seguir este plano e `AGENT.md`.
- Remover a renderização pública substituída e atualizar os testes correspondentes.
