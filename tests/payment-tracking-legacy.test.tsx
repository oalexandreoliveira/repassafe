import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/app/acordos/[id]/pagamento/actions", () => ({
  recordPaymentAction: vi.fn(),
}));
import {
  PaymentTracking,
  type PaymentEvent,
} from "@/components/screens/payment-tracking";

afterEach(cleanup);

// Item 12 da revisão de 10/11 (decidido em 03/12/2026): registro anterior sem
// data-limite não define quem paga.
const me = "me";
const other = "other";
const requestIds = {
  payment: "p",
  receive: "r",
  dispute: "d",
  source_delay: "s",
};
const payment = (actor: string): PaymentEvent => ({
  id: `payment-${actor}`,
  actor_id: actor,
  kind: "payment",
  created_at: "2026-10-28T13:00:00.000Z",
  paid_on: "2026-10-28",
  amount_cents: 120000,
  description: null,
});
function renderTracking(options: {
  owner: boolean;
  dueDate: string | null;
  events?: PaymentEvent[];
}) {
  render(
    <PaymentTracking
      id="agreement"
      userId={me}
      owner={options.owner}
      amount={120000}
      terms="Condições originais"
      dueDate={options.dueDate}
      events={options.events ?? []}
      today="2026-10-30"
      requestIds={requestIds}
    />,
  );
}
const summary = (name: string) =>
  screen.queryByText(name, { selector: "summary" });

it("registro anterior mostra papel neutro e as duas ações para qualquer parte", () => {
  renderTracking({ owner: true, dueDate: null });
  expect(screen.getByText("Quem repassou o plantão")).toBeInTheDocument();
  expect(screen.queryByText("Quem repassa e paga")).not.toBeInTheDocument();
  expect(screen.getByText(/nem define quem paga/)).toBeInTheDocument();
  expect(summary("Informar pagamento")).toBeInTheDocument();
  expect(summary("Confirmar recebimento")).toBeInTheDocument();
  expect(summary("Relatar atraso da fonte pagadora")).toBeInTheDocument();
});

it("no registro anterior, quem não informou o pagamento confirma o recebimento", () => {
  renderTracking({ owner: true, dueDate: null, events: [payment(other)] });
  expect(summary("Informar pagamento")).not.toBeInTheDocument();
  expect(
    screen.getByLabelText("Confirmo que recebi o valor total deste acordo."),
  ).toBeVisible();
});

it("no registro anterior, quem informou o pagamento não confirma o recebimento", () => {
  renderTracking({ owner: false, dueDate: null, events: [payment(me)] });
  expect(screen.getByText("Quem assumiu o plantão")).toBeInTheDocument();
  expect(summary("Informar pagamento")).toBeInTheDocument();
  expect(summary("Confirmar recebimento")).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("Confirmo que recebi o valor total deste acordo."),
  ).not.toBeInTheDocument();
});

it("acordo com data-limite mantém quem repassa como pagador", () => {
  renderTracking({ owner: true, dueDate: "2026-11-10" });
  expect(screen.getByText("Quem repassa e paga")).toBeInTheDocument();
  expect(summary("Informar pagamento")).toBeInTheDocument();
  expect(summary("Confirmar recebimento")).not.toBeInTheDocument();
  cleanup();
  renderTracking({ owner: false, dueDate: "2026-11-10" });
  expect(screen.getByText("Quem assume e recebe")).toBeInTheDocument();
  expect(summary("Informar pagamento")).not.toBeInTheDocument();
  expect(summary("Relatar atraso da fonte pagadora")).not.toBeInTheDocument();
});
