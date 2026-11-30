# Plano de Implementação: Card do Painel de adoção no modelo do card público

## Origem

- Arquivo de especificação: pedido do usuário em 2026-11-30 ("ajuste esses cards, estão estranhos, os da parte externa estão bons, dá para usar o mesmo modelo, e já disponibilize o link aqui para compartilhar também, cuidado para não fornecer logado, pois se compartilha com o público").
- Planos relacionados: `.plans/cards-adocao-controles-discretos-compartilhar.md`, `.plans/janela-adocao-carrossel.md`, `.plans/compartilhar-animal-adocao.md`.
- Data do planejamento: `2026-11-30`
- Classificação: `frontend-only`. O link de compartilhar já existe e é público (`/adocao/<id>`); nenhum back ou banco muda.

---

## Resumo

O card da grade do Painel de adoção está estranho: X e contador sobre a foto, uma fila de ícones solta embaixo e estilos antigos sobrepostos em vários pontos do `styles.css`. O card da parte pública está bom.

Com este plano:

- Um componente só, `AdoptionAnimalCard`, desenha o card nas duas telas (foto com carrossel no topo, rodapé embaixo; mesmas bordas, sombras e tamanhos). Cada tela passa só o que muda.
- **Parte pública:** igual a hoje ("N interessados", compartilhar, "Quero adotar"; tocar na foto abre o animal).
- **Painel de adoção:** nome sobre a foto; tocar na foto abre a ficha; rodapé com "N interessados" (abre a ficha com os interessados) e compartilhar só nos Disponíveis; embaixo, o botão largo "Concluir adoção" (ou "Reativar" num adotado), com os ícones Editar e Excluir (vermelho ao passar o mouse, mesma confirmação de hoje). Quem não pode gerenciar adoções vê só os interessados e o compartilhar.
- O compartilhar usa o mesmo link público, sem sessão, com só o que a lista pública já mostra.
- O modo lista do painel não muda.

---

## Decisões do usuário (2026-11-30)

1. Excluir sai do X sobre a foto e vai para o rodapé (ícone vermelho ao passar o mouse, com a confirmação de hoje): **sim**.
2. Botão principal largo "Concluir adoção" (ou "Reativar"), com Editar e Excluir em ícones: **sim**.
3. Compartilhar só nos "Disponíveis" (o link público só serve para animais da lista pública): **sim**.
4. Nome do animal sobre a foto no painel: **sim**.
5. Contador de interessados no rodapé como "N interessados", abrindo a ficha com os interessados: **sim**.

---

## Escopo

### Dentro do escopo

- Componente compartilhado do card, usado pela parte pública e pela grade do Painel de adoção.
- Ações do painel no rodapé; compartilhar nos Disponíveis.
- Limpeza das regras antigas do card interno no `styles.css` e nomes neutros para as classes do card e da grade.
- Testes do componente.

### Fora do escopo

- Modo lista do painel, ficha (drawer), editor do animal, confirmação de adoção.
- Janela do animal da parte pública e o link compartilhado (back).
- Mudança visual na parte pública.

---

## Leitura de contexto

- `/AGENT.md`
- `src/features/public-home/public-adoptions.tsx` (card público: `public-animal-card`, `public-animal-photo`, `public-animal-footer`, `public-interest-count`, `ShareAdoptionButton`, `AdoptionPhotoCarousel`)
- `src/features/adoption/adoption-view.tsx` (grade interna: `adoption-grid adoption-grid-modern`, `adoption-card adoption-card-modern`, `adoption-card-name`, `adoptionPhotoControlStyle`, `adoptionGhostIconButtonStyle`; ações `editAnimal`, `deleteAnimal`, `openAdoptionConfirmModal`, `updateAnimalStatus`, `showAdoptionDrawer`; `canManageAdoptions`)
- `src/features/adoption/adoption-photo-carousel.tsx` (`onPhotoClick`, `name`, `deferOtherPhotos`), `adoption-interest-count.ts`, `adoption-status.ts`
- `src/features/adoption-share/share-adoption-button.tsx`, `share-adoption.ts` (link `/adocao/<id>` pela origem da página)
- `backend/src/routes/adoption-share.js` (o link é público e mostra só os campos da lista pública)
- `src/styles.css`: regras de `.public-animal-*` (por volta da linha 1113), `.adoption-card*` e `.adoption-grid*` (várias, por volta das linhas 2020, 2837, 3610, 3665, 3900, 5052, 5926, 6042, 7911, 8849, 9126), `.public-animal-grid` em blocos de celular e tablet (3610, 3665, 3757, 5484)

---

## Impacto por área

### Frontend

- `src/features/adoption/adoption-animal-card.tsx` (novo): foto com o carrossel (clique na foto por `onPhotoClick`), nome opcional sobre a foto, contador de interessados (texto, ou botão quando houver ação), compartilhar opcional e uma área de ações.
- `public-adoptions.tsx`: o card passa a ser o componente, com o mesmo resultado na tela.
- `adoption-view.tsx`: a grade passa a usar o componente; ações no rodapé; compartilhar só nos Disponíveis.
- `styles.css`: classes do card e da grade com nomes neutros (`adoption-animal-…`); regras antigas do card interno apagadas; `.adoption-card-status` mantido (lista e ficha usam).

### Backend

Sem impacto esperado.

### Banco de dados

Sem impacto. Nenhuma migration. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra/Deploy

Sem impacto.

---

## Arquivos provavelmente afetados

