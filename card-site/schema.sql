CREATE TABLE IF NOT EXISTS cards (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  number       TEXT NOT NULL DEFAULT '',
  set_code     TEXT NOT NULL DEFAULT '',
  character    TEXT NOT NULL DEFAULT '',
  rarity       TEXT NOT NULL DEFAULT '',
  finish       TEXT NOT NULL DEFAULT 'gloss' CHECK (finish IN ('matte','gloss')),
  front_key    TEXT NOT NULL,
  thumb_key    TEXT NOT NULL,
  back_key     TEXT,
  backmask_key TEXT,
  shine_key    TEXT,              -- per-card shine map made from the angled photos (front)
  back_shine_key TEXT,            -- same for the back
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cards_created ON cards(created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_cards_rarity  ON cards(rarity);
CREATE INDEX IF NOT EXISTS idx_cards_finish  ON cards(finish);
CREATE INDEX IF NOT EXISTS idx_cards_number  ON cards(number);
