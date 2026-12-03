ALTER TABLE runs ADD COLUMN mode text NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo', 'duel', 'duo'));
ALTER TABLE runs ADD COLUMN match_id uuid;
ALTER TABLE runs ADD CONSTRAINT run_match_seat UNIQUE (match_id, account_id);
ALTER TABLE runs ADD CONSTRAINT online_match_id CHECK ((mode = 'solo') = (match_id IS NULL));

DROP INDEX one_active_solo;
CREATE UNIQUE INDEX one_active_solo ON runs(account_id) WHERE status = 'active' AND mode = 'solo';
