import { RegistryBlock, RegistryCard } from "@/components/ui/registry";
import styles from "./screens.module.css";

/**
 * Hash das condições congeladas na seleção, exibido onde alguém responde a elas.
 * "card" fica sobre o fundo da tela (S09); "inline" fica dentro de um painel branco.
 */
export function TermsVersion({
  sha256,
  note,
  variant = "card",
}: {
  sha256: string;
  note: string;
  variant?: "card" | "inline";
}) {
  const content = (
    <>
      <RegistryBlock lines={[`sha256 ${sha256}`]} />
      <p className={styles.help}>{note}</p>
    </>
  );
  return variant === "card" ? (
    <RegistryCard title="Versão das condições">{content}</RegistryCard>
  ) : (
    <div className={styles.notes}>
      <span className={styles.notesLabel}>Versão das condições</span>
      {content}
    </div>
  );
}

/** Campo enviado com o aceite ou a decisão; o banco recusa outra versão. */
export function TermsHashField({ sha256 }: { sha256?: string | null }) {
  return sha256 ? (
    <input type="hidden" name="termsHash" value={sha256} />
  ) : null;
}
