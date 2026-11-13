import React, { useState } from 'react';
import { cn } from '@/lib/utils';

interface HexagonBackgroundProps {
  className?: string;
  children?: React.ReactNode;
}

/**
 * Fundo acetinado em camadas (estilo Supabase / Raycast):
 * grade sutil em hairline + foco radial discreto no topo + spotlight suave.
 */
export function HexagonBackground({ className, children }: HexagonBackgroundProps) {
  const [mousePos, setMousePos] = useState({ x: -1000, y: -1000 });

  return (
    <div
      onMouseMove={(e) => setMousePos({ x: e.clientX, y: e.clientY })}
      className={cn(
        'relative min-h-screen w-full overflow-x-hidden bg-[var(--background)] text-[var(--foreground)]',
        className
      )}
    >
      {/* Top ambient emerald sheen */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] z-0"
        style={{
          background:
            'radial-gradient(65% 75% at 50% 0%, color-mix(in oklch, var(--accent) 11%, transparent), transparent 72%)',
        }}
      />

      {/* Subtle architectural hairline grid */}
      <div
        className="pointer-events-none fixed inset-0 z-0 bg-studio-grid opacity-55"
        style={{
          maskImage: 'radial-gradient(ellipse 80% 70% at 50% 20%, black 35%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 80% 70% at 50% 20%, black 35%, transparent 100%)',
        }}
      />

      {/* Subtle cursor highlight */}
      <div
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(460px circle at ${mousePos.x}px ${mousePos.y}px, color-mix(in oklch, var(--accent) 5%, transparent), transparent 70%)`,
        }}
      />

      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
