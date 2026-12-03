import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultOfferAlerts,
  formatAlertValue,
  parseOfferAlerts,
} from "@/features/notifications/offer-alerts";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/agenda", () => ({
  requireAgendaUser: async () => ({ supabase: { rpc: mocks.rpc } }),
}));
import { OfferAlertsScreen } from "@/components/screens/offer-alerts";
import { NotificationsList } from "@/components/screens/notifications-list";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("leitura do formulário", () => {
  it("separa setores, lê o valor em reais e remove repetições", () => {
    const parsed = parseOfferAlerts(
      form([
        ["enabled", "on"],
        ["sectors", " UTI , Pronto-socorro,, "],
        ["periods", "night"],
        ["periods", "night"],
        ["weekdays", "6"],
        ["weekdays", "0"],
        ["weekdays", "6"],
        ["minValue", "1.500,50"],
        ["emergencyOnly", "on"],
      ]),
    );
    expect(parsed).toEqual({
      data: {
        enabled: true,
        sectors: ["UTI", "Pronto-socorro"],
        periods: ["night"],
        weekdays: [0, 6],
        minValueCents: 150050,
        emergencyOnly: true,
      },
    });
  });

  it("formulário vazio desliga só o que não foi marcado", () => {
    expect(parseOfferAlerts(form([]))).toEqual({
      data: { ...defaultOfferAlerts, enabled: false },
    });
  });

  it.each([
    ["1500", 150000],
    ["1500.5", 150050],
    ["1.500", 150000],
  ])("valor %s vira %i centavos", (value, cents) => {
    const parsed = parseOfferAlerts(form([["minValue", value]]));
    expect("data" in parsed && parsed.data.minValueCents).toBe(cents);
  });

  it("aponta valor e setores inválidos no próprio campo", () => {
    expect(parseOfferAlerts(form([["minValue", "abc"]]))).toEqual({
      fieldErrors: {
        minValue: "Informe o valor em reais, como 1500 ou 1500,00.",
      },
    });
    expect(parseOfferAlerts(form([["minValue", "0"]]))).toEqual({
      fieldErrors: {
        minValue: "Informe um valor maior que zero ou deixe em branco.",
      },
    });
    expect(
      parseOfferAlerts(form([["sectors", "a,b,c,d,e,f,g,h,i,j,k"]])),
    ).toEqual({
      fieldErrors: { sectors: "Use até 10 setores, separados por vírgula." },
    });
    expect(formatAlertValue(150050)).toBe("1500,50");
    expect(formatAlertValue(null)).toBe("");
  });
});

describe("ação de salvar", () => {
  const save = async (data: FormData) => {
    const { saveOfferAlertsAction } =
      await import("@/app/notificacoes/preferencias/actions");
    return saveOfferAlertsAction({}, data);
  };

  it("envia as preferências ao banco", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    const result = await save(
      form([
        ["enabled", "on"],
        ["sectors", "UTI"],
        ["minValue", "900"],
      ]),
    );
    expect(result).toEqual({ message: "Preferências salvas." });
    expect(mocks.rpc).toHaveBeenCalledWith("offer_alerts_save", {
      alerts_enabled: true,
      alert_sectors: ["UTI"],
      alert_periods: [],
      alert_weekdays: [],
      alert_min_value_cents: 90000,
      alert_emergency_only: false,
    });
  });

  it("não chama o banco com campo inválido e avisa falha ao salvar", async () => {
    expect(await save(form([["minValue", "x"]]))).toMatchObject({
      error: "Revise os campos indicados.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({ error: { message: "x" } });
    expect(await save(form([["enabled", "on"]]))).toEqual({
      error: "Não foi possível salvar as preferências. Tente novamente.",
    });
  });
});

describe("telas", () => {
  it("mostra as escolhas salvas com campos rotulados", () => {
    render(
      <OfferAlertsScreen
        alerts={{
          enabled: true,
          sectors: ["UTI", "Pronto-socorro"],
          periods: ["night"],
          weekdays: [6],
          minValueCents: 150000,
          emergencyOnly: false,
        }}
        action={vi.fn(async () => ({}))}
      />,
    );
    expect(
      screen.getByLabelText("Receber avisos de plantões novos"),
    ).toBeChecked();
    expect(screen.getByLabelText("Setores")).toHaveValue("UTI, Pronto-socorro");
    expect(screen.getByLabelText(/^Noite/)).toBeChecked();
    expect(screen.getByLabelText(/^Dia/)).not.toBeChecked();
    expect(screen.getByLabelText("Sábado")).toBeChecked();
    expect(screen.getByLabelText("Domingo")).not.toBeChecked();
    expect(screen.getByLabelText("Valor mínimo (R$)")).toHaveValue("1500,00");
    expect(
      screen.getByRole("group", { name: "Dias da semana" }),
    ).toBeInTheDocument();
  });

  it("só médicos veem o atalho na central de notificações", () => {
    const props = {
      notifications: [],
      onlyUnread: false,
      hasUnread: false,
      markAllRead: vi.fn(),
      now: new Date(),
    };
    const { rerender } = render(
      <NotificationsList {...props} canSetOfferAlerts />,
    );
    expect(
      screen.getByRole("link", { name: "Escolher avisos de plantões" }),
    ).toHaveAttribute("href", "/notificacoes/preferencias");
    rerender(<NotificationsList {...props} />);
    expect(
      screen.queryByRole("link", { name: "Escolher avisos de plantões" }),
    ).not.toBeInTheDocument();
  });
});
