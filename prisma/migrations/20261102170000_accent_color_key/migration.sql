-- F1-10 (decisión PM, PR #22): accentColor guarda la CLAVE de ACCENTS, no un hex.
UPDATE "UserPreference" SET "accentColor" = CASE lower("accentColor")
    WHEN '#4f46e5' THEN 'indigo'
    WHEN '#2563eb' THEN 'blue'
    WHEN '#7c3aed' THEN 'violet'
    WHEN '#047857' THEN 'emerald'
    WHEN '#be123c' THEN 'rose'
    WHEN '#b45309' THEN 'amber'
    WHEN 'indigo' THEN 'indigo'
    WHEN 'blue' THEN 'blue'
    WHEN 'violet' THEN 'violet'
    WHEN 'emerald' THEN 'emerald'
    WHEN 'rose' THEN 'rose'
    WHEN 'amber' THEN 'amber'
    ELSE 'indigo'
END;

ALTER TABLE "UserPreference" ALTER COLUMN "accentColor" SET DEFAULT 'indigo';

-- Mantener sincronizado con ACCENTS (lo comprueba tests/integration/appearance.test.ts).
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_accentColor_check"
    CHECK ("accentColor" IN ('indigo', 'blue', 'violet', 'emerald', 'rose', 'amber'));
