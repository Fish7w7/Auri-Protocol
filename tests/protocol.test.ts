import { describe, expect, test } from "vitest";

import {
  CAPABILITIES,
  MAX_PROTOCOL_MESSAGE_BYTES,
  PROTOCOL_ERROR_CODES,
  PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  capabilitySchema,
  coverUrlSchema,
  createErrorResponse,
  createRequest,
  createSuccessResponse,
  desktopOpenAddWorkParamsSchema,
  detectedChapterSchema,
  isKnownCapability,
  knownCapabilitySchema,
  pageContextSchema,
  parseProtocolMessage,
  parseRequest,
  parseResponse,
  protocolErrorSchema,
  safeParseProtocolMessage,
  sourceSummarySchema,
  workSummarySchema,
} from "../src/index.js";

const pageContext = {
  url: "https://example.com/work/chapter-327-5",
  canonicalUrl: "https://example.com/work/chapter-327.5",
  title: "Example Work — Chapter 327.5",
  siteName: "Example Reader",
  domain: "example.com",
  detectedChapter: {
    value: "327.5",
    numericValue: 327.5,
    confidence: "high" as const,
    source: "page-title" as const,
  },
};

const work = {
  id: "work-1",
  title: "Example Work",
  currentChapter: { value: "327.5", numericValue: 327.5 },
  favorite: true,
};

const source = {
  id: "source-1",
  name: "Example Reader",
  domain: "example.com",
  status: "active" as const,
  isPreferred: true,
  lastReadUrl: pageContext.url,
};

const coverUrl = "https://cdn.example.com/covers/example-work.webp";

const legacyKnownCapabilities = [
  "work.resolve",
  "work.open",
  "source.add",
  "progress.update",
  "desktop.openAddWork",
] as const;

const legacyDesktopOpenAddWorkParamsSchema = desktopOpenAddWorkParamsSchema.omit({
  coverUrl: true,
});

describe("schemas reutilizáveis", () => {
  test("valida PageContext, DetectedChapter, WorkSummary e SourceSummary", () => {
    expect(pageContextSchema.parse(pageContext)).toEqual(pageContext);
    expect(detectedChapterSchema.parse(pageContext.detectedChapter)).toEqual(
      pageContext.detectedChapter,
    );
    expect(workSummarySchema.parse(work)).toEqual(work);
    expect(sourceSummarySchema.parse(source)).toEqual(source);
  });

  test("rejeita URL não HTTP(S) e campos desconhecidos", () => {
    expect(
      pageContextSchema.safeParse({ url: "file:///etc/passwd" }).success,
    ).toBe(false);
    expect(
      pageContextSchema.safeParse({ url: pageContext.url, trusted: true }).success,
    ).toBe(false);
  });

  test("separa nomes wire de capabilities conhecidas", () => {
    for (const capability of CAPABILITIES) {
      expect(capabilitySchema.parse(capability)).toBe(capability);
      expect(knownCapabilitySchema.parse(capability)).toBe(capability);
      expect(isKnownCapability(capability)).toBe(true);
    }
    expect(capabilitySchema.parse("library.sync")).toBe("library.sync");
    expect(knownCapabilitySchema.safeParse("library.sync").success).toBe(false);
    expect(isKnownCapability("library.sync")).toBe(false);
    expect(capabilitySchema.safeParse("not a capability").success).toBe(false);
  });

  test("mantém limites e constantes públicas", () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(MAX_PROTOCOL_MESSAGE_BYTES).toBe(256 * 1024);
    expect(PROTOCOL_ERROR_CODES).toContain("INVALID_PARAMS");
  });
});

