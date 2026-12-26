function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

export function extractDominantColors(imgElement, maxColors = 6) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const MAX_DIM = 128;
  let width = imgElement.naturalWidth || imgElement.width;
  let height = imgElement.naturalHeight || imgElement.height;
  if (!width || !height) return [];

  if (width > height) {
    if (width > MAX_DIM) { height = Math.round((height * MAX_DIM) / width); width = MAX_DIM; }
  } else if (height > MAX_DIM) {
    width = Math.round((width * MAX_DIM) / height); height = MAX_DIM;
  }

  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(imgElement, 0, 0, width, height);

  let imageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch (err) {
    console.warn('canvas 无法读取像素', err);
    return [];
  }

  const data = imageData.data;
  const BITS = 5;
  const SHIFT = 8 - BITS;
  const buckets = new Map();

  // 🌟 设定参数（你可以根据喜好微调）
  const MIN_LUMINANCE = 30;      // 亮度低于 30 的极暗剪影直接过滤（0~255）
  const MERGE_THRESHOLD = 48;    // 合并颜色的欧氏距离，越大合并得越狠（原来只有 24）

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 125) continue;

    // 1. 过滤掉太暗的颜色（人物剪影、死黑）
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma < MIN_LUMINANCE) continue;

    // 2. 计算饱和度，给鲜艳的颜色加权
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    // 鲜艳的颜色权重最高是暗色的 3 倍
    const weight = 1 + sat * 2;

    const key = ((r >> SHIFT) << (2 * BITS)) | ((g >> SHIFT) << BITS) | (b >> SHIFT);
    let e = buckets.get(key);
    if (!e) { 
      e = { rSum: 0, gSum: 0, bSum: 0, count: 0, weightSum: 0 }; 
      buckets.set(key, e); 
    }
    e.rSum += r; e.gSum += g; e.bSum += b; 
    e.count += 1;
    e.weightSum += weight; // 统计加权后的分数
  }
  if (buckets.size === 0) return [];

  let total = 0;
  const list = [];
  for (const e of buckets.values()) {
    const c = e.count;
    if (!c) continue;
    const r = Math.round(e.rSum / c);
    const g = Math.round(e.gSum / c);
    const b = Math.round(e.bSum / c);
    list.push({ 
      rgb: { r, g, b }, 
      hex: rgbToHex(r, g, b), 
      count: c, 
      weightSum: e.weightSum,
      percentage: 0 
    });
    total += e.weightSum;
  }
  if (!total) return [];
  
  // 使用加权分数计算占比
  list.forEach((c) => { c.percentage = (c.weightSum / total) * 100; });
  list.sort((a, b) => b.weightSum - a.weightSum);

  // 3. 合并相近的颜色（阈值调大，让天空的橙色融为一体）
  const merged = [];
  for (const color of list) {
    let hit = false;
    for (const m of merged) {
      const dr = color.rgb.r - m.rgb.r;
      const dg = color.rgb.g - m.rgb.g;
      const db = color.rgb.b - m.rgb.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      
      if (dist < MERGE_THRESHOLD) {
        const n = m.weightSum + color.weightSum;
        // 按权重混合颜色
        m.rgb.r = Math.round((m.rgb.r * m.weightSum + color.rgb.r * color.weightSum) / n);
        m.rgb.g = Math.round((m.rgb.g * m.weightSum + color.rgb.g * color.weightSum) / n);
        m.rgb.b = Math.round((m.rgb.b * m.weightSum + color.rgb.b * color.weightSum) / n);
        m.hex = rgbToHex(m.rgb.r, m.rgb.g, m.rgb.b);
        m.weightSum = n;
        hit = true;
        break;
      }
    }
    if (!hit) merged.push({ ...color, rgb: { ...color.rgb } });
  }

  // 重新计算合并后的占比
  const sum = merged.reduce((s, c) => s + c.weightSum, 0);
  merged.forEach((c) => { c.percentage = (c.weightSum / sum) * 100; });
  merged.sort((a, b) => b.weightSum - a.weightSum);

  const finalColors = merged.slice(0, maxColors);
  const filtered = finalColors.filter((c) => c.percentage >= 0.8);
  return filtered.length ? filtered : finalColors;
}