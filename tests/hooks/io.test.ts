import { describe, it, expect } from "vitest";
import { Readable } from "node:stream";
import { readHookInput } from "../../src/hooks/io";

describe("readHookInput", () => {
  it("parses JSON from a stream", async () => {
    const stream = Readable.from([JSON.stringify({ hook_event_name: "Stop", a: 1 })]);
    const input = await readHookInput(stream);
    expect(input.hook_event_name).toBe("Stop");
    expect((input as any).a).toBe(1);
  });

  it("returns an empty object for empty input", async () => {
    const stream = Readable.from([""]);
    expect(await readHookInput(stream)).toEqual({});
  });
});
