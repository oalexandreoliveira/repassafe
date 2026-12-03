import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { legalDocuments } from "@/features/registration/legal";
import { legalVersion } from "@/features/registration/schemas";

// O app grava o aceite com o SHA-256 de JSON.stringify(documento). O banco só aceita
// esse hash se a mesma versão estiver registrada em private.legal_document_versions
// com o mesmo texto. Este teste impede publicar um texto novo sem a migration.
const directory = "supabase/migrations";
const delimiter = "\\$doc\\$";
const row = new RegExp(
  `\\('(terms|privacy)',\\s*'(\\d{4}-\\d{2}-\\d{2})',\\s*${delimiter}([\\s\\S]*?)${delimiter},\\s*'([0-9a-f]{64})'`,
  "g",
);

const registered = readdirSync(directory)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .flatMap((file) =>
    [...readFileSync(join(directory, file), "utf8").matchAll(row)].map(
      ([, document, version, content, hash]) => ({
        file,
        document,
        version,
        content,
        hash,
      }),
    ),
  );

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

describe("versões dos documentos legais registradas no banco", () => {
  it.each(["terms", "privacy"] as const)(
    "registra a versão atual de %s com o mesmo texto exibido",
    (document) => {
      const match = registered.filter(
        (entry) =>
          entry.document === document && entry.version === legalVersion,
      );
      expect(
        match,
        `Registre a versão ${legalVersion} em uma migration (docs/legal/publicar-nova-versao.md).`,
      ).toHaveLength(1);
      expect(match[0].content).toBe(JSON.stringify(legalDocuments[document]));
      expect(match[0].hash).toBe(sha256(match[0].content));
    },
  );

  it("guarda hashes coerentes e cada versão uma única vez", () => {
    expect(registered.length).toBeGreaterThanOrEqual(6);
    for (const entry of registered) {
      expect(entry.hash).toBe(sha256(entry.content));
      expect(JSON.parse(entry.content).version).toBe(entry.version);
    }
    const keys = registered.map(
      (entry) => `${entry.document}/${entry.version}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});