describe("envelopes e validação runtime", () => {
  test("valida request e discrimina a mensagem", () => {
    const request = createRequest("req-1", "work.resolve", pageContext);

    expect(parseRequest(request)).toEqual(request);
    expect(parseProtocolMessage(request).kind).toBe("request");
  });

  test("valida success response pelo método", () => {
    const response = createSuccessResponse("req-1", "work.resolve", {
      status: "matched",
      work,
      source,
      match: { matchedBy: "source_url", confidence: "exact" },
    });

    expect(parseResponse(response)).toEqual(response);
    expect(response.method).toBe("work.resolve");
    expect(response.ok).toBe(true);
  });

  test("valida error response e ProtocolError limitado", () => {
    const error = protocolErrorSchema.parse({
      code: "INVALID_PARAMS",
      message: "Parâmetros inválidos",
      details: { field: "chapter", retryable: false },
    });
    const response = createErrorResponse("req-2", "progress.update", error);

    expect(parseResponse(response)).toEqual(response);
    expect(response.ok).toBe(false);
    expect(
      protocolErrorSchema.safeParse({
        code: "INVALID_PARAMS",
        message: "Falha",
        details: { nested: { secret: true } },
      }).success,
    ).toBe(false);
  });

  test("rejeita campo externo desconhecido", () => {
    const result = safeParseProtocolMessage({
      kind: "request",
      protocolVersion: 1,
      id: "req-3",
      method: "work.open",
      params: { workId: "work-1" },
      extra: true,
    });

    expect(result.success).toBe(false);
  });

  test("rejeita método, params e protocolVersion inválidos", () => {
    const base = {
      kind: "request",
      protocolVersion: 1,
      id: "req-4",
      method: "work.open",
      params: { workId: "work-1" },
    };

    expect(parseRequest(base)).toEqual(base);
    expect(safeParseProtocolMessage({ ...base, method: "work.delete" }).success).toBe(
      false,
    );
    expect(
      safeParseProtocolMessage({ ...base, params: { workId: "" } }).success,
    ).toBe(false);
    expect(
      safeParseProtocolMessage({ ...base, protocolVersion: 2 }).success,
    ).toBe(false);
  });

  test("rejeita result incompatível com o method da response", () => {
    expect(
      safeParseProtocolMessage({
        kind: "response",
        protocolVersion: 1,
        id: "req-5",
        method: "work.open",
        ok: true,
        result: { updated: true },
      }).success,
    ).toBe(false);
  });
});

describe("métodos v1", () => {
  test("system.hello negocia versão e capabilities", () => {
    const request = createRequest("hello-1", "system.hello", {
      client: { kind: "extension", name: "auri-extension", version: "0.1.0" },
      supportedProtocolVersions: [1],
    });
    const response = createSuccessResponse("hello-1", "system.hello", {
      protocolVersion: 1,
      server: { kind: "desktop", name: "auri-desktop", version: "1.10.0" },
      capabilities: ["work.resolve", "work.open"],
    });

    expect(parseRequest(request)).toEqual(request);
    expect(parseResponse(response)).toEqual(response);
  });

  test.each([
    { status: "not_found" as const },
    {
      status: "matched" as const,
      work,
      source,
      match: { matchedBy: "source_domain" as const, confidence: "high" as const },
    },
    {
      status: "ambiguous" as const,
      candidates: [
        {
          work,
          source,
          match: { matchedBy: "title" as const, confidence: "possible" as const },
        },
        {
          work: { ...work, id: "work-2", title: "Example Work Alternative" },
          match: { matchedBy: "alias" as const, confidence: "possible" as const },
        },
      ],
    },
  ])("work.resolve aceita o estado $status", (result) => {
    const response = createSuccessResponse("resolve-1", "work.resolve", result);
    expect(parseResponse(response)).toEqual(response);
  });

  test("work.resolve ambiguous exige pelo menos dois candidatos", () => {
    expect(() =>
      createSuccessResponse("resolve-2", "work.resolve", {
        status: "ambiguous",
        candidates: [
          {
            work,
            match: { matchedBy: "title", confidence: "possible" },
          },
        ],
      }),
    ).toThrow();
  });

  test("work.open transporta somente a intenção", () => {
    const request = createRequest("open-1", "work.open", { workId: "work-1" });
    const response = createSuccessResponse("open-1", "work.open", { opened: true });
    expect(parseRequest(request)).toEqual(request);
    expect(parseResponse(response)).toEqual(response);
  });

  test("desktop.openAddWork transporta um draft limitado com coverUrl", () => {
    const request = createRequest("add-work-1", "desktop.openAddWork", {
      title: work.title,
      pageUrl: pageContext.url,
      canonicalUrl: pageContext.canonicalUrl,
      detectedChapter: pageContext.detectedChapter,
      sourceName: source.name,
      coverUrl,
    });
    expect(parseRequest(request)).toEqual(request);
  });

  test("desktop.openAddWork mantém coverUrl opcional", () => {
    const request = createRequest("add-work-2", "desktop.openAddWork", {
      pageUrl: pageContext.url,
    });

    expect(parseRequest(request)).toEqual(request);
    expect(request.params).not.toHaveProperty("coverUrl");
  });

  test.each(["data:image/png;base64,AAAA", "blob:https://example.com/id", "file:///cover.jpg"])(
    "desktop.openAddWork rejeita coverUrl não HTTP(S): %s",
    (invalidCoverUrl) => {
      expect(
        desktopOpenAddWorkParamsSchema.safeParse({
          pageUrl: pageContext.url,
          coverUrl: invalidCoverUrl,
        }).success,
      ).toBe(false);
    },
  );

  test("desktop.openAddWork rejeita coverUrl acima do limite", () => {
    const oversizedCoverUrl = `https://cdn.example.com/${"a".repeat(PROTOCOL_LIMITS.coverUrl)}`;

    expect(coverUrlSchema.safeParse(oversizedCoverUrl).success).toBe(false);
  });

  test("source.add não aceita invariantes internas", () => {
    const request = createRequest("source-add-1", "source.add", {
      workId: work.id,
      url: pageContext.url,
      name: source.name,
      language: "pt-BR",
    });
    expect(parseRequest(request)).toEqual(request);
    expect(
      safeParseProtocolMessage({
        ...request,
        params: { ...request.params, isPreferred: true },
      }).success,
    ).toBe(false);
  });

  test("progress.update aceita capítulo textual e source opcional", () => {
    const special = createRequest("progress-1", "progress.update", {
      workId: work.id,
      chapter: { value: "Special" },
      pageUrl: pageContext.url,
    });
    const decimal = createRequest("progress-2", "progress.update", {
      workId: work.id,
      chapter: { value: "327.5", numericValue: 327.5 },
      sourceId: source.id,
    });

    expect(parseRequest(special)).toEqual(special);
    expect(parseRequest(decimal)).toEqual(decimal);
  });
});

