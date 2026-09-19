import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  Upload,
  X,
  Check,
  RotateCw,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Loader2,
  Image as ImageIcon,
  AlertCircle,
  Move
} from 'lucide-react';

interface ModalEditarFotoPerfilProps {
  isOpen: boolean;
  onClose: () => void;
  currentPhoto?: string;
  userName?: string;
  onSave: (croppedDataUrl: string) => Promise<void> | void;
  title?: string;
  mode?: 'dashboard' | 'form';
  isLoadingPhoto?: boolean;
}

const VIEWPORT_SIZE = 300;
const CROP_DIAMETER = 230;
const CROP_RADIUS = CROP_DIAMETER / 2;
const CENTER = VIEWPORT_SIZE / 2;

export default function ModalEditarFotoPerfil({
  isOpen,
  onClose,
  currentPhoto,
  userName = 'Aluno',
  onSave,
  title = 'Foto do Perfil',
  mode = 'dashboard',
  isLoadingPhoto = false,
}: ModalEditarFotoPerfilProps) {
  // Step: 'select' (choose image) | 'edit' (crop/zoom)
  const [step, setStep] = useState<'select' | 'edit'>('select');
  const [selectedImageSrc, setSelectedImageSrc] = useState<string | null>(null);
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);

  // Editor states
  const [zoom, setZoom] = useState<number>(1);
  const [baseScale, setBaseScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState<number>(0);

  // Interaction states
  const [isDraggingImage, setIsDraggingImage] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Dropzone drag-over state
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Status
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  // Reset states when opening/closing
  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      setSaveSuccess(false);
      setIsSaving(false);
      setStep('select');
      setSelectedImageSrc(null);
      setImageElement(null);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setRotation(0);
    }
  }, [isOpen]);

  // Process selected file
  const handleFileSelect = (file: File) => {
    setErrorMessage(null);
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Por favor, selecione um arquivo de imagem válido (PNG, JPG, JPEG, WEBP).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage('A imagem selecionada é muito grande (limite: 15MB). Escolha uma menor.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result;
      if (typeof result === 'string') {
        loadImage(result);
      }
    };
    reader.onerror = () => {
      setErrorMessage('Falha ao ler o arquivo de imagem.');
    };
    reader.readAsDataURL(file);
  };

  const loadImage = (src: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImageElement(img);
      setSelectedImageSrc(src);

      // Compute baseScale so that the image always covers the circle at zoom=1
      const minDimension = Math.min(img.naturalWidth, img.naturalHeight);
      const computedBaseScale = minDimension > 0 ? CROP_DIAMETER / minDimension : 1;
      setBaseScale(computedBaseScale);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setRotation(0);
      setStep('edit');
    };
    img.onerror = () => {
      setErrorMessage('Erro ao carregar a imagem. Tente outro arquivo.');
    };
    img.src = src;
  };

  // Adjust existing photo if available
  const handleAdjustCurrentPhoto = () => {
    if (currentPhoto) {
      loadImage(currentPhoto);
    }
  };

  // Reset pan and zoom to center
  const handleReset = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  };

  // Rotate 90 degrees
  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  // Zoom controls
  const handleZoomChange = (newZoom: number) => {
    setZoom(Math.max(1, Math.min(3, newZoom)));
  };

  // Mouse wheel zoom inside viewport
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((prev) => Math.max(1, Math.min(3, parseFloat((prev + delta).toFixed(2)))));
  };

  // Pointer drag events for smooth pan
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setIsDraggingImage(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setPanStart({ x: pan.x, y: pan.y });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingImage) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    setPan({
      x: panStart.x + dx,
      y: panStart.y + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDraggingImage) {
      setIsDraggingImage(false);
      try {
        (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
      } catch {
        // Safe ignore
      }
    }
  };

  // Generate cropped output canvas (400x400)
  const generateCroppedImage = useCallback((): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!imageElement) {
        reject(new Error('Nenhuma imagem carregada.'));
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 400;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) {
        reject(new Error('Falha ao obter contexto 2D do canvas.'));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Clear canvas
      ctx.clearRect(0, 0, 400, 400);

      // Save context state
      ctx.save();

      // Center of 400x400 output canvas is (200, 200)
      ctx.translate(200, 200);

      // Pan coordinates scaled to canvas output ratio
      const outputRatio = 400 / CROP_DIAMETER;
      ctx.translate(pan.x * outputRatio, pan.y * outputRatio);

      // Rotation around image center
      ctx.rotate((rotation * Math.PI) / 180);

      // Total scale
      const totalScale = baseScale * zoom * outputRatio;
      ctx.scale(totalScale, totalScale);

      // Draw image centered
      ctx.drawImage(
        imageElement,
        -imageElement.naturalWidth / 2,
        -imageElement.naturalHeight / 2
      );

      ctx.restore();

      // Export as high-quality JPEG (quality 0.88 gives ~35-45KB, optimal for web/database)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      resolve(dataUrl);
    });
  }, [imageElement, pan, rotation, baseScale, zoom]);

  // Handle Save
  const handleSave = async () => {
    if (isSaving) return;
    try {
      setIsSaving(true);
      setErrorMessage(null);
      const croppedDataUrl = await generateCroppedImage();

      await onSave(croppedDataUrl);
      setSaveSuccess(true);

      // Auto close after showing success
      setTimeout(() => {
        setIsSaving(false);
        onClose();
      }, 600);
    } catch (err: any) {
      setIsSaving(false);
      setErrorMessage(err?.message || 'Erro ao salvar a foto de perfil.');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      id="modal-editar-foto-perfil"
      className="fixed inset-0 bg-black/85 backdrop-blur-md z-[99999] flex items-center justify-center p-4 animate-fade-in text-left"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-foto-title"
    >
      <div className="bg-[#161616] border border-neutral-800 rounded-3xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-850">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-orange-500/10 text-orange-500 border border-orange-500/20">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 id="modal-foto-title" className="text-sm md:text-base font-black text-white tracking-tight">
                {title}
              </h3>
              <p className="text-[11px] text-neutral-400">
                {step === 'select' ? 'Selecione uma imagem' : 'Ajuste o enquadramento e o zoom'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-2 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800 transition cursor-pointer disabled:opacity-50"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ERROR BANNER */}
        {errorMessage && (
          <div className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* SUCCESS BANNER */}
        {saveSuccess && (
          <div className="mx-6 mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-xl text-green-400 text-xs flex items-center gap-2 animate-fade-in">
            <Check className="w-4 h-4 shrink-0" />
            <span>Foto atualizada com sucesso!</span>
          </div>
        )}

        {/* BODY */}
        <div className="p-6 overflow-y-auto flex-1">
          {step === 'select' ? (
            /* STEP 1: SELECT IMAGE / DROPZONE */
            <div className="space-y-5">
              {/* CURRENT PHOTO PREVIEW (IF AVAILABLE) */}
              <div className="flex flex-col items-center justify-center text-center py-2">
                <div className="w-24 h-24 rounded-full border-4 border-neutral-800 overflow-hidden bg-neutral-900 shadow-xl mb-3 relative group flex items-center justify-center">
                  {isLoadingPhoto ? (
                    <div className="flex flex-col items-center justify-center gap-1.5 p-2 text-center text-orange-400">
                      <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                      <span className="text-[9px] text-neutral-400 font-medium">Carregando...</span>
                    </div>
                  ) : currentPhoto ? (
                    <img
                      src={currentPhoto}
                      alt="Foto atual"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-orange-500 font-black text-2xl uppercase">
                      {userName.charAt(0) || 'A'}
                    </div>
                  )}
                </div>
                <p className="text-xs font-semibold text-white">{userName}</p>
                <span className="text-[10px] text-neutral-400">
                  {isLoadingPhoto ? 'Sincronizando foto com o servidor...' : currentPhoto ? 'Foto de perfil atual' : 'Nenhuma foto definida'}
                </span>
              </div>

              {/* DROPZONE */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileSelect(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition flex flex-col items-center justify-center gap-3 ${
                  isDragOver
                    ? 'border-orange-500 bg-orange-500/10'
                    : 'border-neutral-750 hover:border-orange-500/60 bg-neutral-900/50 hover:bg-neutral-900'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-500 flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-white">
                    Arraste uma foto aqui ou <span className="text-orange-500 underline">clique para escolher</span>
                  </p>
                  <p className="text-[10px] text-neutral-400 mt-1">
                    Formatos suportados: PNG, JPG, JPEG, WEBP (até 15MB)
                  </p>
                </div>
              </div>

              {/* HIDDEN INPUT */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png, image/jpeg, image/jpg, image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelect(file);
                  // Clear input so same file can be re-selected if desired
                  e.target.value = '';
                }}
              />

              {/* ACTION BUTTONS */}
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 px-4 bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-orange-500/20 active:scale-95"
                >
                  <Upload className="w-4 h-4" />
                  <span>Escolher Foto do Dispositivo</span>
                </button>

                {currentPhoto && (
                  <button
                    type="button"
                    onClick={handleAdjustCurrentPhoto}
                    disabled={isLoadingPhoto}
                    className={`w-full py-2.5 px-4 bg-neutral-850 hover:bg-neutral-800 border border-neutral-750 text-neutral-200 hover:text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 active:scale-95 ${
                      isLoadingPhoto ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5 text-orange-500" />
                    <span>{isLoadingPhoto ? 'Aguardando foto...' : 'Ajustar Enquadramento da Foto Atual'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* STEP 2: CROP & ZOOM INTERACTIVE EDITOR */
            <div className="space-y-4">
              {/* VIEWPORT WITH CIRCLE MASK */}
              <div className="flex flex-col items-center">
                <div
                  ref={viewportRef}
                  onWheel={handleWheel}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="relative rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-800 touch-none select-none shadow-inner"
                  style={{
                    width: `${VIEWPORT_SIZE}px`,
                    height: `${VIEWPORT_SIZE}px`,
                    cursor: isDraggingImage ? 'grabbing' : 'grab',
                  }}
                  title="Arraste para mover • Use o scroll para zoom"
                >
                  {/* TRANSFORMED IMAGE */}
                  {selectedImageSrc && (
                    <img
                      src={selectedImageSrc}
                      alt="Crop target"
                      draggable={false}
                      className="absolute pointer-events-none select-none max-w-none origin-center"
                      style={{
                        left: `${CENTER}px`,
                        top: `${CENTER}px`,
                        transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${baseScale * zoom})`,
                      }}
                    />
                  )}

                  {/* SVG CIRCULAR CUTOUT MASK OVERLAY */}
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none select-none"
                    width={VIEWPORT_SIZE}
                    height={VIEWPORT_SIZE}
                  >
                    <defs>
                      <mask id="avatar-crop-mask">
                        <rect x="0" y="0" width="100%" height="100%" fill="white" />
                        <circle cx={CENTER} cy={CENTER} r={CROP_RADIUS} fill="black" />
                      </mask>
                    </defs>
                    {/* Darkened area outside the circle */}
                    <rect
                      x="0"
                      y="0"
                      width="100%"
                      height="100%"
                      fill="rgba(0, 0, 0, 0.72)"
                      mask="url(#avatar-crop-mask)"
                    />
                    {/* Highlight crop circle border */}
                    <circle
                      cx={CENTER}
                      cy={CENTER}
                      r={CROP_RADIUS}
                      fill="none"
                      stroke="#f97316"
                      strokeWidth="2.5"
                    />
                  </svg>

                  {/* Drag hint badge */}
                  <div className="absolute top-2.5 left-2.5 px-2 py-1 bg-black/60 backdrop-blur-sm rounded-lg text-[9px] text-neutral-300 pointer-events-none flex items-center gap-1 font-semibold border border-white/10">
                    <Move className="w-3 h-3 text-orange-400" />
                    <span>Arraste para posicionar</span>
                  </div>
                </div>
              </div>

              {/* CONTROLS: ZOOM SLIDER */}
              <div className="space-y-2 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800">
                <div className="flex items-center justify-between text-[11px] font-bold text-neutral-300">
                  <span className="flex items-center gap-1.5">
                    <ZoomIn className="w-3.5 h-3.5 text-orange-500" />
                    <span>Zoom</span>
                  </span>
                  <span className="font-mono text-neutral-400 text-[10px]">
                    {Math.round(zoom * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.15)}
                    className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-750 text-neutral-300 hover:text-white transition cursor-pointer"
                    title="Diminuir Zoom"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>

                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.02"
                    value={zoom}
                    onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                    className="flex-1 accent-orange-500 h-1.5 bg-neutral-700 rounded-lg cursor-pointer"
                  />

                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.15)}
                    className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-750 text-neutral-300 hover:text-white transition cursor-pointer"
                    title="Aumentar Zoom"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                {/* AUXILIARY BUTTONS: ROTATE, RESET, CHANGE IMAGE */}
                <div className="flex items-center justify-between pt-2 border-t border-neutral-800 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleRotate}
                      className="px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-750 text-neutral-200 hover:text-white transition flex items-center gap-1 cursor-pointer"
                      title="Girar 90 graus"
                    >
                      <RotateCw className="w-3.5 h-3.5 text-orange-500" />
                      <span>Girar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-750 text-neutral-200 hover:text-white transition flex items-center gap-1 cursor-pointer"
                      title="Centralizar e resetar zoom"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Centralizar</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setStep('select');
                      setTimeout(() => fileInputRef.current?.click(), 100);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-neutral-400 hover:text-white transition flex items-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Trocar foto</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 border-t border-neutral-850 flex items-center justify-end gap-3 bg-neutral-900/30">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>

          {step === 'edit' && (
            <button
              type="button"
              id="btn-confirmar-salvar-foto-perfil"
              onClick={handleSave}
              disabled={isSaving || saveSuccess}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 shadow-lg shadow-orange-500/20 transition flex items-center gap-2 cursor-pointer active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : saveSuccess ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Foto Salva!</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{mode === 'dashboard' ? 'Salvar Foto' : 'Confirmar Recorte'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
