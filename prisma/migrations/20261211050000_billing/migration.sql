-- Billing history and receipts. Additive only: one nullable column.
-- The amount charged for a membership period is recorded when it is activated, so a
-- later price change never alters an old receipt.

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN "amount" INTEGER;

-- Online payments already recorded what was charged; copy it to the membership it activated.
UPDATE "Subscription" s SET "amount" = p."amount" FROM "Payment" p WHERE p."subscriptionId" = s."id" AND p."status" = 'PAID';
