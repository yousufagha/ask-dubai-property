import { describe, expect, it } from "vitest";
import { limiter } from "./limit";

/** A task that records when it starts and finishes only when told to. */
function gate(log: string[], name: string) {
  let open!: () => void;
  const done = new Promise<void>((r) => (open = r));
  return {
    open: () => open(),
    task: async () => {
      log.push(`start ${name}`);
      await done;
      log.push(`end ${name}`);
      return name;
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("limiter", () => {
  it("never runs more than two at once and starts the rest in order", async () => {
    const log: string[] = [];
    const twoAtATime = limiter(2);
    const gates = ["a", "b", "c", "d", "e"].map((n) => gate(log, n));
    const results = Promise.all(gates.map((g) => twoAtATime(g.task)));

    await tick();
    expect(log).toEqual(["start a", "start b"]);

    gates[1].open();
    await tick();
    expect(log).toEqual(["start a", "start b", "end b", "start c"]);

    // A newcomer while all places are taken waits behind d and e.
    const late = gate(log, "f");
    const lateResult = twoAtATime(late.task);
    gates[0].open();
    gates[2].open();
    await tick();
    expect(log.filter((l) => l.startsWith("start"))).toEqual(["start a", "start b", "start c", "start d", "start e"]);

    gates[3].open();
    gates[4].open();
    late.open();
    expect(await results).toEqual(["a", "b", "c", "d", "e"]);
    expect(await lateResult).toBe("f");

    let active = 0;
    let most = 0;
    for (const l of log) {
      active += l.startsWith("start") ? 1 : -1;
      most = Math.max(most, active);
    }
    expect(most).toBe(2);
  });

  it("frees the place when a task fails", async () => {
    const one = limiter(1);
    await expect(one(() => Promise.reject(new Error("timeout")))).rejects.toThrow("timeout");
    expect(await one(async () => "next")).toBe("next");
  });
});
