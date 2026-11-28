/**
 * The small flat pictures the stage (stage.ts) draws over the scene, each
 * drawn once on a canvas: the arrow that points to a ship off screen, the
 * dot that stands for a ship far from the followed one, and the label of a
 * part left behind.
 */
import { CanvasTexture, Sprite, SpriteMaterial } from 'three';

/** An arrow pointing up, drawn once (tinted by the pointer's color). */
export function arrowTexture(): CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(5, 8, 13, 0.95)';
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(size / 2, 3);
    g.lineTo(size - 5, size - 6);
    g.lineTo(size / 2, size - 12);
    g.lineTo(5, size - 6);
    g.closePath();
    g.stroke();
    g.fill();
  }
  return new CanvasTexture(canvas);
}

/** A small label in plain words (a part left behind's), drawn once; it hangs from its top (see updateLabels in stage.ts). */
export function labelSprite(text: string): Sprite {
  const ratio = 2;
  const font = `${12 * ratio}px system-ui, -apple-system, sans-serif`;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  // Up to two lines of at most about 190 CSS pixels.
  const lines: string[] = [];
  if (g) {
    g.font = font;
    let line = '';
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > 190 * ratio && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length > 2) lines.splice(2, lines.length - 2, `${lines[1]}…`);
    const width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 8 * ratio;
    canvas.width = width;
    canvas.height = lines.length * 16 * ratio + 4 * ratio;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.shadowColor = 'rgba(0, 0, 0, 0.9)';
    g.shadowBlur = 3 * ratio;
    g.fillStyle = '#e8ecf1';
    lines.forEach((l, k) => g.fillText(l, width / 2, 2 * ratio + k * 16 * ratio));
  }
  const sprite = new Sprite(
    new SpriteMaterial({
      map: new CanvasTexture(canvas),
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    }),
  );
  sprite.center.set(0.5, 1);
  sprite.userData['aspect'] = canvas.width / Math.max(1, canvas.height);
  sprite.userData['pixels'] = canvas.height / ratio;
  sprite.visible = false;
  // It is drawn away from the point it hangs from, so that point's being off screen says nothing.
  sprite.frustumCulled = false;
  sprite.renderOrder = 11;
  return sprite;
}

/** A round dot with a dark rim, newly drawn (tinted by each marker's color); the stage keeps one and shares it. */
export function drawDotTexture(): CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(5, 8, 13, 0.95)';
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(size / 2, size / 2, size * 0.32, 0, Math.PI * 2);
    g.fill();
  }
  return new CanvasTexture(canvas);
}
