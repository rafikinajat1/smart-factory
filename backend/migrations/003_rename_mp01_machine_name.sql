-- Migration 003 : Retirer le suffixe "(Machine X)" du nom affiché de MP-01

UPDATE machines
SET name = 'Motopompe MP-01',
    updated_at = NOW()
WHERE machine_id = 'MP-01'
  AND name = 'Motopompe MP-01 (Machine X)';
