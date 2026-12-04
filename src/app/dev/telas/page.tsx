import type { Metadata } from "next";
import Link from "next/link";
import { AppScreen, ScreenHeading } from "@/components/ui/app-shell";
import styles from "@/components/screens/screens.module.css";
import { requireDevPages } from "../enabled";

export const metadata: Metadata = {
  title: "Prévias de tela",
  robots: { index: false, follow: false },
};

const previews = [
  ["s02", "S02 · Mural de plantões"],
  ["s02-vazio", "S02 · Estado vazio"],
  ["s02-erro", "S02 · Erro de rede"],
  ["s03", "S03 · Detalhe do plantão"],
  ["s03-sobreposto", "S03 · Horário sobreposto à agenda (derivada)"],
  ["s03-titular", "S03 · Titular com candidaturas"],
  ["s03-substituto", "S03 · Substituto selecionado"],
  ["s03-coordenacao", "S03 · Aprovação da coordenação"],
  ["s04", "S04 · Candidatura enviada"],
  ["s05", "S05 · Publicar plantão"],
  ["s06", "S06 · Revisar e publicar"],
  ["s07", "S07 · Meus plantões publicados"],
  ["s08", "S08 · Escolher substituto"],
  ["s09-titular", "S09 · Confirmar condições (titular)"],
  ["s09-substituto", "S09 · Confirmar condições (substituto)"],
  ["s10", "S10 · Acordo registrado"],
  ["acordos", "Acordos · lista (derivada)"],
  ["pagamento", "Acordos · acompanhamento de pagamento (derivada)"],
  [
    "pagamento-anterior",
    "Acordos · pagamento de registro anterior, outra parte informou (derivada)",
  ],
  ["s11", "S11 · Notificações"],
  ["cadastro-completar", "Cadastro · completar (derivada)"],
  ["senha-nova", "Senha · nova senha (derivada)"],
  ["mfa", "MFA · verificação (derivada)"],
  ["grupos", "Grupos · meus grupos (derivada)"],
  ["grupos-vazio", "Grupos · sem grupos (derivada)"],
  ["grupos-pedidos", "Grupos · pedidos de grupo institucional (derivada)"],
  ["grupo-pedir", "Grupos · pedir grupo institucional (derivada)"],
  [
    "grupo-pedir-sem-cadastro",
    "Grupos · pedir grupo sem cadastro aprovado (derivada)",
  ],
  [
    "grupo-institucional-aprovador",
    "Grupos · grupo institucional visto pelo aprovador (derivada)",
  ],
  ["grupo-novo", "Grupos · criar grupo (derivada)"],
  ["grupo-gestor", "Grupos · detalhe do gestor (derivada)"],
  ["grupo-membro", "Grupos · detalhe do membro (derivada)"],
  ["grupo-institucional", "Grupos · grupo institucional (derivada)"],
  ["convite", "Grupos · convite (derivada)"],
  ["convite-pendente", "Grupos · convite com cadastro pendente (derivada)"],
  ["convite-indisponivel", "Grupos · convite indisponível (derivada)"],
  ["convite-sem-login", "Grupos · convite sem login (derivada)"],
  ["agenda", "Agenda · mês (derivada)"],
  ["agenda-vazia", "Agenda · mês vazio (derivada)"],
  ["agenda-novo", "Agenda · adicionar plantão (derivada)"],
  ["agenda-detalhe", "Agenda · anotação vencida (derivada)"],
  ["agenda-recebido", "Agenda · anotação recebida (derivada)"],
  ["agenda-repassar", "Agenda · repassar este plantão (derivada)"],
  ["agenda-repassado", "Agenda · plantão repassado (derivada)"],
  [
    "agenda-sincronizar",
    "Agenda · sincronizar calendário, sem link (derivada)",
  ],
  [
    "agenda-sincronizar-gerado",
    "Agenda · link de calendário gerado (derivada)",
  ],
  ["avisos-plantoes", "Notificações · avisos de plantões, padrão (derivada)"],
  [
    "avisos-plantoes-escolhidos",
    "Notificações · avisos de plantões escolhidos (derivada)",
  ],
  ["cobertura", "Grupos · cobertura do aprovador (derivada)"],
  ["perfil-dados", "Perfil · seus dados e encerramento (derivada)"],
  [
    "perfil-dados-pendencias",
    "Perfil · encerramento com pendências (derivada)",
  ],
  [
    "perfil-dados-pedido",
    "Perfil · pedido de encerramento em análise (derivada)",
  ],
  ["cobertura-vazia", "Grupos · cobertura sem pendências (derivada)"],
  ["agenda-relatorio", "Agenda · relatório anual de pagamentos (derivada)"],
  [
    "agenda-relatorio-vazio",
    "Agenda · relatório anual sem pagamentos (derivada)",
  ],
  ["agenda-sincronizar-ativo", "Agenda · link de calendário ativo (derivada)"],
  ["agenda-app-recebe", "Agenda · pagamento do app, quem recebe (derivada)"],
  ["agenda-app-paga", "Agenda · pagamento do app já informado (derivada)"],
] as const;

export default async function ScreenPreviewIndex() {
  await requireDevPages();
  return (
    <AppScreen>
      <ScreenHeading
        title="Prévias de tela"
        subtitle="Views reais com dados fictícios, para comparar com design/screens/png."
      />
      <ul className={styles.list}>
        {previews.map(([slug, label]) => (
          <li key={slug}>
            <Link href={`/dev/telas/${slug}`}>{label}</Link>
          </li>
        ))}
      </ul>
      <Link href="/dev/componentes">Catálogo de componentes</Link>
    </AppScreen>
  );
}
