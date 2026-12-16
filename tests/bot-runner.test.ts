import { describe, expect, it } from "vitest";
import { LocalRunner, RemoteRunner } from "../services/bot-runner";

const startupConfig = {
  nodeVersion: "22",
  entryFile: "index.js",
  installCommand: "npm install",
  startCommand: "npm start",
  autoRestart: true,
  memoryLimitMb: 256,
  environment: {},
};

describe("BotRunner adapters", () => {
  it("LocalRunner informa indisponibilidad sin crear estados o logs ficticios", async () => {
    const runner = new LocalRunner();
    expect(runner.mode).toBe("LOCAL");
    await expect(runner.getStatus("bot-1")).rejects.toMatchObject({ code: "LOCAL_RUNTIME_UNAVAILABLE" });
    await expect(runner.start("bot-1")).rejects.toMatchObject({ code: "LOCAL_RUNTIME_UNAVAILABLE" });
    await expect(runner.getLogs("bot-1")).rejects.toMatchObject({ code: "LOCAL_RUNTIME_UNAVAILABLE" });
  });

  it("RemoteRunner rechaza cada operación hasta tener API de tareas y aislamiento verificado", async () => {
    const runner = new RemoteRunner();
    expect(runner.mode).toBe("VPS");
    await expect(runner.getStatus("bot-1")).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await expect(runner.start("bot-1")).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await expect(runner.stop("bot-1")).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await expect(runner.restart("bot-1")).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await expect(runner.getLogs("bot-1", 20)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await expect(runner.saveStartupConfig("bot-1", startupConfig)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
  });
});
