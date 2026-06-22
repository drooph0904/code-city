import * as THREE from "three";

let _cached: THREE.CanvasTexture | null = null;

// 16×24 low-res canvas: sparse window grid (~50% lit), NearestFilter for crisp pixels.
export function getWindowTexture(): THREE.CanvasTexture {
  if (_cached) return _cached;

  const W = 16, H = 24;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Transparent/dark facade base
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#08091200";
  ctx.fillRect(0, 0, W, H);

  // 2 cols × 4 rows of 3×3 px windows, 2px gap — deterministic ~50% lit
  const cols = 2, rows = 4;
  const winW = 3, winH = 3;
  const gapX = (W - cols * winW) / (cols + 1);  // = (16-6)/3 = ~3.3
  const gapY = (H - rows * winH) / (rows + 1);  // = (24-12)/5 = 2.4

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      // ~50% lit: alternating with a twist to avoid uniform checkerboard
      const lit = ((idx * 5 + r * 3 + c * 7) % 10) < 5;
      ctx.fillStyle = lit ? "#FFE6AE" : "#0d0f1a";
      const px = Math.round(gapX + c * (winW + gapX));
      const py = Math.round(gapY + r * (winH + gapY));
      ctx.fillRect(px, py, winW, winH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  _cached = tex;
  return tex;
}
