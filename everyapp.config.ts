import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "image-studio",
  name: "Image Studio",
  description:
    "Generate images from a prompt, upscale them, remove their backgrounds and group them into projects.",
  resources: {
    d1: ["DB"],
    r2: ["files"],
    ai: ["AI"],
    queues: [{ name: "JOBS", consumer: { maxRetries: 2 } }],
  },
  capabilities: {
    replicate: {
      access: "read",
      why: "Runs the upscaling and background-removal models.",
      docs: "https://replicate.com/account/api-tokens",
    },
  },
  features: {
    processing: {
      name: "Upscaling and background removal",
      why: "Upscale images and cut out their backgrounds.",
      capabilities: ["replicate"],
    },
  },
});
