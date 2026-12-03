import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  agreementStatusLabels,
  agreementStatusTones,
} from "@/features/agreements/schema";
import { PATIENT_DATA_NOTICE } from "@/features/shifts/copy";
import { status } from "@/styles/theme";

vi.mock("@/app/acordos/registrados/actions", () => ({
  createAgreementAction: vi.fn(),
  agreementCommandAction: vi.fn(),
}));
import {
  AgreementActionForm,
  CreateAgreementForm,
} from "@/components/agreement-forms";

afterEach(cleanup);

// Item 14 da revisão de 10/11: situação do acordo direto com a cor da tabela de
// status e aviso fixo de pacientes anunciado junto com os campos livres.
it("toda situação do acordo direto tem rótulo e cor da tabela de status", () => {
  for (const key of Object.keys(agreementStatusLabels)) {
    const tone = agreementStatusTones[key];
    expect(tone, key).toBeDefined();
    expect(status[tone]).toBeDefined();
  }
});

it("a divergência anuncia o aviso fixo de pacientes", () => {
  render(
    <AgreementActionForm
      agreementId="a"
      requestId="r"
      operation="dispute"
      label="Informar divergência"
    />,
  );
  const field = screen.getByLabelText("Descreva a divergência");
  expect(field).toHaveAccessibleDescription(PATIENT_DATA_NOTICE);
});

it("as observações do acordo anunciam o aviso fixo de pacientes", () => {
  render(<CreateAgreementForm requestId="r" groups={[]} />);
  const field = screen.getByLabelText("Observações operacionais");
  expect(field).toHaveAccessibleDescription(PATIENT_DATA_NOTICE);
});
