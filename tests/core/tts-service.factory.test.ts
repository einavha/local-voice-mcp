// Mock child_process to avoid actual Python execution in tests
jest.mock("child_process", () => ({
  spawn: jest.fn(),
  exec: jest.fn(),
}));

import { ChatterboxEngine } from "../../src/core/chatterbox.engine";
import { KokoroEngine } from "../../src/core/kokoro.engine";
import { TTSService } from "../../src/core/tts-service.factory";

describe("TTSService", () => {
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    jest.clearAllMocks();
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe("Engine Selection", () => {
    it("should default to chatterbox engine when TTS_ENGINE is not set", () => {
      delete process.env.TTS_ENGINE;
      const service = new TTSService();
      expect(service.getEngineType()).toBe("chatterbox");
      expect(service.getEngineName()).toBe("chatterbox");
    });

    it("should use chatterbox engine when TTS_ENGINE is set to chatterbox", () => {
      process.env.TTS_ENGINE = "chatterbox";
      const service = new TTSService();
      expect(service.getEngineType()).toBe("chatterbox");
      expect(service.getEngineName()).toBe("chatterbox");
    });

    it("should use kokoro engine when TTS_ENGINE is set to kokoro", () => {
      process.env.TTS_ENGINE = "kokoro";
      const service = new TTSService();
      expect(service.getEngineType()).toBe("kokoro");
      expect(service.getEngineName()).toBe("kokoro");
    });

    it("should default to chatterbox for unknown engine types", () => {
      process.env.TTS_ENGINE = "unknown-engine";
      const service = new TTSService();
      expect(service.getEngineType()).toBe("chatterbox");
      expect(service.getEngineName()).toBe("chatterbox");
    });

    it("should handle case-insensitive engine names", () => {
      process.env.TTS_ENGINE = "KOKORO";
      const service = new TTSService();
      expect(service.getEngineType()).toBe("kokoro");
    });
  });

  it("routes overlapping requests independently and preserves the default", async () => {
    process.env.TTS_ENGINE = "chatterbox";
    jest.spyOn(KokoroEngine.prototype, "ensureReady").mockResolvedValue();
    jest.spyOn(KokoroEngine.prototype, "synthesize").mockResolvedValue("kokoro.wav");
    jest.spyOn(ChatterboxEngine.prototype, "synthesize").mockResolvedValue("chatterbox.wav");
    const service = new TTSService();
    await expect(Promise.all([
      service.synthesize("First", {}, "kokoro"),
      service.synthesize("Second", {}),
    ])).resolves.toEqual(["kokoro.wav", "chatterbox.wav"]);
    expect(service.getEngineType()).toBe("chatterbox");
  });

  describe("Engine Interface", () => {
    it("should provide getStatus method", async () => {
      const service = new TTSService();
      const status = await service.getStatus();
      
      expect(status).toHaveProperty("ready");
      expect(status).toHaveProperty("capabilities");
      expect(status).toHaveProperty("engineName");
      expect(Array.isArray(status.capabilities)).toBe(true);
    });

    it("should return chatterbox capabilities for default engine", async () => {
      delete process.env.TTS_ENGINE;
      const service = new TTSService();
      const status = await service.getStatus();

      expect(status.engineName).toBe("chatterbox");
      expect(status.capabilities).toContain("voice-cloning");
      expect(status.capabilities).toContain("paralinguistic-tags");
      expect(status.capabilities).toContain("multi-architecture");
    });

    it("should return kokoro capabilities when kokoro is selected", async () => {
      process.env.TTS_ENGINE = "kokoro";
      const service = new TTSService();
      const status = await service.getStatus();
      
      expect(status.engineName).toBe("kokoro");
      expect(status.capabilities).toContain("multi-language");
      expect(status.capabilities).toContain("multi-voice");
    });
  });

  describe("Validation", () => {
    it("accepts Chatterbox reference audio", async () => {
      jest.spyOn(ChatterboxEngine.prototype, "synthesize").mockResolvedValue("audio.wav");
      const service = new TTSService();
      await expect(service.synthesize("Hello", { referenceAudio: "/path/to/audio.wav" }, "chatterbox"))
        .resolves.toBe("audio.wav");
    });

    it("validates the speed for the configured Kokoro engine", async () => {
      process.env.TTS_ENGINE = "kokoro";
      jest.spyOn(KokoroEngine.prototype, "ensureReady").mockResolvedValue();
      jest.spyOn(KokoroEngine.prototype, "synthesize").mockResolvedValue("audio.wav");
      const service = new TTSService();
      await expect(service.synthesize("Hello", { speed: 1, language: "en-us" })).resolves.toBe("audio.wav");
      await expect(service.synthesize("Hello", { speed: 3 })).rejects.toThrow("Speed");
    });
  });
});
