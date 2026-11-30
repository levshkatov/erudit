-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Word" (
    "word" TEXT NOT NULL PRIMARY KEY,
    "common" BOOLEAN NOT NULL DEFAULT false,
    "known" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Word" ("common", "createdAt", "source", "word") SELECT "common", "createdAt", "source", "word" FROM "Word";
DROP TABLE "Word";
ALTER TABLE "new_Word" RENAME TO "Word";
CREATE INDEX "Word_common_idx" ON "Word"("common");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
