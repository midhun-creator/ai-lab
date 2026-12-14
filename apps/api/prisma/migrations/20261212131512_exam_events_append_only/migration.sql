-- The proctoring log is evidence: rows are never edited. (They go only when their exam or
-- course is deleted, by cascade.)
CREATE FUNCTION exam_events_block_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'exam_events is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER exam_events_no_update
  BEFORE UPDATE ON "exam_events"
  FOR EACH ROW EXECUTE FUNCTION exam_events_block_update();
