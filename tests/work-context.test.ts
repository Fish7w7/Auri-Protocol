import { describe, expect, expectTypeOf, test } from "vitest";

import {
  CAPABILITIES,
  PAGE_RELATIONS,
  PROTOCOL_VERSION,
  SOURCE_LINK_STATES,
  USER_STATUSES,
  createRequest,
  createSuccessResponse,
  isKnownCapability,
  parseRequest,
  parseResponse,
  safeParseProtocolMessage,
  workContextWorkSchema,
  type WorkContextParams,
  type WorkContextRequest,
  type WorkContextResponse,
  type WorkContextResult,
} from "../src/index.js";

const detectedChapter = {
  value: "12.5",
  numericValue: 12.5,
  confidence: "high" as const,
  source: "url" as const,
};

const fullResult: WorkContextResult = {
  work: {
    id: "work-1",
    title: "Example Work",
    userStatus: "reading",
    progress: { value: "12", numericValue: 12 },
  },
  page: {
    detectedChapter,
    relation: "ahead",
  },
  source: {
    state: "linked",
    matchedSourceId: "source-1",
    name: "Example Reader",
    domain: "reader.example.com",
    seriesUrl: "https://reader.example.com/series/example-work",
    lastReadUrl: "https://reader.example.com/series/example-work/chapter-12",
  },
  continueTarget: {
    url: "https://reader.example.com/series/example-work/chapter-12",
    chapter: { value: "12", numericValue: 12 },
  },
};

describe("work.context request", () => {
  test("faz parse do request com o contexto atual da página", () => {
    const request = createRequest("context-1", "work.context", {
      workId: "work-1",
      page: {
        url: "https://reader.example.com/series/example-work/chapter-12-5",
        canonicalUrl: "https://reader.example.com/series/example-work/chapter-12.5",
        detectedChapter,
      },
    });

    expect(parseRequest(request)).toEqual(request);
    expectTypeOf(request).toEqualTypeOf<WorkContextRequest>();
    expectTypeOf(request.params).toEqualTypeOf<WorkContextParams>();
  });

  test("aceita detectedChapter ausente ou null", () => {
    const withoutChapter = createRequest("context-2", "work.context", {
      workId: "work-1",
      page: { url: "https://reader.example.com/series/example-work" },
    });
    const nullChapter = createRequest("context-3", "work.context", {
      workId: "work-1",
      page: {
        url: "https://reader.example.com/series/example-work",
        detectedChapter: null,
      },
    });

    expect(parseRequest(withoutChapter)).toEqual(withoutChapter);
    expect(parseRequest(nullChapter)).toEqual(nullChapter);
  });
});

describe("work.context response", () => {
  test("faz parse do contexto completo", () => {
    const response = createSuccessResponse("context-1", "work.context", fullResult);

    expect(parseResponse(response)).toEqual(response);
    expectTypeOf(response).toMatchTypeOf<WorkContextResponse>();
  });

  test("representa progresso ausente e continueTarget null", () => {
    const result: WorkContextResult = {
      work: {
        id: "work-1",
        title: "Example Work",
        userStatus: "want_to_read",
        progress: null,
      },
      page: {
        detectedChapter: null,
        relation: "series_page",
      },
      source: {
        state: "unlinked",
      },
      continueTarget: null,
    };

    const response = createSuccessResponse("context-4", "work.context", result);
    expect(parseResponse(response)).toEqual(response);
  });

  test("aceita continueTarget explícito com capítulo textual ou decimal", () => {
    const response = createSuccessResponse("context-5", "work.context", {
      ...fullResult,
      work: {
        ...fullResult.work,
        progress: { value: "Extra 2" },
      },
      continueTarget: {
        url: "https://reader.example.com/series/example-work/extra-2",
        chapter: { value: "12.5", numericValue: 12.5 },
      },
    });

    expect(parseResponse(response)).toEqual(response);
  });

  test.each(PAGE_RELATIONS)("aceita page.relation %s", (relation) => {
    const response = createSuccessResponse("context-relation", "work.context", {
      ...fullResult,
      page: { ...fullResult.page, relation },
    });

    expect(parseResponse(response)).toEqual(response);
  });

  test.each(SOURCE_LINK_STATES)("aceita source.state %s", (state) => {
    const response = createSuccessResponse("context-source", "work.context", {
      ...fullResult,
      source: { state },
    });

    expect(parseResponse(response)).toEqual(response);
  });

  test("reutiliza todos os UserStatus reais do domínio Auri", () => {
    for (const userStatus of USER_STATUSES) {
      expect(
        workContextWorkSchema.safeParse({
          id: "work-1",
          title: "Example Work",
          userStatus,
          progress: null,
        }).success,
      ).toBe(true);
    }
  });

  test("rejeita campos desconhecidos e valores inválidos", () => {
    const request = createRequest("context-invalid", "work.context", {
      workId: "work-1",
      page: { url: "https://reader.example.com/series/example-work" },
    });
    const response = createSuccessResponse("context-invalid", "work.context", fullResult);

    expect(
      safeParseProtocolMessage({
        ...request,
        params: { ...request.params, page: { ...request.params.page, title: "extra" } },
      }).success,
    ).toBe(false);
    expect(
      safeParseProtocolMessage({
        ...response,
        result: {
          ...response.result,
          page: { ...response.result.page, relation: "equal" },
        },
      }).success,
    ).toBe(false);
    expect(
      safeParseProtocolMessage({
        ...response,
        result: {
          ...response.result,
          source: { state: "missing" },
        },
      }).success,
    ).toBe(false);
    expect(
      safeParseProtocolMessage({
        ...response,
        result: {
          ...response.result,
          continueTarget: { url: "javascript:alert(1)" },
        },
      }).success,
    ).toBe(false);
  });
});

describe("capability e compatibilidade aditiva", () => {
  test("expõe work.context como capability conhecida", () => {
    expect(CAPABILITIES).toContain("work.context");
    expect(isKnownCapability("work.context")).toBe(true);
  });

  test("Extension nova reconhece hello de Desktop antigo e aplica fallback", () => {
    const oldHello = createSuccessResponse("hello-old", "system.hello", {
      protocolVersion: PROTOCOL_VERSION,
      server: { kind: "desktop", name: "auri-desktop", version: "1.13.0" },
      capabilities: ["work.resolve", "work.open", "progress.update"],
    });

    expect(parseResponse(oldHello)).toEqual(oldHello);
    expect(oldHello.result.capabilities).not.toContain("work.context");
  });

  test("mantém requests dos seis métodos anteriores válidos", () => {
    const existingRequests: unknown[] = [
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-hello",
        method: "system.hello",
        params: {
          client: { kind: "extension", name: "auri-extension", version: "0.2.0" },
          supportedProtocolVersions: [1],
        },
      },
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-resolve",
        method: "work.resolve",
        params: { url: "https://reader.example.com/series/example-work" },
      },
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-open",
        method: "work.open",
        params: { workId: "work-1" },
      },
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-add-work",
        method: "desktop.openAddWork",
        params: { pageUrl: "https://reader.example.com/series/example-work" },
      },
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-add-source",
        method: "source.add",
        params: { workId: "work-1", url: "https://reader.example.com/series/example-work" },
      },
      {
        kind: "request",
        protocolVersion: 1,
        id: "old-progress",
        method: "progress.update",
        params: { workId: "work-1", chapter: { value: "12" } },
      },
    ];

    for (const request of existingRequests) {
      expect(safeParseProtocolMessage(request).success).toBe(true);
    }
  });
});
