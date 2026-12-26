import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { GithubIcon, LinkedinIcon } from '@/components/ui/icons';

export const HoverEffect = ({
  items,
  className,
}: {
  items: {
    imageSrc: string;
    name: string;
    github: string;
    linkedin: string;
  }[];
  className?: string;
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  return (
    <div
      className={cn(
        'grid grid-cols-1 md:grid-cols-2  lg:grid-cols-3  py-10',
        className
      )}
    >
      {items.map((item, idx) => (
        <div
          key={item.linkedin}
          className="relative group block p-2 h-full w-full"
          onMouseEnter={() => setHoveredIndex(idx)}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <AnimatePresence>
            {hoveredIndex === idx && (
              <motion.span
                className="absolute inset-0 h-full w-full bg-neutral-200 dark:bg-slate-800/[0.8] block  rounded-3xl"
                layoutId="hoverBackground"
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: { duration: 0.15 },
                }}
                exit={{
                  opacity: 0,
                  transition: { duration: 0.15, delay: 0.2 },
                }}
              />
            )}
          </AnimatePresence>
          <Card>
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-4">
                <img
                  src={item.imageSrc}
                  alt={item.name}
                  className="w-16 h-16 rounded-full object-cover border-2 border-zinc-700 dark:border-zinc-300"
                />
                <div className="absolute inset-0 rounded-full bg-gradient-to-t from-black/20 to-transparent dark:from-white/10"></div>
              </div>
              <CardTitle className="mb-6">
                <a
                  href={item.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="after:absolute after:inset-0"
                >
                  {item.name}
                </a>
              </CardTitle>
              <div className="relative z-10 flex gap-6 justify-center">
                <a
                  href={item.github}
                  aria-label={`${item.name} on GitHub`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:scale-110 transition-all duration-200 p-2 rounded-lg hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50"
                >
                  <GithubIcon size={20} />
                </a>
                <a
                  href={item.linkedin}
                  aria-label={`${item.name} on LinkedIn`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:scale-110 transition-all duration-200 p-2 rounded-lg hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50"
                >
                  <LinkedinIcon size={20} />
                </a>
              </div>
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
};

export const Card = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => {
  return (
    <div
      className={cn(
        'rounded-2xl h-full w-full p-4 overflow-hidden bg-white dark:bg-black border border-zinc-200 dark:border-white/[0.2] group-hover:border-slate-400 dark:group-hover:border-slate-700 relative z-20',
        className
      )}
    >
      <div className="p-4">{children}</div>
    </div>
  );
};
export const CardTitle = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => {
  return (
    <h4
      className={cn(
        'text-zinc-900 dark:text-zinc-100 font-semibold tracking-wide text-lg',
        className
      )}
    >
      {children}
    </h4>
  );
};
export const CardDescription = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => {
  return (
    <p
      className={cn(
        'mt-8 text-zinc-400 dark:text-zinc-600 tracking-wide leading-relaxed text-sm',
        className
      )}
    >
      {children}
    </p>
  );
};
