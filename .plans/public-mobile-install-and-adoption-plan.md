# Plano de implementação — Instalação e adoção no portal público

## Origem

- Especificação: revisão da instalação, do layout no iPhone e da galeria de adoção discutida na conversa.
- Data: 2026-12-12.
- Classificação: `fullstack`, com frontend e API restritos à experiência pública.

## Resumo

Levar o convite de instalação do app web ao topo da página inicial. Ajustar a grade e a ficha de adoção em telas pequenas. Exibir na ficha pública raça, vacinação e vermifugação já registradas no perfil do animal vinculado à adoção.

Na revisão local com dados fictícios em Chromium, a grade exibiu uma coluna a 320, 390 e 430 px. A 390 px, um card mediu aproximadamente 378 px de altura e o aviso inferior 91 px. O formulário de interesse recebeu foco no primeiro campo ao abrir. A validação de áreas seguras, teclado e instalação no Safari será feita em iPhone real.

## Escopo

### Dentro do escopo

- Faixa de instalação na página inicial pública e instruções específicas do Safari.
- Grade pública, fotos, identificação no card, ficha e formulário público de interesse.
- Dados públicos da ficha na galeria e no link compartilhado, com preservação das informações após o envio de interesse.

### Fora do escopo

- Painel administrativo, área autenticada e editor de cadastro.
- Regras de publicação de animais, processo de adoção e serviços de atendimento.
- Distribuição em lojas de aplicativos.

## Leitura de contexto

- `AGENT.md`.
- Revisão da interface pública e do cadastro de adoção na conversa.
- `src/features/public-home/public-home.tsx`, `pwa-install-prompt.tsx`, `public-adoptions.tsx` e `use-public-adoptions.ts`.
- `src/features/adoption/adoption-animal-card.tsx`, `adoption-photo-carousel.tsx`, `adoption-model.ts` e `adoption-animal-editor.tsx`.
- `src/styles.css`, `index.html`, `public/manifest.webmanifest` e `public/apple-touch-icon.png`.
- `backend/src/repositories/adoption-share.js`, `backend/src/services/adoption-public-view.js`, `backend/src/services/registered-animals/adoption-animal.js` e rotas públicas em `backend/src/routes/adoptions.js` e `backend/src/routes/adoption-share.js`.

## Impacto por área

### Frontend

A página inicial recebe uma faixa compacta antes do cabeçalho, com o ícone de pata existente, o nome CastraGestão, uma ação e um botão de fechar. A faixa entra do topo no fluxo da página e respeita a preferência de movimento reduzido. A ação acompanha a capacidade do navegador e o fechamento continua registrado conforme a preferência atual.

A galeria pública recebe colunas próprias com base na largura disponível. Reutilizar o card, o carrossel, os filtros e a paginação. A ficha pública recebe uma única área de rolagem em telas pequenas, com foco inicial acessível e teclado recolhido até a interação com um campo. Preservar o comportamento de fechamento, a navegação por teclado e a ação de voltar.

Exibir na ficha apenas os novos campos públicos informados. Preservar os detalhes carregados quando o retorno do envio de interesse atualizar a lista.

### Backend

Ampliar a consulta e a projeção pública da galeria e da ficha compartilhada. Ler raça, vacinação e vermifugação do perfil registrado do animal vinculado à adoção, com escopo do município e vínculo confirmado conforme o padrão existente. Projetar apenas os campos permitidos. Tratar a falta de vínculo ou de informação como campo ausente e preservar a compatibilidade de fichas antigas.

### Banco de dados

