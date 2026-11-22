-- Stage 1 schema: one jsonb document table for every Base44 entity.
--
-- Every entity record lives in `records`. `data` holds the whole record exactly as
-- the Base44 API returns it (id, created_date, updated_date, created_by included);
-- the typed columns are copies kept by a trigger, for indexing and inspection only.
-- `seq` is insertion order, which is the tie-break the in-memory store uses.
--
-- Runs with search_path set to the target schema (server/db/migrate.js).

CREATE TABLE IF NOT EXISTS records (
  entity        text        NOT NULL,
  id            text        NOT NULL,
  seq           bigserial   NOT NULL,
  data          jsonb       NOT NULL,
  created_date  timestamptz,
  updated_date  timestamptz,
  created_by    text,
  PRIMARY KEY (entity, id)
);

CREATE INDEX IF NOT EXISTS records_entity_seq_idx ON records (entity, seq);
CREATE INDEX IF NOT EXISTS records_data_gin_idx ON records USING gin (data);

-- Parse a timestamp, returning NULL instead of failing on junk.
CREATE OR REPLACE FUNCTION tc_try_timestamptz(value text) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
BEGIN
  IF value IS NULL OR value = '' THEN
    RETURN NULL;
  END IF;
  RETURN value::timestamptz;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION tc_records_sync_columns() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  NEW.created_date := tc_try_timestamptz(NEW.data ->> 'created_date');
  NEW.updated_date := tc_try_timestamptz(NEW.data ->> 'updated_date');
  NEW.created_by := NEW.data ->> 'created_by';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS records_sync_columns ON records;
CREATE TRIGGER records_sync_columns
  BEFORE INSERT OR UPDATE OF data ON records
  FOR EACH ROW EXECUTE FUNCTION tc_records_sync_columns();

-- Everything the local server would have sent to the outside world (emails, SMS,
-- LLM prompts, uploads, blocked HTTP requests). Nothing in here was delivered.
CREATE TABLE IF NOT EXISTS dev_outbox (
  id          bigserial   PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  kind        text        NOT NULL,   -- integration | fetch | invite | auth
  name        text        NOT NULL,   -- e.g. Core.SendEmail, POST api.resend.com
  actor       text,                   -- user email / id, or 'service'
  payload     jsonb,
  result      jsonb
);

CREATE INDEX IF NOT EXISTS dev_outbox_kind_idx ON dev_outbox (kind, created_at);
