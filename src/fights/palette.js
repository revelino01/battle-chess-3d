import { DataTexture, NearestFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';

// Every model is painted with these slots, and each side has its own colours.
// A slot is a vertical gradient [top, bottom]. tools/build-army.mjs writes the
// slot number into the texture coordinates, so the order must match the .glb.
export const SLOTS = [
  'skin', 'hairDark', 'hairBrown', 'hairGrey', 'eye', 'cloth', 'cloth2', 'accent',
  'leather', 'metal', 'metalDark', 'blade', 'gold', 'wood', 'eyeWhite', 'shadow',
];

const SHARED = {
  skin: [0xf9cdac, 0xeda27a],
  hairDark: [0x3a3338, 0x141114],
  hairBrown: [0xa8593c, 0x5f2a1c],
  hairGrey: [0xdedad3, 0x8d877f],
  eye: [0x1b2428, 0x000000],
  gold: [0xffe58a, 0xd08a1e],
  wood: [0xa9734a, 0x5f3a22],
  shadow: [0x1c1a20, 0x08070a],
};

const SIDES = {
  w: {
    cloth: [0xfffaf0, 0xcfc4ae],
    cloth2: [0xe9e0cd, 0xa79b84],
    accent: [0x5a97f0, 0x1b3f96],
    leather: [0xb98a5c, 0x7a5232],
    metal: [0xf4f7fa, 0x98a4b0],
    metalDark: [0xbfc9d3, 0x6b7683],
    blade: [0xffffff, 0xa9b8c6],
    eyeWhite: [0xffffff, 0xdfeaff],
  },
  b: {
    cloth: [0x514c5c, 0x1d1b24],
    cloth2: [0x3b3744, 0x141219],
    accent: [0xea3f48, 0x6b0e1c],
    leather: [0x6a4038, 0x2d1916],
    metal: [0x747887, 0x2d2f3a],
    metalDark: [0x4c4f5d, 0x1b1c24],
    blade: [0xe2e6ee, 0x7f8796],
    eyeWhite: [0xffd76a, 0xff8a2a],
  },
};

const SLOT_WIDTH = 8;
const HEIGHT = 64;

export function createPalette(color) {
  const width = SLOTS.length * SLOT_WIDTH;
  const data = new Uint8Array(width * HEIGHT * 4);
  SLOTS.forEach((slot, index) => {
    const [top, bottom] = SIDES[color][slot] ?? SHARED[slot];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < SLOT_WIDTH; x++) {
        // The last columns are a flat tone that the models use to pick out edges.
        const k = x >= SLOT_WIDTH - 1 ? 0.3 : y / (HEIGHT - 1);
        const at = (y * width + index * SLOT_WIDTH + x) * 4;
        for (let c = 0; c < 3; c++) {
          const shift = 16 - c * 8;
          data[at + c] = Math.round(((top >> shift) & 255) * (1 - k) + ((bottom >> shift) & 255) * k);
        }
        data[at + 3] = 255;
      }
    }
  });
  const texture = new DataTexture(data, width, HEIGHT, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
