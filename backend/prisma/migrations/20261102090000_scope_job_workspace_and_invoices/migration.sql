CREATE TABLE "JobWorkspace" (
  "userId" TEXT NOT NULL,
  "cvData" JSONB,
  "preferences" JSONB,
  "listings" JSONB NOT NULL DEFAULT '[]',
  "summary" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "JobWorkspace_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "JobWorkspace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE "GroceryInvoiceItem" ADD COLUMN "userId" TEXT;
CREATE INDEX "GroceryInvoiceItem_userId_invoiceId_isProcessed_idx" ON "GroceryInvoiceItem"("userId", "invoiceId", "isProcessed");
ALTER TABLE "GroceryInvoiceItem" ADD CONSTRAINT "GroceryInvoiceItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
