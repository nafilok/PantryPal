import * as ort from 'onnxruntime-web/wasm';
import type { AiEngineStatus } from '../types/models';

export interface DepletionFeatureConfig {
  model_name: string;
  version: string;
  algorithm: string;
  trained_at: string;
  input_name: string;
  output_name: string;
  feature_names: string[];
  feature_count: number;
  categories: string[];
  household_modes: string[];
  mode_multipliers: Record<string, number>;
  bounds: Record<string, [number, number]>;
  cold_start_min_cycles: number;
}

export interface MenuFeatureConfig {
  model_name: string;
  version: string;
  algorithm: string;
  trained_at: string;
  input_name: string;
  output_name: string;
  output_names: string[];
  positive_class_index: number;
  feature_names: string[];
  feature_count: number;
  bounds: Record<string, [number, number]>;
}

export interface LoadedDepletionBundle {
  session: ort.InferenceSession;
  config: DepletionFeatureConfig;
}

export interface LoadedMenuBundle {
  session: ort.InferenceSession;
  config: MenuFeatureConfig;
}

let ortConfigured = false;
let depletionPromise: Promise<LoadedDepletionBundle | null> | null = null;
let menuPromise: Promise<LoadedMenuBundle | null> | null = null;

const statusState: AiEngineStatus = {
  depletionModelLoaded: false,
  menuModelLoaded: false,
  depletionModelVersion: '-',
  menuModelVersion: '-',
  depletionAlgorithm: 'Memuat...',
  menuAlgorithm: 'Memuat...',
};

function configureOrtEnvironment(): void {
  if (ortConfigured) return;
  const baseUrl = import.meta.env.BASE_URL || './';
  // Arahkan WASM ke aset lokal public/ort/ agar 100% jalan offline tanpa CDN
  // dan single-thread agar aman di hosting statis gratis tanpa header COOP/COEP
  ort.env.wasm.wasmPaths = `${baseUrl}ort/`;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ortConfigured = true;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
  return (await res.json()) as T;
}

async function loadOnnxSession(modelUrl: string): Promise<ort.InferenceSession> {
  configureOrtEnvironment();
  const res = await fetch(modelUrl);
  if (!res.ok) throw new Error(`Gagal memuat model ${modelUrl} (${res.status})`);
  const buffer = await res.arrayBuffer();
  return ort.InferenceSession.create(buffer, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
}

export function getDepletionBundle(): Promise<LoadedDepletionBundle | null> {
  if (!depletionPromise) {
    depletionPromise = (async () => {
      try {
        const baseUrl = import.meta.env.BASE_URL || './';
        const [config, session] = await Promise.all([
          fetchJson<DepletionFeatureConfig>(`${baseUrl}models/depletion_feature_config.json`),
          loadOnnxSession(`${baseUrl}models/depletion_model.onnx`),
        ]);
        statusState.depletionModelLoaded = true;
        statusState.depletionModelVersion = config.version;
        statusState.depletionAlgorithm = config.algorithm;
        return { session, config };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[AI Depletion] Beralih ke perhitungan otomatis lokal:', msg);
        statusState.depletionModelLoaded = false;
        statusState.depletionAlgorithm = 'Mode Rumus Hemat (Cadangan)';
        statusState.lastError = msg;
        return null;
      }
    })();
  }
  return depletionPromise;
}

export function getMenuRankerBundle(): Promise<LoadedMenuBundle | null> {
  if (!menuPromise) {
    menuPromise = (async () => {
      try {
        const baseUrl = import.meta.env.BASE_URL || './';
        const [config, session] = await Promise.all([
          fetchJson<MenuFeatureConfig>(`${baseUrl}models/menu_feature_config.json`),
          loadOnnxSession(`${baseUrl}models/menu_ranker_model.onnx`),
        ]);
        statusState.menuModelLoaded = true;
        statusState.menuModelVersion = config.version;
        statusState.menuAlgorithm = config.algorithm;
        return { session, config };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[AI Menu] Beralih ke pencocokan resep lokal:', msg);
        statusState.menuModelLoaded = false;
        statusState.menuAlgorithm = 'Mode Pencocokan Bahan (Cadangan)';
        statusState.lastError = msg;
        return null;
      }
    })();
  }
  return menuPromise;
}

export async function preloadAiModels(): Promise<AiEngineStatus> {
  await Promise.all([getDepletionBundle(), getMenuRankerBundle()]);
  return getAiEngineStatus();
}

export function getAiEngineStatus(): AiEngineStatus {
  return { ...statusState };
}

export { ort };
