import { cleanup, render, screen } from "@testing-library/react";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feedLinks, FEED_TOKEN_PATTERN } from "@/features/agenda/feed";
import { agendaFeedIcs, type AgendaFeedEvent } from "@/features/agenda/ics";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), rateLimit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/lib/security/rate-limit", () => ({
  enforceRateLimit: mocks.rateLimit,
  getRequestIp: async () => "203.0.113.9",
  RateLimitExceededError: class RateLimitExceededError extends Error {},
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/agenda" }));
import { AgendaFeed } from "@/components/screens/agenda-feed";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const token = "a".repeat(43);
const events: AgendaFeedEvent[] = [
  {
    uid: "personal-1",
    kind: "own",
    starts_at: "2026-12-10T22:00:00+00:00",
    ends_at: "2026-12-11T10:00:00+00:00",
    title: "UTI · Hospital, Sul",
    location: "Hospital, Sul",
    path: "/agenda/1",
  },
  {
    uid: "mural-2",
    kind: "passed",
    starts_at: "2026-12-12T22:00:00+00:00",
    ends_at: "2026-12-13T10:00:00+00:00",
    title: "Emergência · Oferta livre",
    location: "Oferta livre",
    path: "/acordos/2",
  },
];

describe("calendário assinável", () => {
  const ics = agendaFeedIcs(events, {
    now: new Date("2026-12-03T12:00:00Z"),
    origin: "https://www.repassafe.com.br",
  });

  it("tem cabeçalho de assinatura e um evento por plantão", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("X-WR-CALNAME:Repassafe · Plantões");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT2H");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("UID:personal-1@repassafe.com.br");
    expect(ics).toContain("DTSTART:20261210T220000Z");
  });

  it("escapa texto, marca repassado como livre e aponta para o app", () => {
    expect(ics).toContain("SUMMARY:Plantão · UTI · Hospital\\, Sul");
    expect(ics).toContain(
      "SUMMARY:Plantão repassado · Emergência · Oferta livre",
    );
    expect(ics).toMatch(
      /URL:https:\/\/www\.repassafe\.com\.br\/acordos\/2\r\nTRANSP:TRANSPARENT/,
    );
    expect(ics).toMatch(
      /URL:https:\/\/www\.repassafe\.com\.br\/agenda\/1\r\nTRANSP:OPAQUE/,
    );
  });

  it("gera endereços de assinatura a partir do código", () => {
    const links = feedLinks(token, "https://www.repassafe.com.br");
    expect(links.https).toBe(
      `https://www.repassafe.com.br/api/agenda-feed/${token}.ics`,
    );
    expect(links.webcal).toBe(
      `webcal://www.repassafe.com.br/api/agenda-feed/${token}.ics`,
    );
    expect(links.google).toBe(
      `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(links.webcal)}`,
    );
    expect(FEED_TOKEN_PATTERN.test(token)).toBe(true);
    expect(FEED_TOKEN_PATTERN.test("curto")).toBe(false);
  });
});

describe("GET /api/agenda-feed/[file]", () => {
  const get = async (file: string) => {
    const { GET } = await import("@/app/api/agenda-feed/[file]/route");
    return GET(
      new Request(`https://www.repassafe.com.br/api/agenda-feed/${file}`),
      {
        params: Promise.resolve({ file }),
      },
    );
  };

  it("serve o calendário consultando só o hash do código", async () => {
    mocks.rpc.mockResolvedValue({ data: { found: true, events }, error: null });
    const response = await get(`${token}.ics`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/calendar");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.rpc).toHaveBeenCalledWith("agenda_feed_events", {
      feed_token_hash: createHash("sha256").update(token).digest("hex"),
    });
    expect(await response.text()).toContain("UID:mural-2@repassafe.com.br");
  });

  it("código malformado não chega ao banco", async () => {
    expect((await get("curto.ics")).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("código desconhecido responde 404 e conta no limite", async () => {
    mocks.rpc.mockResolvedValue({ data: { found: false }, error: null });
    expect((await get(`${token}.ics`)).status).toBe(404);
    expect(mocks.rateLimit).toHaveBeenCalledOnce();
  });

  it("falha do banco responde 503 para o calendário tentar depois", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const response = await get(`${token}.ics`);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("600");
  });
});

describe("tela de sincronização", () => {
  const action = vi.fn(async () => ({}));

  it("sem link, oferece gerar e explica o que vai para o calendário", () => {
    render(<AgendaFeed status={null} action={action} />);
    expect(
      screen.getByRole("button", { name: "Gerar link do calendário" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Não vão valores, nomes de colegas/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Quem tiver o link vê seus plantões/),
    ).toBeInTheDocument();
  });

  it("com link ativo, mostra quando foi gerado e permite trocar ou desativar", () => {
    render(
      <AgendaFeed
        status={{ createdAt: "2026-12-03T12:00:00Z", lastAccessedAt: null }}
        action={action}
      />,
    );
    expect(screen.getByText("Ainda não lido")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gerar novo link" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Desativar link" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gerar link do calendário" }),
    ).not.toBeInTheDocument();
  });
});
