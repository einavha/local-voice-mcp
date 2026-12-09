/**
 * TTS Service Factory
 * 
 * Provides a centralized service for TTS operations that automatically
 * selects and manages the appropriate TTS engine based on configuration.
 */

import { ITTSEngine, TTSOptions, TTSEngineStatus } from "./tts-engine.interface";
import { ChatterboxEngine } from "./chatterbox.engine";
import { KokoroEngine } from "./kokoro.engine";
import { logger } from "../utils/logger";

export type TTSEngineType = "chatterbox" | "kokoro";

export function isTTSEngineType(value: unknown): value is TTSEngineType {
  return value === "chatterbox" || value === "kokoro";
}

export class TTSService {
  private readonly engines: Record<TTSEngineType, ITTSEngine> = {
    chatterbox: new ChatterboxEngine(),
    kokoro: new KokoroEngine(),
  };
  private readonly engineType: TTSEngineType;

  constructor() {
    const configured = process.env.TTS_ENGINE?.toLowerCase();
    this.engineType = isTTSEngineType(configured) ? configured : "chatterbox";
    if (configured && configured !== this.engineType) {
      logger.warn(`Unknown TTS engine: ${configured}. Defaulting to chatterbox.`);
    }
  }

  async ensureReady(): Promise<void> {
    await this.engines[this.engineType].ensureReady();
  }

  async synthesize(text: string, options: TTSOptions, type = this.engineType): Promise<string> {
    const engine = this.engines[type];
    engine.validateOptions(options);
    await engine.ensureReady();
    return engine.synthesize(text, options);
  }

  async getStatus(): Promise<TTSEngineStatus> {
    return this.engines[this.engineType].getStatus();
  }

  async shutdown(): Promise<void> {
    await Promise.all(Object.values(this.engines).map(engine => engine.shutdown()));
  }

  getEngineType(): TTSEngineType {
    return this.engineType;
  }

  getEngineName(): string {
    return this.engines[this.engineType].engineName;
  }
}
