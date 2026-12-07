# Revisão da Adoção

## Origem e classificação

Escopo de adoção colado no chat e correções posteriores, aprovadas em 07/12/2026. Frontend e controle de acesso da configuração municipal no backend. A migração de adoção existente cobre os dados legados.

## Escopo

1. Alinhar a barra ao padrão de Solicitações. Reaproveitar painel, grupos, contagens e filtros imediatos. Organizar a ação de cadastro e manter atalho, ordenação e modos de visualização compactos.
2. Mostrar todos os registros filtrados por rolagem nos dois modos internos. Na galeria, buscar novos lotes automaticamente ao alcançar o fim. Preservar a paginação da API, o isolamento e a ordem. Reiniciar a busca ao trocar filtros ou município.
3. Mover a visibilidade pública dos animais em adoção para Dados gerais do município. Usar a permissão municipal de Dados gerais para ler e alterar a configuração e preservar a auditoria existente.
4. Validar que registrar interesse preserva o status. Conferir seleção, início, cancelamento com motivo, conclusão preenche os dados do interessado, histórico e status dos demais interessados. Confirmar a migração existente de Triagem sem apagar interesses.

## Remoções

- Seletor, rodapé e estado da paginação da tela interna de Adoção.
- Botão Carregar mais na galeria. Oferecer nova tentativa quando houver falha na busca.
- Controle de publicação da galeria dentro do painel de filtros e CSS redundante da barra.

## Implementação e validação

- Ajustar `adoption-view.tsx`, `filters-toolbar.tsx`, `public-adoptions.tsx`, `use-public-adoptions.ts` e os estilos correspondentes.
- Integrar a configuração à tela municipal em `App.tsx` e proteger o endpoint em `backend/src/routes/adoptions.js`.
- Atualizar as verificações do catálogo e da galeria. Conferir 0, 24, 30 e mais de 100 registros. Exercitar status, filtros, isolamento e rolagem visual em desktop e celular.
- Rodar typecheck, testes de frontend e backend, build e diff check. Finalizar e publicar antes da entrega do Buscão.

O Buscão segue em plano próprio. Migrations não devem ser executadas sem confirmação explícita, pois o ambiente pode apontar para produção.
