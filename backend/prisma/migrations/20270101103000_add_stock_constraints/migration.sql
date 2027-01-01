-- Idempotent follow-up for databases that applied the original init
-- migration before these constraints existed.
-- Fresh databases already receive both objects from 20270101094312_init.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'valid_product_stock'
  ) THEN
    ALTER TABLE "Product"
    ADD CONSTRAINT "valid_product_stock"
    CHECK (
      "availableStock" >= 0
      AND "availableStock" <= "totalStock"
      AND "totalStock" >= 0
    );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "one_active_reservation_per_user"
ON "Reservation" ("userId")
WHERE "status" = 'ACTIVE';


ALTER TABLE "Product"
DROP CONSTRAINT IF EXISTS "valid_product_stock";

ALTER TABLE "Product"
ADD CONSTRAINT "valid_product_stock"
CHECK (
    "availableStock" >= 0
    AND "availableStock" <= "totalStock"
);

CREATE UNIQUE INDEX IF NOT EXISTS
"one_active_reservation_per_user"
ON "Reservation" ("userId")
WHERE "status" = 'ACTIVE';