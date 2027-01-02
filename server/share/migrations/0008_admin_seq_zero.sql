-- Reserve plus_seq = 0 for admin (@dan) while keeping the early_supporter badge.
-- Move any positive sequences above @dan's old slot down by 1 without violating entitlements_plus_seq.
UPDATE entitlements
SET plus_seq = -plus_seq
WHERE plus_seq > COALESCE(
  (SELECT e.plus_seq FROM entitlements e JOIN handles h ON h.account_id = e.account_id WHERE LOWER(h.handle) = 'dan' AND e.plus_seq > 0),
  999999999
);

UPDATE entitlements
SET plus_seq = 0
WHERE account_id IN (SELECT account_id FROM handles WHERE LOWER(handle) = 'dan');

UPDATE entitlements
SET plus_seq = (-plus_seq) - 1
WHERE plus_seq < 0;

INSERT OR IGNORE INTO account_badges (account_id, badge_id, granted_at, granted_by)
SELECT h.account_id, 'early_supporter', CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'system'
FROM handles h
JOIN entitlements e ON e.account_id = h.account_id
WHERE LOWER(h.handle) = 'dan' AND e.plus_active = 1;
