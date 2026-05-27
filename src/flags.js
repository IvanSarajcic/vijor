// Returns SVG string for each flag key
function star(cx, cy, r) {
  const inner = r * 0.382;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI / 5) - Math.PI / 2;
    const rad = i % 2 === 0 ? r : inner;
    pts.push(`${cx + Math.cos(a) * rad},${cy + Math.sin(a) * rad}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="#FFCC00"/>`;
}

function euStars() {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    out.push(star(450 + Math.cos(a) * 187, 300 + Math.sin(a) * 187, 40));
  }
  return out.join('');
}

function checkerboard(x, y, size, rows, cols) {
  const cell = size / cols;
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const fill = (r + c) % 2 === 0 ? '#FF0000' : '#fff';
      out.push(`<rect x="${x + c * cell}" y="${y + r * cell}" width="${cell}" height="${cell}" fill="${fill}"/>`);
    }
  }
  return out.join('');
}

export const svgFlags = {
  pl: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="300" fill="#fff"/>
    <rect y="300" width="900" height="300" fill="#DC143C"/>
  </svg>`,

  fr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="300" height="600" fill="#002395"/>
    <rect x="300" width="300" height="600" fill="#fff"/>
    <rect x="600" width="300" height="600" fill="#ED2939"/>
  </svg>`,

  de: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="200" fill="#000"/>
    <rect y="200" width="900" height="200" fill="#DD0000"/>
    <rect y="400" width="900" height="200" fill="#FFCE00"/>
  </svg>`,

  jp: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="600" fill="#fff"/>
    <circle cx="450" cy="300" r="180" fill="#BC002D"/>
  </svg>`,

  eu: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="600" fill="#003399"/>
    ${euStars()}
  </svg>`,

  ua: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="300" fill="#005BBB"/>
    <rect y="300" width="900" height="300" fill="#FFD500"/>
  </svg>`,

  hr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="200" fill="#FF0000"/>
    <rect y="200" width="900" height="200" fill="#fff"/>
    <rect y="400" width="900" height="200" fill="#0000FF"/>
    ${checkerboard(337, 112, 226, 5, 5)}
  </svg>`,

  nl: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <rect width="900" height="200" fill="#AE1C28"/>
    <rect y="200" width="900" height="200" fill="#fff"/>
    <rect y="400" width="900" height="200" fill="#21468B"/>
  </svg>`,
};

export async function makeTexture(THREE, key) {
  const svg = svgFlags[key];
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const tc = document.createElement('canvas');
      tc.width = 512;
      tc.height = 341; // ~3:2 ratio
      tc.getContext('2d').drawImage(img, 0, 0, tc.width, tc.height);
      URL.revokeObjectURL(url);
      resolve(new THREE.CanvasTexture(tc));
    };
    img.src = url;
  });
}
