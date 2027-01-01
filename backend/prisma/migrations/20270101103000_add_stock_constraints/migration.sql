-- Enforce non-negative available stock that never exceeds total stock.
ALTER TABLE "Product"
ADD CONSTRAINT "valid_product_stock"
CHECK (
  "availableStock" >= 0
  AND "availableStock" <= "totalStock"
  AND "totalStock" >= 0
);

-- A user may hold only one ACTIVE reservation at a time.
CREATE UNIQUE INDEX "one_active_reservation_per_user"
ON "Reservation" ("userId")
WHERE "status" = 'ACTIVE';