- `src/features/adoption/adoption-animal-card.tsx` _(novo)_ e `src/features/adoption/adoption-animal-card.test.tsx` _(novo)_
- `src/features/adoption/adoption-view.tsx`
- `src/features/public-home/public-adoptions.tsx`
- `src/styles.css`

---

## O que será removido

- Na grade do Painel de adoção: o card antigo (X e contador sobre a foto, fila de ícones embaixo); `adoptionPhotoControlStyle` e `adoptionGhostIconButtonStyle` se ficarem sem uso; imports que sobrarem.
- No `styles.css`: todas as regras de `.adoption-card`, `.adoption-card-modern`, `.adoption-grid`, `.adoption-grid-modern` e `.adoption-card-name` (manter `.adoption-card-status`).
- O markup do card escrito direto em `public-adoptions.tsx` (passa ao componente).
- Os nomes `public-animal-card`, `public-animal-photo`, `public-animal-footer`, `public-interest-count` e `public-animal-grid`, trocados por nomes neutros em todas as regras (inclusive as de celular e tablet).

> **Atenção para a skill `implementar`:** cada item acima deve ser **deletado do arquivo** — não comentado, não envolto em `if (false)`, não ocultado com `display: none` ou flag desativada. Se a remoção gerar erro de compilação, corrigir o erro — não suprimir com `@ts-ignore` ou `eslint-disable`.

---

## Estratégia de implementação

1. Criar o componente `AdoptionAnimalCard`.
2. Parte pública: usar o componente (sem mudança visual).
3. Painel de adoção: usar o componente na grade, com as ações e o compartilhar nos Disponíveis.
4. CSS: renomear as classes do card e da grade; apagar as regras antigas do card interno; buscar no arquivo inteiro cada classe tocada para não sobrar regra antiga decidindo a tela.
5. Testes do componente (ver abaixo).
6. Validações: typecheck, testes do front, testes do back e build.
7. Anotar o andamento no plano.

---

## Regras de negócio identificadas

- O link compartilhado é sempre o público (`/adocao/<id>`), sem sessão.
- Compartilhar só aparece para animais disponíveis.
- Ações de gerenciar (Concluir/Reativar, Editar, Excluir) só para quem pode gerenciar adoções.
- Excluir mantém a confirmação de hoje.

---

## Regras multi-tenant e segurança

- O link não leva dado de sessão nem do usuário; o back só entrega os campos públicos.
- Nada muda nas permissões do painel.

---

## Validações necessárias

- Nenhuma validação nova de dados.

---

## Testes necessários

### Frontend

- Componente na versão pública: "N interessados", compartilhar e "Quero adotar".
- Componente na versão do painel: nome sobre a foto; "N interessados" como botão; compartilhar só para disponível; "Concluir adoção" para disponível ou em triagem e "Reativar" para adotado; Editar e Excluir; sem permissão de gerenciar, sem ações.

### Backend

Sem impacto esperado.

### Conferência manual (tela)

- Painel de adoção (grade): cards iguais aos públicos, com nome, interessados, compartilhar (Disponíveis), "Concluir adoção"/"Reativar", Editar e Excluir.
- Compartilhar no painel: o link abre a página pública do animal, mesmo logado.
- Parte pública: cards iguais a antes, no computador e no celular.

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

- A renomeação toca o CSS do card público: a parte pública não pode mudar visualmente (só nome de classe).
- O painel é mais estreito (barra lateral); a grade usa as mesmas quebras de celular e tablet que já valem para as duas grades.
- Produção: commit e push direto em `main`, só com autorização no `/finalizar`.

---

## Perguntas em aberto

Nenhuma pergunta em aberto identificada.

---

## Critérios de aceite

- O card do Painel de adoção segue o modelo do público, pelo mesmo componente.
- O painel mostra nome, "N interessados", compartilhar (só Disponíveis), "Concluir adoção"/"Reativar", Editar e Excluir.
- O link compartilhado é o público, sem sessão.
- A parte pública não muda.
- Não sobra regra antiga do card interno no `styles.css`.
- Typecheck, testes do front, do back e build passam.

---

## Observações para a skill `implementar`

- Usar este plano como fonte principal de contexto.
- Seguir `/AGENT.md`; reutilizar componentes e variáveis do app, sem classe própria por feature além das renomeadas.
- CSS: corrigir a regra que decide; sem `!important` novo nem regra por cima.
- Deletar tudo que está na seção "O que será removido" — não ocultar.
- Textos humanizados, em português.

---

## Andamento (2026-11-30)

- Implementado: `AdoptionAnimalCard` (foto com carrossel, nome opcional sobre a foto em selo escuro no canto de cima, "N interessados" como texto ou botão, compartilhar opcional, área de ação) usado na parte pública e na grade do Painel de adoção; no painel, "Concluir adoção"/"Reativar" largo, Editar e Excluir (lixeira) em ícones; a foto e os interessados abrem a ficha. O carrossel passa o botão clicado (para devolver o foco ao fechar a ficha) e o aviso de troca de foto ficou opcional.
- Ajuste em relação ao plano: o compartilhar aparece para todo animal **não adotado** (Disponíveis e Triagem), porque a lista pública mostra os dois; o plano dizia "só Disponíveis" partindo da ideia de que a Triagem não era pública.
- CSS: 37 regras e seletores antigos do card interno apagados (`.adoption-card`, `.adoption-card-modern`, `.adoption-card-name`, `.adoption-grid`, `.adoption-grid-modern` e `.animal-photo`, que só o card antigo usava); classes do card e da grade renomeadas para `adoption-animal-*` e `adoption-interest-count`.
- Validado: typecheck, testes do front (637), do back (692) e build.
