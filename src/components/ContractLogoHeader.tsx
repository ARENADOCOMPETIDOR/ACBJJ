import React, { useState, useEffect } from 'react';
import {
  ContractLogoConfig,
  getContractLogoConfig,
  fetchRemoteContractLogoConfig,
  setInMemoryLogoConfig,
} from '../utils/contractLogoUtils';

interface ContractLogoHeaderProps {
  config?: ContractLogoConfig;
  title?: string;
  className?: string;
  showTitle?: boolean;
}

const SIZE_PRESET_MAP: Record<string, { maxH: string; tailwind: string }> = {
  small: { maxH: '48px', tailwind: 'max-h-12' },
  medium: { maxH: '80px', tailwind: 'max-h-20' },
  large: { maxH: '96px', tailwind: 'max-h-24' },
  banner: { maxH: '128px', tailwind: 'max-h-32' },
};

export function ContractLogoHeader({
  config: propConfig,
  title = 'ARENA DO COMPETIDOR',
  className = '',
  showTitle = true,
}: ContractLogoHeaderProps) {
  const [config, setConfig] = useState<ContractLogoConfig>(propConfig || getContractLogoConfig());

  useEffect(() => {
    if (propConfig) {
      setConfig(propConfig);
      return;
    }

    const handleUpdate = () => {
      setConfig(getContractLogoConfig());
    };

    const handleSync = (e: any) => {
      if (e?.detail?.key === 'arena_contract_logo_config' && e.detail.value) {
        const raw = e.detail.value;
        const updated: ContractLogoConfig = {
          ...getContractLogoConfig(),
          ...raw,
          alignment: raw.alignment || 'center',
          sizePreset: raw.sizePreset || 'medium',
        };
        setInMemoryLogoConfig(updated);
        setConfig(updated);
      }
    };

    window.addEventListener('arena_contract_logo_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('arena_system_sync', handleSync);

    // Ensure remote sync for incognito visitors, direct visitors, or cleared caches
    fetchRemoteContractLogoConfig().then((remote) => {
      if (remote) {
        setConfig(remote);
      }
    });

    return () => {
      window.removeEventListener('arena_contract_logo_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('arena_system_sync', handleSync);
    };
  }, [propConfig]);

  const activeConfig = propConfig || config;
  const { imageUrl, showBox, boxColor, alignment = 'center', sizePreset = 'medium' } = activeConfig;

  // Semantic alignment classes
  const alignContainerClass =
    alignment === 'left'
      ? 'flex flex-col items-start justify-start text-left'
      : alignment === 'right'
      ? 'flex flex-col items-end justify-end text-right'
      : 'flex flex-col items-center justify-center text-center';

  const justifyBox =
    alignment === 'left'
      ? 'justify-start'
      : alignment === 'right'
      ? 'justify-end'
      : 'justify-center';

  const sizeInfo = SIZE_PRESET_MAP[sizePreset] || SIZE_PRESET_MAP.medium;

  const imageMarginLeft = alignment === 'left' ? '0' : alignment === 'right' ? 'auto' : 'auto';
  const imageMarginRight = alignment === 'right' ? '0' : alignment === 'left' ? 'auto' : 'auto';

  return (
    <div className={`w-full max-w-full ${alignContainerClass} gap-2 mb-3 select-none ${className}`}>
      {imageUrl ? (
        showBox ? (
          <div
            className={`inline-flex items-center ${justifyBox} p-2 rounded-xl shadow-sm border border-neutral-200/50 transition-all max-w-full shrink-0 overflow-hidden`}
            style={{ backgroundColor: boxColor || '#ea580c' }}
          >
            <img
              src={imageUrl}
              alt="Logomarca Oficial"
              referrerPolicy="no-referrer"
              className={`${sizeInfo.tailwind} w-auto max-w-full object-contain block`}
              style={{
                maxWidth: '100%',
                maxHeight: sizeInfo.maxH,
                height: 'auto',
                width: 'auto',
                display: 'block',
                marginLeft: imageMarginLeft,
                marginRight: imageMarginRight,
                objectFit: 'contain',
              }}
            />
          </div>
        ) : (
          <div className={`w-full max-w-full flex ${justifyBox} items-center overflow-hidden`}>
            <img
              src={imageUrl}
              alt="Logomarca Oficial"
              referrerPolicy="no-referrer"
              className={`${sizeInfo.tailwind} w-auto max-w-full object-contain block`}
              style={{
                maxWidth: '100%',
                maxHeight: sizeInfo.maxH,
                height: 'auto',
                width: 'auto',
                display: 'block',
                marginLeft: imageMarginLeft,
                marginRight: imageMarginRight,
                objectFit: 'contain',
              }}
            />
          </div>
        )
      ) : (
        showBox ? (
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-black text-lg shadow-sm shrink-0 transition-all"
            style={{ backgroundColor: boxColor || '#ea580c' }}
          >
            AC
          </div>
        ) : (
          <div className="font-black text-2xl text-orange-600 tracking-wider shrink-0">
            AC
          </div>
        )
      )}

      {showTitle && title && (
        <span className="text-base sm:text-lg font-black tracking-widest text-neutral-900 uppercase block leading-tight mt-1">
          {title}
        </span>
      )}
    </div>
  );
}
