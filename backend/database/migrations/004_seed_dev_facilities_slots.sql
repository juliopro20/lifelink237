-- Development seed: base facilities + upcoming donation slots for local testing.
-- Idempotent: safe to re-run (INSERT IGNORE on unique facility_code / slot time tuple).

INSERT IGNORE INTO bb_facilities
  (facility_id, facility_code, facility_name, facility_type, region, city, address_line, latitude, longitude)
VALUES
  (1, 'LL-DOU-01', 'Douala Central Blood Bank', 'BLOOD_BANK', 'LITTORAL', 'Douala', 'Bonanjo, Douala', 4.051100, 9.767900),
  (2, 'LL-DOU-02', 'Deido District Hospital Blood Bank', 'BLOOD_BANK', 'LITTORAL', 'Douala', 'Deido, Douala', 4.062800, 9.698100),
  (3, 'LL-BUE-01', 'Buea Regional Hospital Blood Bank', 'BLOOD_BANK', 'SOUTH_WEST', 'Buea', 'Buea Town, Buea', 4.152700, 9.241000);

INSERT IGNORE INTO bb_donation_slots (facility_id, slot_start, slot_end, capacity, booked_count, is_active)
SELECT 1,
       TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL seq.d DAY), tm.slot_start),
       TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL seq.d DAY), tm.slot_end),
       5, 0, TRUE
FROM (
  SELECT 1 AS d UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
  UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
) seq
CROSS JOIN (
  SELECT '08:00:00' AS slot_start, '09:00:00' AS slot_end
  UNION ALL SELECT '10:00:00', '11:00:00'
  UNION ALL SELECT '14:00:00', '15:00:00'
) tm;
