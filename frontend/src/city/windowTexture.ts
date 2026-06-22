import * as THREE from "three";

let _cached: THREE.CanvasTexture | null = null;

// 32×64 canvas: near-black bg, warm window grid (~65% lit).
// Deterministic pattern — no random, same output every call.
export function getWindowTexture(): THREE.CanvasTexture {
  if (_cached) return _cached;

  const W = 32, H = 64;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Background: near-black building facade
  ctx.fillStyle = "#0a0c14";
  ctx.fillRect(0, 0, W, H);

  // Window grid: 4 cols × 8 rows of 5×5 px windows, 2px gap
  const cols = 4, rows = 8;
  const winW = 5, winH = 5;
  const gapX = (W - cols * winW) / (cols + 1);
  const gapY = (H - rows * winH) / (rows + 1);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Deterministic lit/dark: treat (r*cols+c) index as seed
      const idx = r * cols + c;
      // 65% lit pattern — use a simple hash based on position
      const lit = ((idx * 7 + r * 3 + c * 5) % 100) < 65;
      if (lit) {
        ctx.fillStyle = "#FFE6AE";
      } else {
        ctx.fillStyle = "#1a1e2e";
      }
      const x = gapX + c * (winW + gapX);
      const y = gapY + r * (winH + gapY);
      ctx.fillRect(Math.round(x), Math.round(y), winW, winH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  _cached = tex;
  return tex;
}
