import { AnimalRecordType } from "../../../shared/animal-history-contract.js";

export async function listMunicipalAnimals(client, { municipalityId, query, chip, cpf, microchip, cursor, limit }) {
  const { rows } = await client.query(`SELECT a.*, t.tutor_name,t.cpf
    FROM animals a
    LEFT JOIN LATERAL (
      SELECT x.tutor_name,x.cpf FROM animal_tutors x
      WHERE x.animal_id=a.id AND x.municipality_id=$1 AND x.active
      ORDER BY x.started_at DESC NULLS LAST,x.created_at DESC NULLS LAST,x.id DESC LIMIT 1
    ) t ON TRUE
    WHERE EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id=a.id AND r.municipality_id=$1)
    AND ($2::uuid IS NULL OR a.id > $2::uuid)
    AND ($3='' OR strpos(lower(COALESCE(a.name,'')),lower($3))>0
      OR strpos(lower(COALESCE(t.tutor_name,'')),lower($3))>0
      OR ($4<>'' AND ($4=a.microchip OR $4=a.metadata->>'declaredMicrochip'))
      OR ($5<>'' AND $5=regexp_replace(COALESCE(t.cpf,''),'[^0-9]','','g')))
    AND ($6='' OR ($6='confirmed' AND nullif(a.microchip,'') IS NOT NULL)
      OR ($6='unconfirmed' AND nullif(a.microchip,'') IS NULL))
    ORDER BY a.id LIMIT $7`, [municipalityId, cursor || null, query, chip, cpf, microchip, limit + 1]);
  return { rows: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}

export async function historyTutors(client, { id, municipalityId, userId }) {
  const { rows } = await client.query(`SELECT id,tutor_name,tutor_email,cpf,phone,address,neighborhood,city,state,cep,active,started_at,ended_at
    FROM animal_tutors WHERE animal_id=$1 AND municipality_id=$2
    AND ($3::uuid IS NULL OR user_id=$3)
    ORDER BY active DESC,started_at DESC NULLS LAST,created_at DESC NULLS LAST,id DESC`,
  [id, municipalityId, userId || null]);
  return rows;
}

const linkedToAnimal = `(
  r.animal_id=$1 OR COALESCE(r.animals,'[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id',$1::uuid::text))
  OR EXISTS (SELECT 1 FROM animal_records ar WHERE ar.animal_id=$1 AND ar.municipality_id=$2 AND ar.request_id=r.id)
)`;

export async function historyRequests(client, { id, municipalityId, userId }) {
  const { rows } = await client.query(`SELECT r.id,r.protocol,r.request_type,r.status,r.animal_id,r.animals,
      r.workflow_data,r.schedule_date,r.schedule_location_name,r.schedule_address,r.schedule_address_url,
      r.created_at,r.updated_at,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'attachmentId',d->>'attachmentId','name',COALESCE(d->>'fileName',d->>'documentName'),
        'documentName',d->>'documentName','documentId',d->>'documentId',
        'id',d->>'id','kind',d->>'kind','source',d->>'source','status',d->>'status'))
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.documents)='array' THEN r.documents ELSE '[]'::jsonb END) d
        WHERE nullif(d->>'attachmentId','') IS NOT NULL),'[]') AS documents
    FROM requests r WHERE r.municipality_id=$2 AND ($3::uuid IS NULL OR r.tutor_id=$3) AND ${linkedToAnimal}
    ORDER BY r.created_at DESC,r.id DESC`, [id, municipalityId, userId || null]);
  return rows;
}

export async function historyEntries(client, { id, municipalityId, userId, before, limit }) {
  const { rows } = await client.query(`WITH events AS (
    SELECT 'record:' || a.id::text AS id,a.record_type AS type,a.title,a.notes,a.request_id,r.protocol,r.status,
      COALESCE(a.occurred_at,a.created_at) AS occurred_at,u.name AS author,a.data->>'adoption_id' AS adoption_id,
      CASE WHEN $3::uuid IS NULL AND a.record_type=$6 THEN a.data ELSE NULL END AS clinical
    FROM animal_records a
    LEFT JOIN requests r ON r.id=a.request_id AND r.municipality_id=$2
    LEFT JOIN users u ON u.id=a.created_by
    WHERE a.animal_id=$1 AND a.municipality_id=$2
      AND ($3::uuid IS NULL OR (a.record_type<>$6 AND r.tutor_id=$3))
      AND (a.record_type<>ALL($7::text[]) OR r.id IS NULL)
    UNION ALL
    SELECT 'request:' || r.id::text,r.request_type,'Solicitação aberta',NULL,r.id,r.protocol,r.status,r.created_at,NULL,NULL,NULL
    FROM requests r WHERE r.municipality_id=$2 AND ($3::uuid IS NULL OR r.tutor_id=$3) AND ${linkedToAnimal}
  )
  SELECT *, to_char(COALESCE(occurred_at,'0001-01-01'::timestamptz) AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at FROM events
  WHERE $4::jsonb IS NULL OR (COALESCE(occurred_at,'0001-01-01'::timestamptz),id) < (($4::jsonb->>'at')::timestamptz,$4::jsonb->>'id')
  ORDER BY COALESCE(occurred_at,'0001-01-01'::timestamptz) DESC,id DESC LIMIT $5`,
  [id, municipalityId, userId || null, before, limit + 1, AnimalRecordType.CLINICAL_VISIT,
    [AnimalRecordType.PROCEDURE_REQUEST, AnimalRecordType.DEATH_REQUEST, AnimalRecordType.TRANSFER_REQUEST]]);
  return { events: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1] : null };
}

export async function historyMedications(client, { id, municipalityId }) {
  const { rows } = await client.query(`SELECT a.id::text || ':' || medication.position::text AS id,
      COALESCE(a.occurred_at,a.created_at) AS "occurredAt",
      medication.item->>'name' AS name, COALESCE(medication.item->>'dose', '') AS dose,
      COALESCE(medication.item->>'route', '') AS route, COALESCE(medication.item->>'interval', '') AS interval,
      COALESCE(medication.item->>'duration', '') AS duration
    FROM animal_records a
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.data->'medications')='array'
      THEN a.data->'medications' ELSE '[]'::jsonb END) WITH ORDINALITY AS medication(item,position)
    WHERE a.animal_id=$1 AND a.municipality_id=$2 AND a.record_type=$3
      AND nullif(medication.item->>'name','') IS NOT NULL
    ORDER BY COALESCE(a.occurred_at,a.created_at) DESC NULLS LAST,a.id DESC,medication.position`,
  [id, municipalityId, AnimalRecordType.CLINICAL_VISIT]);
  return rows;
}

export async function historyDocument(client, { id, municipalityId, userId, requestId, attachmentId }) {
  const { rows } = await client.query(`SELECT d.item AS document FROM requests r
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.documents)='array' THEN r.documents ELSE '[]'::jsonb END) d(item)
    WHERE r.municipality_id=$2 AND ($3::uuid IS NULL OR r.tutor_id=$3)
      AND r.id=$4 AND d.item->>'attachmentId'=$5 AND ${linkedToAnimal} LIMIT 1`,
  [id, municipalityId, userId || null, requestId, attachmentId]);
  return rows[0]?.document;
}
