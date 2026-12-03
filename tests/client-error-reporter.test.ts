import { beforeEach, expect, it, vi } from "vitest";

const fetchMock = vi.fn(() => Promise.resolve(new Response(null)));

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

it("envia cada erro uma vez, já limpo, para a rota do próprio site", async () => {
  const { reportClientError } =
    await import("@/components/client-error-reporter");
  reportClientError(new TypeError("Falha para ana@exemplo.com"));
  reportClientError(new TypeError("Falha para ana@exemplo.com"));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe("/api/client-errors");
  expect(JSON.parse(String(init.body))).toMatchObject({
    kind: "TypeError",
    message: "Falha para [e-mail]",
  });
});

it("envia no máximo cinco erros por carregamento de página", async () => {
  const { reportClientError } =
    await import("@/components/client-error-reporter");
  for (let index = 0; index < 8; index += 1)
    reportClientError(new Error(`erro ${index}`));
  expect(fetchMock).toHaveBeenCalledTimes(5);
});
