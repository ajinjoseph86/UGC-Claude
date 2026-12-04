-- Only for a database created before shine maps existed (npm run db:upgrade:remote).
ALTER TABLE cards ADD COLUMN shine_key TEXT;
ALTER TABLE cards ADD COLUMN back_shine_key TEXT;
