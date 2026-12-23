import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { BarcodeFormat } from '../types';

interface BarcodeDisplayProps {
  value: string;
  format: BarcodeFormat;
  height?: number;
  width?: number;
  showValue?: boolean;
  className?: string;
}

export function BarcodeDisplay({
  value,
  format,
  height = 84,
  width = 2.2,
  showValue = true,
  className = '',
}: BarcodeDisplayProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);

  const cleanValue = value.trim();

  useEffect(() => {
    setFallbackNote(null);

    if (!cleanValue) return;

    if (format === 'QR') {
      let active = true;
      QRCode.toDataURL(cleanValue, {
        width: 280,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl('');
        });
      return () => {
        active = false;
      };
    }

    if (!svgRef.current) return;

    const digitsOnly = cleanValue.replace(/\s+/g, '');
    const isEan13Valid = format === 'EAN13' && /^\d{12,13}$/.test(digitsOnly);
    const selectedFormat = isEan13Valid ? 'EAN13' : 'CODE128';

    try {
      JsBarcode(svgRef.current, isEan13Valid ? digitsOnly : cleanValue, {
        format: selectedFormat,
        width,
        height,
        displayValue: showValue,
        fontSize: 16,
        font: 'JetBrains Mono, monospace',
        textMargin: 6,
        margin: 8,
        background: '#ffffff',
        lineColor: '#000000',
      });
      if (format === 'EAN13' && !isEan13Valid) {
        setFallbackNote('Encodé en Code 128 pour rester lisible en caisse.');
      }
    } catch {
      try {
        JsBarcode(svgRef.current, cleanValue, {
          format: 'CODE128',
          width: Math.max(1.5, width - 0.3),
          height,
          displayValue: showValue,
          fontSize: 15,
          font: 'JetBrains Mono, monospace',
          margin: 8,
          background: '#ffffff',
          lineColor: '#000000',
        });
        setFallbackNote('Encodé en Code 128.');
      } catch {
        setFallbackNote('Format non pris en charge.');
      }
    }
  }, [cleanValue, format, height, width, showValue]);

  if (!cleanValue) {
    return (
      <div className="text-center text-sm text-slate-500 py-4">
        Aucun code renseigné
      </div>
    );
  }

  if (format === 'QR') {
    return (
      <div className={`flex flex-col items-center justify-center bg-white rounded-xl p-3 ${className}`}>
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR code ${cleanValue}`}
            className="w-48 h-48 object-contain"
          />
        ) : (
          <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">
            Génération du QR code…
          </div>
        )}
        {showValue && (
          <p className="mt-2 font-mono text-sm tracking-wider text-slate-900 tabular-nums">
            {cleanValue}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center justify-center bg-white rounded-xl p-2 overflow-hidden ${className}`}>
      <svg ref={svgRef} className="max-w-full h-auto" aria-label={`Code-barres ${cleanValue}`} />
      {fallbackNote && (
        <p className="text-[11px] text-slate-500 mt-1">{fallbackNote}</p>
      )}
    </div>
  );
}
