# Model card

The `Llama 3.2 1B` button in the header opens a card that tells the user which model runs, where it comes from, how it is quantized, and that it runs in their browser.

## Sub-features

- `card-open` shows the card and closes it again.
- `card-build` names the model build that suits this device's GPU.
- `card-source` links to that build on Hugging Face.

## How to get to it (user POV)

- Choose `Llama 3.2 1B` in the header of any chat or of the home page.

## Driving it with verify.mjs

Preconditions: `$V launch`, on `/`.

- **Open.** Run `$V ab click '[data-testid=model-selector]'` and `$V ab wait --text 'Model Information'`. The card lists Maker, Size, Type, Quantization, Inference, Source and License.
- **Build.** Run `$V ab get text '[role=menu]'`. With no adapter, or with `--webgpu` or `--gpu`, Quantization reads `4-bit weights, 32-bit activations (q4f32_1)`.
- **Source.** Run `$V ab get attr '[role=menu] a' href`. It is `https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC`, the same build as Quantization.
- **Proof.** Run `$V proof model-card/open` while the card is open.
- **Close.** Run `$V ab press Escape`. `$V ab get count '[role=menu]'` prints `0`.

## Gotchas

- The card offers no choice of model. It is information only.
- The `q4f16_1` build appears only on a GPU with `shader-f16`. Neither the software GPU nor the maintainer's GPU in Chrome has it, so report that variant as not reached.
- The card first renders with `q4f16_1` and corrects itself once the GPU check finishes. Wait for the text you expect.
- While the card is open the rest of the page ignores clicks. Close it before the next step.