describe("compatibilidade entre versões", () => {
  test("NEW DESKTOP → OLD EXTENSION ignora capability desconhecida", () => {
    const response = createSuccessResponse("hello-forward-1", "system.hello", {
      protocolVersion: 1,
      server: { kind: "desktop", name: "auri-desktop", version: "1.11.0" },
      capabilities: ["work.resolve", "desktop.openAddWork", "library.sync"],
    });

    const parsed = parseResponse(response);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.method !== "system.hello") {
      throw new Error("Expected a successful system.hello response");
    }

    const understoodByOldConsumer = parsed.result.capabilities.filter((capability) =>
      legacyKnownCapabilities.some((known) => known === capability),
    );

    expect(understoodByOldConsumer).toEqual([
      "work.resolve",
      "desktop.openAddWork",
    ]);
  });

  test("NEW EXTENSION → OLD DESKTOP omite coverUrl sem a capability", () => {
    const capabilitiesAdvertisedByOldDesktop = ["desktop.openAddWork"];
    const supportsCoverUrl = capabilitiesAdvertisedByOldDesktop.includes(
      "desktop.openAddWork.coverUrl",
    );
    const params = {
      title: work.title,
      pageUrl: pageContext.url,
      ...(supportsCoverUrl ? { coverUrl } : {}),
    };
    const request = createRequest("legacy-desktop-1", "desktop.openAddWork", params);

    expect(parseRequest(request)).toEqual(request);
    expect(legacyDesktopOpenAddWorkParamsSchema.parse(request.params)).toEqual(params);
    expect(request.params).not.toHaveProperty("coverUrl");
  });

  test("Desktop antigo rejeitaria coverUrl, justificando a capability específica", () => {
    expect(
      legacyDesktopOpenAddWorkParamsSchema.safeParse({
        pageUrl: pageContext.url,
        coverUrl,
      }).success,
    ).toBe(false);
  });

  test("coverUrl permanece fora de PageContext", () => {
    expect(pageContextSchema.safeParse({ ...pageContext, coverUrl }).success).toBe(false);
  });
});

