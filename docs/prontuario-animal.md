# Prontuário e Histórico do animal

A pesquisa da equipe usa o menu Prontuário e o campo de busca do topo. A consulta usa o município selecionado para a administração global e o município da sessão para os demais usuários. Os resultados e a ficha usam o ID do animal. O histórico da área do tutor exige titularidade atual.

## Permissões

- `prontuario` em Menus autoriza a consulta pela equipe do município. A administração global usa o município selecionado. O administrador municipal sem grupo mantém acesso de consulta.
- `prontuario_editar` no grupo municipal autoriza o registro de atendimentos quando o usuário também pode consultar o prontuário. A escrita requer CRMV cadastrado no usuário.
- A receita continua numerada pelo fluxo de procedimentos vigente. A identificação gravada na emissão é uma fotografia dos dados do profissional naquele momento.

## API

| Método | Caminho | Uso |
|---|---|---|
| POST | `/api/animals/search` | Equipe. Corpo com município selecionado, busca, filtro `confirmed` ou `unconfirmed` e cursor. CPF completo aparece nesta resposta autorizada. |
| GET | `/api/animals/:id/history` | Projeção de equipe ou tutor. A primeira página inclui o resumo e as referências de documentos. A equipe recebe também os medicamentos registrados em atendimentos do município, inclusive de páginas anteriores da linha do tempo. O cursor continua apenas os eventos do mesmo animal. |
| GET | `/api/animals/:id/history/documents/:requestId/:attachmentId` | Download autorizado de um documento de solicitação vinculada ao animal. |
| POST | `/api/animals/:id/clinical-visits` | Equipe com permissão de escrita e CRMV. O cliente fornece um UUID de atendimento para permitir nova tentativa sem gerar eventos duplicados. Autor e CRMV vêm do servidor. |
| GET | `/api/auth/users/:id/professional-registry` | Leitura do CRMV por quem pode editar o cadastro do usuário. A gravação usa o cadastro existente de usuários. |

A tela de Relatórios exporta o relatório operacional. Minhas solicitações mantém os detalhes e documentos próprios de cada pedido. Meus animais gera o PDF Histórico do animal. A ficha clínica gera o PDF Prontuário.

## Conferência de vínculos antigos

A migração `2026-12-03-animal-clinical-records.sql` preenche vínculos comprovados por referências explícitas do cadastro, município e origem. Fichas autônomas de adoção sem chip e sem vínculo prévio ganham um animal próprio. Os vínculos incertos ficam para conferência. Com acesso autorizado, usar as consultas abaixo para levantar as pendências por município, preservando os registros existentes.

```sql
SELECT d.id, d.municipality_id, d.status
FROM adoptions d
WHERE d.animal_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM animal_records r
  WHERE r.animal_id=d.animal_id AND r.municipality_id=d.municipality_id
)
ORDER BY d.municipality_id, d.id;

SELECT r.id, r.municipality_id, slot.ord
FROM requests r
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(r.animals) = 'array' THEN r.animals ELSE '[]'::jsonb END
) WITH ORDINALITY AS slot(animal, ord)
WHERE jsonb_typeof(slot.animal) = 'object'
  AND COALESCE(slot.animal->>'id', '') = ''
ORDER BY r.municipality_id, r.id, slot.ord;

SELECT id, animal_id, active
FROM animal_tutors
WHERE municipality_id IS NULL
ORDER BY animal_id, id;
```

Conferir esses resultados e as contagens de vínculos antes e depois, primeiro em uma base de teste representativa. As rotas antigas e os leitores de receitas anteriores dependem da verificação de consumidores externos e do acervo antes da retirada.
