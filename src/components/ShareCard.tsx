import { useEffect, useMemo, useRef, useState } from 'react';

import type { WrappedData } from '../types';
import {
  buildShareCardModel,
  drawShareCard,
  shareCardToFile,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
} from '../utils/shareCard';

import styles from './ShareCard.module.css';

interface ShareCardProps {
  data: WrappedData;
}

/** Whether this browser can hand an image file to the system share sheet */
function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    return navigator.canShare({
      files: [new File([''], 'actual-wrapped.png', { type: 'image/png' })],
    });
  } catch {
    return false;
  }
}

export function ShareCard({ data }: ShareCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [shareSupported] = useState(canShareFiles);

  const model = useMemo(() => buildShareCardModel(data, { hideAmounts }), [data, hideAmounts]);

  useEffect(() => {
    if (canvasRef.current) {
      drawShareCard(canvasRef.current, model);
    }
  }, [model]);

  const createFile = async () => {
    if (!canvasRef.current) return null;
    const file = await shareCardToFile(canvasRef.current, data.year);
    if (!file) {
      setMessage('Could not create the image in this browser.');
    }
    return file;
  };

  const handleDownload = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const file = await createFile();
      if (!file) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const file = await createFile();
      if (!file) return;
      await navigator.share({
        files: [file],
        title: `My ${data.year} budget wrapped`,
      });
    } catch (error) {
      // Closing the share sheet is not an error worth reporting
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage('Sharing failed. You can download the image instead.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.shareCard} aria-label="Share your year">
      <h2 className={styles.heading}>Share your year</h2>
      <canvas
        ref={canvasRef}
        className={styles.preview}
        width={SHARE_CARD_WIDTH}
        height={SHARE_CARD_HEIGHT}
        role="img"
        aria-label={`Summary card for ${data.year}: ${model.hero.value} ${model.hero.label}`}
      />
      <label className={styles.option}>
        <input
          type="checkbox"
          checked={hideAmounts}
          onChange={event => setHideAmounts(event.target.checked)}
        />
        Hide amounts
      </label>
      <div className={styles.actions}>
        {shareSupported && (
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={handleShare}
            disabled={busy}
          >
            Share
          </button>
        )}
        <button
          type="button"
          className={`${styles.button} ${shareSupported ? '' : styles.primary}`}
          onClick={handleDownload}
          disabled={busy}
        >
          Download image
        </button>
      </div>
      <p className={styles.note} role="status">
        {message ?? 'The image is made in your browser. Nothing is uploaded.'}
      </p>
    </section>
  );
}
