import { expectTypeOf, test } from "vitest";

import type {
  ProgressUpdateParams,
  ProtocolRequest,
  ProtocolResult,
  WorkResolveResult,
} from "../src/index.js";

test("ProtocolRequest infere os params pelo método", () => {
  expectTypeOf<ProtocolRequest<"progress.update">["params"]>().toEqualTypeOf<ProgressUpdateParams>();
  expectTypeOf<ProtocolRequest<"progress.update">["params"]["chapter"]["value"]>().toEqualTypeOf<string>();
});

test("ProtocolResult infere o resultado pelo método", () => {
  expectTypeOf<ProtocolResult<"work.resolve">>().toEqualTypeOf<WorkResolveResult>();
  expectTypeOf<ProtocolResult<"work.open">>().toEqualTypeOf<{ opened: true }>();
});
