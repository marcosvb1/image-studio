// Choices shared by the pages and the server.

export const RATIOS = {
  "1:1": [1024, 1024],
  "16:9": [1344, 768],
  "9:16": [768, 1344],
  "4:3": [1152, 896],
  "3:4": [896, 1152],
} as const;
export type Ratio = keyof typeof RATIOS;
export const RATIO_IDS = Object.keys(RATIOS) as [Ratio, ...Ratio[]];

export const STYLES = {
  photo: {
    label: "Photo",
    suffix: "professional photograph, natural light, sharp focus",
  },
  cinematic: {
    label: "Cinematic",
    suffix: "cinematic film still, dramatic lighting, shallow depth of field",
  },
  illustration: {
    label: "Illustration",
    suffix: "digital illustration, clean shapes, vivid colors",
  },
  watercolor: {
    label: "Watercolor",
    suffix: "watercolor painting, soft washes, paper texture",
  },
  render: {
    label: "3D render",
    suffix: "3D render, soft global illumination, detailed materials",
  },
  lineart: { label: "Line art", suffix: "black ink line art, minimal shading" },
} as const;
export type StyleId = keyof typeof STYLES;
export const STYLE_IDS = Object.keys(STYLES) as [StyleId, ...StyleId[]];

export const MODEL_LABELS = {
  auto: "Auto",
  fast: "Fast",
  quality: "Quality",
} as const;
export type ModelChoice = keyof typeof MODEL_LABELS;

export const SOURCE_LABELS = {
  uploaded: "Uploaded",
  generated: "Generated",
  upscaled: "Upscaled",
  cutout: "Cutout",
} as const;