describe("helpers", () => {
  test("adicionam protocolVersion e validam os objetos criados", () => {
    const request = createRequest("helper-1", "work.open", { workId: work.id });
    const success = createSuccessResponse("helper-1", "work.open", { opened: true });
    const failure = createErrorResponse("helper-1", "work.open", {
      code: "WORK_NOT_FOUND",
      message: "Obra não encontrada",
    });

    expect(request.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(success.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(failure.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(() => createRequest("", "work.open", { workId: work.id })).toThrow();
  });
});

describe("chapters.report", () => {
  const params = { workId: "work-1", pageUrl: "https://toonlivre.net/casa-da-masmorra", chapters: ["1", "2", "40.5", "Especial"] };

  test("aceita a lista e o resultado com contagem opcional", () => {
    const request = createRequest("chapters-1", "chapters.report", params);
    expect(parseRequest(request)).toEqual(request);
    for (const pendingChapters of [3, null]) {
      const response = createSuccessResponse("chapters-1", "chapters.report", { sourceId: "source-1", availableChapters: 4, pendingChapters });
      expect(parseResponse(response)).toEqual(response);
    }
  });

  test("rejeita lista vazia, grande demais, rótulos longos e campos extras", () => {
    const invalid = [
      { ...params, chapters: [] },
      { ...params, chapters: Array.from({ length: 2_001 }, (_, index) => String(index)) },
      { ...params, chapters: ["x".repeat(65)] },
      { ...params, chapters: ["   "] },
      { ...params, pageUrl: "file:///C:/obra.html" },
      { ...params, urls: [] },
    ];
    for (const value of invalid) {
      expect(safeParseProtocolMessage({ protocolVersion: 1, kind: "request", id: "c", method: "chapters.report", params: value }).success).toBe(false);
    }
  });

  test("é uma capability conhecida e cabe no limite recomendado de mensagem", () => {
    expect(CAPABILITIES).toContain("chapters.report");
    const largest = createRequest("chapters-2", "chapters.report", { ...params, chapters: Array.from({ length: 2_000 }, () => "9".repeat(64)) });
    expect(new TextEncoder().encode(JSON.stringify(largest)).length).toBeLessThan(MAX_PROTOCOL_MESSAGE_BYTES);
  });
});

describe("progress.undo e chapters.next", () => {
  const chapter = { value: "230", numericValue: 230 };
  const cases = [
    ["progress.undo", { workId: "work-1", from: chapter }, [{ progress: { value: "196", numericValue: 196 } }, { progress: null }]],
    ["chapters.next", { workId: "work-1", pageUrl: "https://site.test/obra/230", chapter }, [{ next: { url: "https://site.test/obra/231", chapter: { value: "231", numericValue: 231 } } }, { next: null }]],
  ] as const;

  test.each(cases)("%s transporta pedido, resultado e erro", (method, params, results) => {
    expect(CAPABILITIES).toContain(method);
    expect(safeParseProtocolMessage(createRequest("n-1", method, params)).success).toBe(true);
    for (const result of results) expect(safeParseProtocolMessage(createSuccessResponse("n-1", method, result as never)).success).toBe(true);
    expect(safeParseProtocolMessage(createErrorResponse("n-1", method, { code: "CONFLICT", message: "Mudou." })).success).toBe(true);
  });

  test("recusa campos ausentes, extras e endereços que não são HTTP(S)", () => {
    const request = (method: string, params: unknown) => safeParseProtocolMessage({ protocolVersion: 1, kind: "request", id: "n", method, params }).success;
    expect(request("progress.undo", { workId: "work-1" })).toBe(false);
    expect(request("progress.undo", { workId: "work-1", from: chapter, historyId: "h" })).toBe(false);
    expect(request("chapters.next", { workId: "work-1", pageUrl: "file:///c:/obra", chapter })).toBe(false);
    const response = { protocolVersion: 1, kind: "response", id: "n", method: "chapters.next", ok: true };
    expect(safeParseProtocolMessage({ ...response, result: { next: { url: "javascript:alert(1)", chapter } } }).success).toBe(false);
    expect(safeParseProtocolMessage({ ...response, result: { next: { url: "https://site.test/231" } } }).success).toBe(false);
  });
});