As informações já existem nas colunas e nos metadados do animal vinculado. O impacto previsto é na leitura dos dados, com seleção restrita aos animais da página ou ao animal do link.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/public-home/public-home.tsx`
- `src/features/public-home/pwa-install-prompt.tsx`
- `src/features/public-home/public-adoptions.tsx`
- `src/features/public-home/use-public-adoptions.ts`
- `src/styles.css`
- `backend/src/repositories/adoption-share.js`
- `backend/src/services/adoption-public-view.js`
- Testes existentes da galeria e do link compartilhado, incluindo `src/features/public-home/use-public-adoptions.test.ts` e `backend/test/adoption-share.test.js`.

## O que será removido

- Posicionamento fixo inferior do aviso e regras responsivas exclusivas da versão flutuante.
- Classe de grade compartilhada na marcação da galeria pública. A grade pública recebe sua própria regra e o componente compartilhado continua atendendo ao painel.
- Efeito de foco automático no primeiro campo do formulário de interesse e referências que ficarem sem uso. Preservar o foco acessível de entrada no diálogo e a restauração ao fechar.

## Estratégia de implementação

1. Mover o convite de instalação para o início da página pública. Usar uma faixa fechável com o ícone existente e exibi-la conforme a capacidade de instalação e a preferência registrada. Usar “Instalar app” para o evento nativo e “Como instalar” para orientar quem está no Safari a usar Compartilhar e Adicionar à Tela de Início. Confirmar que o evento nativo é descartado depois de usado, inclusive em caso de recusa.
2. Ajustar a grade pública a partir da largura necessária para imagem, nome e controles. Em largura suficiente, usar duas colunas no celular. Abaixo desse ponto, usar uma coluna com card compacto. Exercitar fotos com um ou mais itens, nomes longos, filtros e carregamento de páginas.
3. Ajustar a ficha e o formulário público de interesse para a área visível do celular. Revisar as áreas seguras quando aplicável e a rolagem com barras do Safari e teclado variando de altura. Conferir abertura pela foto, pela ação de adoção e pelo link compartilhado.
4. Acrescentar a projeção pública de raça, vacinação e vermifugação às consultas de galeria e ficha compartilhada. Usar as origens e estruturas de cadastro já existentes. Evitar consultas individuais por item. Preservar os detalhes do animal na atualização da lista pelo retorno do formulário.
5. Executar as validações do projeto e conferir a experiência em iPhone real, Chrome Android e desktop.

## Regras de negócio identificadas

- A faixa é um convite opcional da página inicial pública. A ação de instalação depende do navegador. O app aberto a partir da Tela de Início dispensa o convite.
- Cada dado da ficha representa o valor informado no cadastro. Valor ausente fica omitido. Resposta negativa registrada é diferente de campo sem resposta.
- Os critérios atuais de visibilidade da adoção, paginação e disponibilidade da ação de interesse continuam sendo a base do fluxo.

## Regras multi-tenant e segurança

- Manter o escopo da galeria pelo município da adoção. Resolver a ficha compartilhada pelo vínculo já validado no backend.
- Consultar o perfil do animal somente quando ligado à adoção e ao mesmo município, inclusive ao recuperar para link compartilhado.
- A projeção adicional contém somente raça, vacinação e vermifugação. Metadados completos, microchip, prontuário e dados pessoais ficam fora do contrato público.
- Manter a seleção eficiente por página e as consultas parametrizadas segundo `AGENT.md`.

## Validações necessárias

- Faixa fechada em visita posterior, abertura em modo app, evento nativo disponível e cancelado, instruções do Safari e navegador sem ação compatível.
- Grade em 320, 390 e 430 px, largura de tablet e desktop, nomes longos, fotos com proporções diferentes e texto ampliado.
- Ficha com zoom do navegador permitido, rolagem, teclado, fechamento, navegação de volta, data da visita e envio.
- Fichas completas e antigas, link compartilhado, campos vazios, resposta negativa registrada, vínculo de outro município e atualização da galeria após interesse.

## Testes necessários

### Frontend

- Cobrir a ação e a visibilidade da faixa conforme o estado de instalação e fechamento.
- Cobrir renderização condicional dos novos dados e preservação dos detalhes na atualização após interesse.

### Backend

- Cobrir a projeção da galeria e da ficha compartilhada com vínculo válido no mesmo município.
- Verificar campos ausentes em fichas antigas ou vínculos incompatíveis e verificar a lista de campos públicos da resposta.

### Conferência manual

- Firefox ou Chromium para revisão responsiva e desktop. Chrome Android para confirmar a ação de instalação.
- Safari em iPhone real e portal aberto pela Tela de Início. Verificar retrato e paisagem, rolagem da galeria, áreas seguras e alcance do botão de envio com o teclado aberto.

## Comandos de validação

```text
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- O modo de exibição indica que o portal foi aberto como app. O Safari em aba comum pode não revelar uma instalação anterior. Preservar a preferência de fechamento.
- A largura efetiva do card depende do conteúdo e das margens. Escolher a transição entre uma e duas colunas pela legibilidade e área de toque.
- A altura disponível muda com as barras e o teclado do iPhone. A emulação de dimensões em Chromium cobre parte do layout. A validação em Safari real cobre o comportamento do sistema.
- Dados do perfil registrado exigem projeção pública restrita e vínculo com o mesmo município. Animais sem perfil associado continuam com os dados básicos.

## Perguntas em aberto

Nenhuma decisão bloqueia o plano. A largura de transição da grade será definida durante a implementação com base nos cards reais.

## Critérios de aceite

- A faixa de instalação aparece no topo da página inicial em condições elegíveis, pode ser fechada e deixa o conteúdo acessível. A ação abre a confirmação nativa quando disponível ou mostra as instruções do Safari.
- A galeria pública exibe o nome dos animais e adapta suas colunas sem rolagem horizontal ou ações espremidas. Fotos, filtros, paginação e compartilhamento funcionam.
- A ficha e o envio de interesse funcionam em Safari no iPhone com o teclado aberto e quando o portal é acessado pela Tela de Início.
- A ficha mostra raça, vacinação e vermifugação informadas na galeria e no link compartilhado, inclusive após a atualização pelo envio de interesse. Fichas antigas continuam legíveis e o escopo municipal permanece verificável.

## Observações para a skill implementar

Seguir `AGENT.md`, trabalhar em etapas pequenas e reutilizar os componentes existentes. Usar inglês para novos identificadores técnicos. Remover as regras e o efeito substituídos descritos neste plano. Validações e publicação seguem o fluxo do projeto em `main`.
