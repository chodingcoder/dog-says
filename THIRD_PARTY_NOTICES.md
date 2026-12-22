# Third-party notices

Dog Says is MIT licensed (see [LICENSE](LICENSE)). It ships the following work by others, unchanged unless noted.

## Vision model

| | |
|---|---|
| Files | `model/vision-q8.onnx.part1` … `part5` (one file cut into five pieces; put together they are byte-identical to the original) |
| What | CLIP ViT-B/32 image encoder, 8-bit quantized ONNX |
| From | `Xenova/clip-vit-base-patch32` on Hugging Face, file `onnx/vision_model_quantized.onnx` |
| SHA-256 | `583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299` |
| Original model | CLIP by OpenAI, `openai/clip-vit-base-patch32` |
| License | MIT. Copyright (c) 2021 OpenAI |

```
MIT License

Copyright (c) 2021 OpenAI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Runtime

| | |
|---|---|
| Files | `vendor/ort/ort.wasm.bundle.min.mjs`, `vendor/ort/ort-wasm-simd-threaded.wasm` |
| What | ONNX Runtime Web 1.31.1 (`onnxruntime-web` on npm), the WebAssembly build |
| License | MIT. Copyright (c) Microsoft Corporation |

```
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Photos

The photos in `samples/` and `test/fixtures/` come from Wikimedia Commons. Each was released into the public domain
or under CC0 by its author; they are 500-pixel copies of the originals. Thank you to the people who shared them.

| File | Original on Wikimedia Commons | Author | Terms |
|---|---|---|---|
| `yawn.jpg` (also in `samples/`) | [Barlow Ganj dog (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Barlow_Ganj_dog_(Unsplash).jpg) | Akshay Madan | CC0 |
| `ball.jpg` (also in `samples/`) | [Schuba.jpg](https://commons.wikimedia.org/wiki/File:Schuba.jpg) | Dschuba at Dutch Wikipedia | Public domain |
| `belly-up.jpg` (also in `samples/`) | [Chien a l'envers.jpg](https://commons.wikimedia.org/wiki/File:Chien_a_l%27envers.jpg) | Anone | Public domain |
| `play-bow.jpg` | [PrazskyKrysar.JPG](https://commons.wikimedia.org/wiki/File:PrazskyKrysar.JPG) | Igor.skokan at English Wikipedia | Public domain |
| `sleeping.jpg` | [Csele the dog is sleeping.jpg](https://commons.wikimedia.org/wiki/File:Csele_the_dog_is_sleeping.jpg) | Darnyi Zsóka | Public domain |
| `tongue.jpg` | [CaretoBuda.JPG](https://commons.wikimedia.org/wiki/File:CaretoBuda.JPG) | Xainza | Public domain |
| `head-tilt.jpg` | [Chilean Fox Terrier.jpg](https://commons.wikimedia.org/wiki/File:Chilean_Fox_Terrier.jpg) | Uploader "y" on Wikimedia Commons | CC0 |
| `side-eye.jpg` | [Foto de Perfil Pingo Pirata.jpg](https://commons.wikimedia.org/wiki/File:Foto_de_Perfil_Pingo_Pirata.jpg) | Davialcantara95 | CC0 |
| `curled.jpg` | [Marley, a Shetland sheepdog, lying on a bed - 20051210.jpg](https://commons.wikimedia.org/wiki/File:Marley,_a_Shetland_sheepdog,_lying_on_a_bed_-_20051210.jpg) | Kokostephi | Public domain |

## Photos used only for measuring and training

The small "heads" in `js/model/heads.js` (512 numbers per signal) were fitted on fingerprints of about
4,000 photos from Wikimedia Commons, using the category each photo was filed under as its label
(see [docs/ACCURACY.md](docs/ACCURACY.md)). Those photos are not part of this repository and cannot be recovered
from the heads. `scripts/lab/` holds the scripts that list, download and fingerprint them again.
