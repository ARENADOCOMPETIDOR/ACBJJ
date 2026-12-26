import React, { useState } from 'react';
import { acceptArenaLiveTerms, recordExternalLiveOpen } from '../utils/arenaSfuClient';
import ArenaLiveAccessNotice from './ArenaLiveAccessNotice';

type Props = {
  streamId: string;
  streamTitle?: string;
  targetUrl: string;
  userName?: string;
  token?: string | null;
  onClose: () => void;
};

export default function ArenaExternalLiveGate({ streamId, streamTitle, targetUrl, userName = '', token, onClose }: Props) {
  const [displayName, setDisplayName] = useState(userName);
  const [checked, setChecked] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');

  const handleAccept = async () => {
    if (!checked || accepting || !displayName.trim()) return;
    const normalizedUrl = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(normalizedUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') throw new Error('Link externo inválido.');
    } catch {
      setError('O link externo desta transmissão está inválido. Avise o professor responsável.');
      return;
    }

    // Abre a janela dentro do gesto do usuário para evitar bloqueio do navegador após as chamadas à API.
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      setError('O navegador bloqueou a nova janela. Permita pop-ups para a Arena e tente novamente.');
      return;
    }

    setAccepting(true);
    setError('');
    try {
      const accepted = await acceptArenaLiveTerms(streamId, displayName.trim(), token);
      await recordExternalLiveOpen(streamId, accepted.acceptanceId, token);
      popup.opener = null;
      popup.location.replace(parsedUrl.toString());
      onClose();
    } catch (failure) {
      popup.close();
      setError((failure as Error).message || 'Não foi possível registrar o aceite e abrir a transmissão.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <ArenaLiveAccessNotice
      streamTitle={streamTitle}
      userName={displayName}
      requiresName
      onUserNameChange={setDisplayName}
      checked={checked}
      onCheckedChange={setChecked}
      onAccept={() => void handleAccept()}
      onCancel={onClose}
      accepting={accepting}
      error={error}
    />
  );
}
