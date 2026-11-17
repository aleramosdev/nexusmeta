import { useEffect, useState } from 'react';
import { getImpersonateTenantId, getStoredToken } from '@/services/api';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { PostContentType } from '@/types';

export function AuthenticatedMediaPreview({
  mediaAssetId,
  mediaUrl,
  mediaFilename,
  contentType,
  className = '',
}: {
  mediaAssetId?: string | null;
  mediaUrl?: string | null;
  mediaFilename?: string | null;
  contentType: PostContentType;
  className?: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!mediaAssetId) {
      setBlobUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);

    const headers: Record<string, string> = {};
    const token = getStoredToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const imp = getImpersonateTenantId();
    if (imp) headers['X-Impersonate-Tenant'] = imp;

    fetch(`/api/posts/media/${encodeURIComponent(mediaAssetId)}`, {
      credentials: 'include',
      headers,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Falha ao carregar mídia');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mediaAssetId]);

  const effectiveSrc = mediaAssetId ? blobUrl : mediaUrl || null;
  if (!mediaAssetId && !mediaUrl) return null;

  if (loading) {
    return (
      <div className={`rounded-lg bg-[var(--surface-tertiary)]/70 p-4 flex items-center justify-center text-xs text-[var(--muted)] gap-2 ${className}`}>
        <AnimatedIconsax name="refresh" size={15} spinning />
        <span>Carregando mídia...</span>
      </div>
    );
  }

  if (failed || !effectiveSrc) {
    return (
      <div className={`rounded-lg bg-[var(--surface-tertiary)]/70 p-3 flex items-center gap-2 text-xs text-amber-500 ${className}`}>
        <AnimatedIconsax name="warning" size={15} />
        <span className="truncate">{mediaFilename || 'Pré-visualização indisponível'}</span>
      </div>
    );
  }

  if (contentType === 'video') {
    return (
      <video
        src={effectiveSrc}
        controls
        className={`w-full max-h-56 rounded-lg bg-black/80 object-contain ${className}`}
      />
    );
  }

  if (contentType === 'audio') {
    return (
      <div className={`rounded-lg bg-[var(--surface-tertiary)]/80 p-2.5 space-y-1.5 ${className}`}>
        <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
          <AnimatedIconsax name="volumeHigh" size={14} className="text-[var(--accent)]" />
          <span className="truncate">{mediaFilename || 'Áudio anexado'}</span>
        </div>
        <audio src={effectiveSrc} controls className="w-full h-8" />
      </div>
    );
  }

  if (contentType === 'document') {
    return (
      <div className={`rounded-lg bg-[var(--surface-tertiary)] border border-[var(--border)] p-3 flex items-center gap-3 ${className}`}>
        <div className="w-9 h-9 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center shrink-0">
          <AnimatedIconsax name="document" size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--foreground)] truncate">
            {mediaFilename || 'Documento anexado'}
          </div>
          <div className="text-[10px] text-[var(--muted)]">Enviado como anexo oficial WhatsApp</div>
        </div>
      </div>
    );
  }

  if (contentType === 'sticker') {
    return (
      <div className={`flex justify-center py-2 ${className}`}>
        <img
          src={effectiveSrc}
          alt={mediaFilename || 'Sticker'}
          className="w-28 h-28 object-contain rounded-xl drop-shadow"
        />
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={mediaFilename || 'Imagem da postagem'}
      className={`w-full max-h-60 object-cover rounded-lg border border-[var(--border)]/60 ${className}`}
    />
  );
}
