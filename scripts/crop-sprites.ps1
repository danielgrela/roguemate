$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$spriteDir = Join-Path $scriptDir 'sprites'
# Solo los originales: el atlas del juego lo monta build-sprites.py a partir de este.
$outAtlas = Join-Path $spriteDir 'base-atlas.png'

$csharp = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class SpriteCropper {
  public static int BuildAtlas(string spriteDir, string[] sheets, string outPath) {
    const int grid = 6;
    const int cellOut = 64;
    const int pad = 4;
    const int atlasCols = 12;
    const int atlasRows = 12;

    using (var atlas = new Bitmap(atlasCols * cellOut, atlasRows * cellOut, PixelFormat.Format32bppArgb))
    using (var gAtlas = Graphics.FromImage(atlas)) {
      gAtlas.Clear(Color.Transparent);
      gAtlas.InterpolationMode = InterpolationMode.HighQualityBicubic;
      gAtlas.SmoothingMode = SmoothingMode.HighQuality;
      gAtlas.PixelOffsetMode = PixelOffsetMode.HighQuality;

      int idx = 0;
      foreach (var sheetName in sheets) {
        string sheetPath = Path.Combine(spriteDir, sheetName);
        using (var src = new Bitmap(sheetPath)) {
          int w = src.Width;
          int h = src.Height;
          double cw = (double)w / grid;
          double ch = (double)h / grid;

          for (int row = 0; row < grid; row++) {
            for (int col = 0; col < grid; col++) {
              int x0 = (int)Math.Floor(col * cw);
              int y0 = (int)Math.Floor(row * ch);
              int x1 = (int)Math.Floor((col + 1) * cw);
              int y1 = (int)Math.Floor((row + 1) * ch);
              int sw = x1 - x0;
              int sh = y1 - y0;

              using (var cell = new Bitmap(sw, sh, PixelFormat.Format32bppArgb)) {
                using (var gCell = Graphics.FromImage(cell)) {
                  gCell.DrawImage(src, new Rectangle(0, 0, sw, sh), new Rectangle(x0, y0, sw, sh), GraphicsUnit.Pixel);
                }

                var rect = new Rectangle(0, 0, sw, sh);
                var data = cell.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                int stride = data.Stride;
                byte[] bytes = new byte[stride * sh];
                Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);

                bool[] visited = new bool[sw * sh];
                var q = new Queue<int>();

                Func<int, int, bool> isNearWhite = (px, py) => {
                  int off = py * stride + px * 4;
                  return bytes[off] >= 232 && bytes[off + 1] >= 232 && bytes[off + 2] >= 232;
                };

                for (int x = 0; x < sw; x++) {
                  int kTop = x;
                  if (!visited[kTop] && isNearWhite(x, 0)) { visited[kTop] = true; q.Enqueue(kTop); }
                  int kBot = (sh - 1) * sw + x;
                  if (!visited[kBot] && isNearWhite(x, sh - 1)) { visited[kBot] = true; q.Enqueue(kBot); }
                }
                for (int y = 0; y < sh; y++) {
                  int kL = y * sw;
                  if (!visited[kL] && isNearWhite(0, y)) { visited[kL] = true; q.Enqueue(kL); }
                  int kR = y * sw + (sw - 1);
                  if (!visited[kR] && isNearWhite(sw - 1, y)) { visited[kR] = true; q.Enqueue(kR); }
                }

                while (q.Count > 0) {
                  int cur = q.Dequeue();
                  int cx = cur % sw;
                  int cy = cur / sw;
                  bytes[cy * stride + cx * 4 + 3] = 0;

                  if (cx > 0) { int nk = cur - 1; if (!visited[nk] && isNearWhite(cx - 1, cy)) { visited[nk] = true; q.Enqueue(nk); } }
                  if (cx < sw - 1) { int nk = cur + 1; if (!visited[nk] && isNearWhite(cx + 1, cy)) { visited[nk] = true; q.Enqueue(nk); } }
                  if (cy > 0) { int nk = cur - sw; if (!visited[nk] && isNearWhite(cx, cy - 1)) { visited[nk] = true; q.Enqueue(nk); } }
                  if (cy < sh - 1) { int nk = cur + sw; if (!visited[nk] && isNearWhite(cx, cy + 1)) { visited[nk] = true; q.Enqueue(nk); } }
                }

                // Remove 1px bright anti-alias fringe touching transparent background
                for (int y = 1; y < sh - 1; y++) {
                  for (int x = 1; x < sw - 1; x++) {
                    int off = y * stride + x * 4;
                    if (bytes[off + 3] > 0 && bytes[off] >= 210 && bytes[off + 1] >= 210 && bytes[off + 2] >= 210) {
                      if (bytes[off - 4 + 3] == 0 || bytes[off + 4 + 3] == 0 || bytes[off - stride + 3] == 0 || bytes[off + stride + 3] == 0) {
                        bytes[off + 3] = 0;
                      }
                    }
                  }
                }

                int minX = sw, minY = sh, maxX = -1, maxY = -1;
                for (int y = 0; y < sh; y++) {
                  for (int x = 0; x < sw; x++) {
                    if (bytes[y * stride + x * 4 + 3] > 0) {
                      if (x < minX) minX = x;
                      if (y < minY) minY = y;
                      if (x > maxX) maxX = x;
                      if (y > maxY) maxY = y;
                    }
                  }
                }

                Marshal.Copy(bytes, 0, data.Scan0, bytes.Length);
                cell.UnlockBits(data);

                if (maxX >= minX && maxY >= minY) {
                  int bw = maxX - minX + 1;
                  int bh = maxY - minY + 1;
                  double maxSide = cellOut - pad * 2;
                  double scale = Math.Min(maxSide / bw, maxSide / bh);
                  int dw = (int)Math.Round(bw * scale);
                  int dh = (int)Math.Round(bh * scale);
                  int ax = (idx % atlasCols) * cellOut + (cellOut - dw) / 2;
                  int ay = (idx / atlasCols) * cellOut + (cellOut - dh) / 2;
                  gAtlas.DrawImage(cell, new Rectangle(ax, ay, dw, dh), new Rectangle(minX, minY, bw, bh), GraphicsUnit.Pixel);
                }
              }
              idx++;
            }
          }
        }
      }

      atlas.Save(outPath, ImageFormat.Png);
      return idx;
    }
  }
}
'@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
$sheets = @('sheet_relics.jpg', 'sheet_weapons.jpg', 'sheet_magic.jpg', 'sheet_misc.jpg')
$count = [SpriteCropper]::BuildAtlas($spriteDir, $sheets, $outAtlas)
Write-Host "Atlas saved: $outAtlas ($count icons)"
