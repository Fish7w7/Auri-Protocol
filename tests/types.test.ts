import { expectTypeOf, test } from "vitest";

import type {
  Capability,
  DesktopOpenAddWorkParams,
  KnownCapability,
  ChaptersReportParams,
  ChaptersReportResult,
  ProgressUpdateParams,
  ProtocolRequest,
  ProtocolResult,
  SystemHelloResult,
  WorkResolveResult,
} from "../src/index.js";

test("ProtocolRequest infere os params pelo método", () => {
  expectTypeOf<ProtocolRequest<"progress.update">["params"]>().toEqualTypeOf<ProgressUpdateParams>();
  expectTypeOf<ProtocolRequest<"chapters.report">["params"]["chapters"]>().toEqualTypeOf<ChaptersReportParams["chapters"]>();
  expectTypeOf<ChaptersReportResult["pendingChapters"]>().toEqualTypeOf<number | null>();
  expectTypeOf<ProtocolRequest<"progress.update">["params"]["chapter"]["value"]>().toEqualTypeOf<string>();
});

test("capabilities preservam typing conhecido e wire extensível", () => {
  expectTypeOf<Capability>().toEqualTypeOf<KnownCapability>();
  expectTypeOf<SystemHelloResult["capabilities"][number]>().toEqualTypeOf<string>();
});

test("desktop.openAddWork infere coverUrl opcional", () => {
  expectTypeOf<DesktopOpenAddWorkParams["coverUrl"]>().toEqualTypeOf<
    string | undefined
  >();
});

test("ProtocolResult infere o resultado pelo método", () => {
  expectTypeOf<ProtocolResult<"work.resolve">>().toEqualTypeOf<WorkResolveResult>();
  expectTypeOf<ProtocolResult<"work.open">>().toEqualTypeOf<{ opened: true }>();
});
