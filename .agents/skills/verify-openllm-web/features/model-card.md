# Model card

The `Llama 3.2 1B` button in the header opens a card that tells the user which model runs, where it comes from, how it is quantized, and how the browser downloads and reuses the files to run the model locally.

## Sub-features

- `card-open` shows the card and closes it again.
- `card-build` names the model build that suits this device's GPU.
- `card-source` links to that build on Hugging Face.

## How to get to it (user POV)

- Choose `Llama 3.2 1B` in the header of any chat or of the home page.

## Driving it with verify.mjs

Preconditions: `$V launch`, on `/`.

- **Open.** Run `$V ab click '[data-testid=model-selector]'` and `$V ab wait --text 'Model Information'`. The card lists Maker, Size, Type, Quantization, Inference, Source and License. Its description says the first chat downloads uncached model files, later chats can reuse them, and inference runs on the device, not on a remote server.
- **Build.** Run `$V ab get text '[role=menu]'`. With no adapter or one without `shader-f16`, Quantization reads `4-bit weights, 32-bit activations (q4f32_1)`. An adapter with `shader-f16` should show `4-bit weights, 16-bit activations (q4f16_1)` instead; launch mode alone does not decide the build.
- **Source.** Run `$V ab get attr '[role=menu] a' href`. It points to the same build as Quantization, for example `https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC`.
- **Proof.** Run `$V proof model-card/open` while the card is open.
- **Close.** Run `$V ab press Escape`, then `$V ab wait --fn '!document.querySelector("[role=menu]")'` before checking that `$V ab get count '[role=menu]'` prints `0`.

## Gotchas

- The card offers no choice of model. It is information only.
- If the browser's adapter does not expose `shader-f16`, report `q4f16_1` as not reached.
- The card first renders with `q4f16_1` and corrects itself once the GPU check finishes. Wait for the text you expect.
- While the card is open the rest of the page ignores clicks. Close it before the next step.
