import meta from '@/assets/meta.svg';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  WEBLLM_MODEL_F16,
  WEBLLM_MODEL_F32,
  pickDefaultModel,
  type DefaultModelId,
} from '@/ai-module/webllm-engine';
import { Info } from 'lucide-react';
import { useEffect, useState } from 'react';

const QUANTIZATION = {
  [WEBLLM_MODEL_F16]: '4-bit weights, 16-bit activations (q4f16_1)',
  [WEBLLM_MODEL_F32]: '4-bit weights, 32-bit activations (q4f32_1)',
} satisfies Record<DefaultModelId, string>;

export function ModelSelector({
  className,
}: Pick<React.ComponentProps<typeof Button>, 'className'>) {
  const [modelId, setModelId] = useState<DefaultModelId>(WEBLLM_MODEL_F16);

  useEffect(() => {
    let cancelled = false;
    pickDefaultModel()
      .then(id => {
        if (!cancelled) setModelId(id);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const sourceUrl = `https://huggingface.co/mlc-ai/${modelId}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          data-testid="model-selector"
          variant="outline"
          className={cn('md:px-2 md:h-[34px]', className)}
        >
          <img src={meta} alt="Meta" className="w-4 h-4" />
          Llama 3.2 1B
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center gap-2">
          <Info className="w-4 h-4" />
          Model Information
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="p-2 space-y-2">
          <div>
            <h4 className="font-medium text-sm">Llama 3.2 1B Instruct</h4>
            <p className="text-xs text-muted-foreground mt-1">
              Multilingual large language model optimized for dialogue use cases
              and summarization tasks.
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Your first chat downloads the model files if they aren't already
              cached. Your browser can reuse the cached files for later chats. A
              browser with WebGPU runs the model on your device, not on a remote
              inference server.
            </p>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Maker:</span>
              <span className="flex items-center gap-1">
                <img src={meta} alt="Meta" className="w-4 h-4" />
                Meta Platforms
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Size:</span>
              <span>1B parameters</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Type:</span>
              <span className="text-right">
                Instruction-tuned, MLC-compiled
              </span>
            </div>
            <div className="flex justify-between gap-4 text-xs">
              <span className="text-muted-foreground shrink-0">
                Quantization:
              </span>
              <span className="text-right">{QUANTIZATION[modelId]}</span>
            </div>
            <div className="flex justify-between gap-4 text-xs">
              <span className="text-muted-foreground shrink-0">Inference:</span>
              <span className="text-right">
                WebLLM (MLC) on WebGPU, in your browser
              </span>
            </div>
            <div className="flex justify-between gap-4 text-xs">
              <span className="text-muted-foreground shrink-0">Source:</span>
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-right underline underline-offset-2 break-all"
              >
                huggingface.co/mlc-ai/{modelId}
              </a>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">License:</span>
              <span>Llama 3.2 Community License Agreement</span>
            </div>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
