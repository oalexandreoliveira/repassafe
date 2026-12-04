/**
 * Erro de uma ação administrativa com texto pensado para a equipe (ex.: a regra do
 * banco que recusou a decisão). As demais falhas seguem com a mensagem genérica.
 */
export class AdminNotice extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminNotice";
  }
}

/** Mensagens das funções de decisão que a equipe pode ler como estão. */
const readableDatabaseMessages = [
  "O pedido não está mais em análise",
  "Peça a outra pessoa da administração para decidir o seu pedido",
  "O cadastro de quem pediu não está aprovado e vigente",
  "Instituição não encontrada ou inativa",
  "Já existe um grupo ativo com este nome nesta instituição",
  "Escolha uma instituição existente ou informe o nome da nova",
];

export function adminNoticeFrom(databaseMessage: string, fallback: string) {
  const known = readableDatabaseMessages.find((message) =>
    databaseMessage.includes(message),
  );
  return new AdminNotice(known ? `${known}.` : fallback);
}
