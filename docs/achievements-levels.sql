-- Read-only: how many profiles reach each achievement level.
WITH obs AS (
  SELECT o.profile_id, o.species_id, o.territory_id, o.date_time,
         left(i.path, 12) AS family
  FROM myapi_observation o
  JOIN api_taxon t ON t.id = o.species_id AND t.active
  LEFT JOIN parsers_ioctaxon i ON i.id = t.ioc_taxon_id
),
photo AS (  -- simplified: without the duplicate and EXIF date checks
  SELECT o.profile_id, count(DISTINCT o.species_id) AS n
  FROM myapi_observationphoto p
  JOIN myapi_observation o ON o.id = p.observation_id
  WHERE p.moderation_status = 'ok' AND NOT p.rating_excluded
  GROUP BY 1
),
weeks AS (
  SELECT DISTINCT profile_id, date_trunc('week', date_time)::date AS w
  FROM obs WHERE date_time IS NOT NULL
),
runs AS (
  SELECT profile_id, count(*) AS n
  FROM (SELECT profile_id, w,
               w - 7 * (row_number() OVER (PARTITION BY profile_id ORDER BY w))::int AS grp
        FROM weeks) x
  GROUP BY profile_id, grp
),
yearly AS (
  SELECT profile_id, count(DISTINCT species_id) AS n
  FROM obs WHERE date_time >= '2026-01-01' AND date_time < '2027-01-01' GROUP BY 1
),
value AS (
  SELECT 'species' AS chain, profile_id, count(DISTINCT species_id) AS n FROM obs GROUP BY 2
  UNION ALL SELECT 'countries', profile_id, count(DISTINCT territory_id) FROM obs GROUP BY 2
  UNION ALL SELECT 'families', profile_id, count(DISTINCT family) FROM obs GROUP BY 2
  UNION ALL SELECT 'year_species 2026', profile_id, n FROM yearly
  UNION ALL SELECT 'photo_species', profile_id, n FROM photo
  UNION ALL SELECT 'weeks', profile_id, max(n) FROM runs GROUP BY 2
),
levels(chain, level) AS (
  SELECT 'species', unnest(ARRAY[1,5,10,25,50,100,150,200,300,500,750,1000])
  UNION ALL SELECT 'year_species 2026', unnest(ARRAY[10,25,50,100,150,200,300])
  UNION ALL SELECT 'photo_species', unnest(ARRAY[1,5,10,25,50,100,250])
  UNION ALL SELECT 'countries', unnest(ARRAY[2,3,5,10,20,50])
  UNION ALL SELECT 'families', unnest(ARRAY[5,10,25,50,100])
  UNION ALL SELECT 'weeks', unnest(ARRAY[2,3,4,8,12,26,52])
)
SELECT l.chain, l.level, count(v.profile_id) AS profiles
FROM levels l LEFT JOIN value v ON v.chain = l.chain AND v.n >= l.level
GROUP BY 1, 2 ORDER BY 1, 2;
