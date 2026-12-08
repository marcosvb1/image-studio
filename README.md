# Image Studio

Generate images from a text prompt, upscale them, cut out their backgrounds and keep everything in a shared library organised into projects.

Inspired by https://magnific.com

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Generate an image from a prompt with a model, aspect ratio, optional style and optional reference image.
- Upscale one or more images 2x or 4x with a faithful or a detail-adding model.
- Remove the background from one or more images and download transparent PNGs.
- Keep every upload and result in a searchable library and group images into private or team projects.

Left out: accounts and sign-in, which your Gateway handles; video, audio and 3D tools; workflow canvases and agents; stock images; other image editing tools; credits and billing; the public API and plugins.

## Setup

```sh
pnpm install
pnpm dev                 # run locally behind the local launcher
pnpm test                # unit tests
pnpm run deploy          # deploy to your Cloudflare account through your Gateway
```

The release checks in `checks/` run against a packed release with `node checks/<suite>.mjs` under the oss.new runtime.

The app needs no secrets or settings of its own. It uses a D1 database, an R2 bucket, a queue and Workers AI, all created on deploy.

- **Replicate API token** (optional, `everyapp provider add replicate`): turns on upscaling and background removal. Without it those pages say so and stay disabled. Get a token at https://replicate.com/account/api-tokens.

## Limitations

- Image generation runs on Workers AI and is billed to your Cloudflare account; upscaling and background removal are billed to your Replicate account.
- Uploads are limited to PNG, JPEG and WebP files up to 10 MB each.
- Only the local checks have run: real Workers AI and Replicate calls, and a real deployment, have not been tested here.
