import React, { useState, useEffect } from 'react';
import { Music, PlayCircle, X, Clipboard, ChevronDown, ChevronUp } from 'lucide-react';
import { GlassPanel } from './GlassPanel';

interface EmbeddedMediaPlayerProps {
  alwaysExpanded?: boolean;
}

const EmbeddedMediaPlayer: React.FC<EmbeddedMediaPlayerProps> = ({ alwaysExpanded = false }) => {
  const [mediaUrl, setMediaUrl] = useState('');
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'spotify' | 'youtube' | null>(null);
  const [isExpanded, setIsExpanded] = useState(alwaysExpanded);

  useEffect(() => {
    const saved = localStorage.getItem('aura-media-url');
    if (saved) {
      setMediaUrl(saved);
      parseAndSetEmbed(saved);
    }
  }, []);

  const parseAndSetEmbed = (url: string) => {
    if (!url.trim()) {
      setEmbedUrl(null);
      setMediaType(null);
      return;
    }

    try {
      const ytRegex = /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/i;
      const ytMatch = url.match(ytRegex);
      if (ytMatch && ytMatch[1]) {
        setEmbedUrl(`https://www.youtube.com/embed/${ytMatch[1]}?autoplay=0`);
        setMediaType('youtube');
        setIsExpanded(true);
        localStorage.setItem('aura-media-url', url);
        return;
      }

      const spotifyRegex = /spotify\.com\/([a-zA-Z0-9]+)\/([a-zA-Z0-9]+)/i;
      const spMatch = url.match(spotifyRegex);
      if (spMatch && spMatch[1] && spMatch[2]) {
        setEmbedUrl(`https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}?utm_source=generator`);
        setMediaType('spotify');
        setIsExpanded(true);
        localStorage.setItem('aura-media-url', url);
        return;
      }

      setEmbedUrl(null);
      setMediaType(null);
    } catch {
      setEmbedUrl(null);
      setMediaType(null);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    parseAndSetEmbed(mediaUrl);
  };

  const handlePasteUrl = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setMediaUrl(text.trim());
        parseAndSetEmbed(text.trim());
      }
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleClear = () => {
    setMediaUrl('');
    setEmbedUrl(null);
    setMediaType(null);
    localStorage.removeItem('aura-media-url');
  };

  if (!embedUrl && !isExpanded && !alwaysExpanded) {
    return (
      <GlassPanel style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <Music size={17} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
          <span style={{ fontSize: '0.88rem', fontWeight: 500 }}>Media Player</span>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Spotify / YouTube</span>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
          <button type="button" className="glass-button" onClick={handlePasteUrl} style={{ padding: '6px 10px', minBlockSize: '34px', fontSize: '0.8rem' }}>
            <Clipboard size={13} /> Paste Link
          </button>
          <button type="button" className="glass-button" onClick={() => setIsExpanded(true)} style={{ padding: '6px 10px', minBlockSize: '34px', fontSize: '0.8rem' }}>
            <ChevronDown size={14} /> Open
          </button>
        </div>
      </GlassPanel>
    );
  }

  return (
    <GlassPanel className="focus-mixer" style={{ width: '100%', display: 'flex', flexDirection: 'column', padding: '16px', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>
          <Music size={17} style={{ color: 'var(--accent-primary)' }} /> Media Player
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {mediaType === 'spotify' && (
            <span style={{ fontSize: '0.74rem', backgroundColor: '#1DB954', color: 'white', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>
              Spotify
            </span>
          )}
          {mediaType === 'youtube' && (
            <span style={{ fontSize: '0.74rem', backgroundColor: '#DC2626', color: 'white', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>
              YouTube
            </span>
          )}
          {!embedUrl && !alwaysExpanded && (
            <button
              type="button"
              className="glass-button"
              onClick={() => setIsExpanded(false)}
              style={{ padding: '4px 8px', minBlockSize: '30px', fontSize: '0.78rem' }}
              aria-label="Collapse media player"
            >
              <ChevronUp size={14} />
            </button>
          )}
        </div>
      </div>

      {!embedUrl ? (
        <form onSubmit={handleUrlSubmit} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="url"
            className="glass-input"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            placeholder="Paste YouTube or Spotify URL..."
            style={{ flex: 1, minWidth: '180px' }}
          />
          <button type="button" className="glass-button" onClick={handlePasteUrl} title="Paste from clipboard">
            <Clipboard size={15} /> Paste
          </button>
          <button type="submit" className="glass-button primary" disabled={!mediaUrl.trim()}>
            <PlayCircle size={15} /> Load
          </button>
        </form>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div
            style={{
              borderRadius: 'var(--shape-radius-sm, 7px)',
              overflow: 'hidden',
              background: 'rgba(0,0,0,0.35)',
              minHeight: mediaType === 'youtube' ? '200px' : '152px',
              position: 'relative',
            }}
          >
            <iframe
              src={embedUrl}
              width="100%"
              height="100%"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" onClick={handleClear} className="glass-button" style={{ fontSize: '0.8rem' }}>
              <X size={13} /> Clear Media
            </button>
          </div>
        </div>
      )}
    </GlassPanel>
  );
};

export default EmbeddedMediaPlayer;
