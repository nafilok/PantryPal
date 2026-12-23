import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-web/wasm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

async function verifyDepletionModel() {
  const modelPath = path.join(rootDir, 'public', 'models', 'depletion_model.onnx');
  const cfgPath = path.join(rootDir, 'public', 'models', 'depletion_feature_config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const bytes = fs.readFileSync(modelPath);

  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });

  // Skenario 1: Beras 4.5 kg, pakai ~0.65 kg/hari, mode Normal (harus ~6-8 hari)
  // Skenario 2: Beras 4.5 kg, pakai ~0.65 kg/hari, mode Ada Tamu (harus lebih cepat habis ~4-6 hari)
  const makeVec = (modeIndex) => {
    const modeOhe = [0, 0, 0, 0];
    modeOhe[modeIndex] = 1;
    return [
      Math.log1p(4.5), // current_stock_log1p
      Math.log1p(0.65), // avg_daily_usage_7d_log1p
      Math.log1p(0.65), // avg_daily_usage_30d_log1p
      10, // days_since_last_restock
      4, // member_count
      4.5 / 3.0, // stock_to_min_ratio
      4.5 / 0.65, // naive_days_left_7d
      4.5 / 0.65, // naive_days_left_30d
      1.0, // usage_acceleration
      0, // is_perishable
      1, // is_staple
      180, // days_to_expiry
      1, 0, 0, 0, 0, 0, // cat_beras_sembako
      ...modeOhe,
    ];
  };

  const batch = new Float32Array([...makeVec(0), ...makeVec(2)]);
  const tensor = new ort.Tensor('float32', batch, [2, cfg.feature_count]);
  const out = await session.run({ [cfg.input_name]: tensor });
  const preds = Array.from(out[cfg.output_name].data);

  console.log('[Verify ORT-Web] Depletion Normal vs Ada Tamu (hari):', preds.map((x) => Number(x.toFixed(2))));
  if (!(preds[0] > 3 && preds[0] < 15 && preds[1] < preds[0])) {
    throw new Error(`Prediksi depletion tidak masuk akal: ${JSON.stringify(preds)}`);
  }
}

async function verifyMenuModel() {
  const modelPath = path.join(rootDir, 'public', 'models', 'menu_ranker_model.onnx');
  const cfgPath = path.join(rootDir, 'public', 'models', 'menu_feature_config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const bytes = fs.readFileSync(modelPath);

  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });

  // Kandidat 1: Bahan lengkap (1.0), pakai sayur hampir layu (0.75), cocok mode hemat (1.0)
  const goodRecipe = [1.0, 0.9, 0, 0.75, 0.5, 0.17, 0.14, 1.0, 1, 1, 0, 0.75, 0.1, 1.0, 0.7, 0.88];
  // Kandidat 2: Bahan kurang banyak (0.25), 3 bahan hilang, mahal & lama
  const badRecipe = [0.25, 0.2, 3, 0.0, 0.0, 0.85, 0.9, 0.1, 0, 0, 1, 0.3, 0.6, 0.1, 0.3, 0.15];

  const batch = new Float32Array([...goodRecipe, ...badRecipe]);
  const tensor = new ort.Tensor('float32', batch, [2, cfg.feature_count]);
  const out = await session.run({ [cfg.input_name]: tensor });
  const probs = out[cfg.output_name].data;
  const pGood = probs[1];
  const pBad = probs[3];

  console.log('[Verify ORT-Web] Menu Ranker prob Good vs Bad:', [Number(pGood.toFixed(4)), Number(pBad.toFixed(4))]);
  if (!(pGood > 0.8 && pBad < 0.2 && pGood > pBad)) {
    throw new Error(`Probabilitas menu ranker tidak sesuai: good=${pGood}, bad=${pBad}`);
  }
}

await verifyDepletionModel();
await verifyMenuModel();
console.log('[Verify ORT-Web] SEMUA MODEL ONNX LULUS UJI INFERENSI WASM!');
