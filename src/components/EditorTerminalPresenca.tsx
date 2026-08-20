import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  Save,
  RotateCcw,
  Eye,
  EyeOff,
  Move,
  Type,
  Layout,
  Layers,
  Image as ImageIcon,
  Monitor,
  CheckCircle2,
  AlertCircle,
  XCircle,
  ScanLine,
  Loader2,
  Building,
  Volume2,
  Maximize2,
  LogOut,
  User,
  Sliders,
  CreditCard,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ChevronUp,
  ChevronDown,
  Upload,
  Check,
  X,
  Maximize,
  Grid,
  ZoomIn,
  ZoomOut,
  Group,
  Ungroup,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  Sparkles,
} from 'lucide-react';
import { User as UserType } from '../types';
import {
  TerminalLayoutConfig,
  ElementStyle,
  SAFE_FONTS,
  DEFAULT_ELEMENT_STYLES,
  DEFAULT_TERMINAL_LAYOUT_CONFIG,
  getTerminalLayoutFromLocalStorage,
  fetchTerminalLayoutFromApi,
  saveTerminalLayoutToApi,
} from '../utils/terminalLayoutUtils';
import { getContractLogoConfig, saveContractLogoConfig } from '../utils/contractLogoUtils';
import { processAndResizeUploadedImage } from '../utils/imageUtils';
import {
  TerminalGridMeshOverlay,
  TerminalCenterGuides,
  TerminalPixelRulers,
  TerminalResolutionBadge,
  TerminalCalibrationToolbar,
  RESOLUTION_PRESETS,
} from './TerminalCalibrationOverlay';

interface EditorTerminalPresencaProps {
  usuarioLogado?: UserType | null;
  onBack?: () => void;
  onClose?: () => void;
}

// Friendly display names and categories for layout elements
const ELEMENT_METADATA: Record<
  string,
  { name: string; category: 'header' | 'stage' | 'status' | 'success' | 'error' | 'footer'; description?: string }
> = {
  // CABEÇALHO
  header_logo: { name: 'Logomarca do Terminal', category: 'header' },
  header_academyName: { name: 'Nome da Academia', category: 'header' },
  header_unitName: { name: 'Nome da Unidade', category: 'header' },
  header_clockBox: { name: 'Box do Relógio e Data', category: 'header' },
  header_clock: { name: 'Relógio Digital (Texto)', category: 'header' },
  header_date: { name: 'Data por Extenso (Texto)', category: 'header' },
  header_controls: { name: 'Botões de Controle (Áudio/Tela Cheia/Sair)', category: 'header' },
  terminalCalibrationButton: { name: 'Botão Calibração', category: 'header', description: 'Botão flutuante de calibração do terminal' },

  // ÁREA CENTRAL — BOX PRINCIPAL (CONTAINER PAI REDIMENSIONÁVEL)
  stage_card: {
    name: 'Box Principal (Container Pai)',
    category: 'stage',
    description: 'Container / Grupo pai redimensionável da área central do terminal. Ao redimensionar ou mover, todos os elementos internos acompanham proporcionalmente.',
  },
  stage_badge: { name: 'Selo "Terminal Portaria"', category: 'stage' },
  stage_title: { name: 'Título "REGISTRO DE PRESENÇA"', category: 'stage' },
  stage_scannerIcon: { name: 'Box Ícone do Scanner', category: 'stage' },
  stage_waitingTitle: { name: 'Título "AGUARDANDO LEITURA"', category: 'stage' },
  stage_subtitle: { name: 'Mensagem de Instrução', category: 'stage' },
  stage_scannerInput: { name: 'Campo de Leitura HID', category: 'stage' },
  manualCardInput: { name: 'Entrada Manual — CARD ID', category: 'stage', description: 'Campo para digitação manual da carteirinha (CARD-XXXX-XXXX)' },

  // ESTADO IDENTIFICANDO / REGISTRANDO
  ident_title: { name: 'Título "IDENTIFICANDO..."', category: 'status' },
  ident_subtitle: { name: 'Subtítulo "IDENTIFICANDO"', category: 'status' },
  reg_title: { name: 'Título "REGISTRANDO..."', category: 'status' },
  reg_subtitle: { name: 'Subtítulo "REGISTRANDO"', category: 'status' },

  // SUCESSO
  success_badge: { name: 'Selo "PRESENÇA CONFIRMADA"', category: 'success' },
  success_photo: { name: 'Foto do Atleta', category: 'success' },
  success_userName: { name: 'Nome do Atleta', category: 'success' },
  success_userType: { name: 'Tipo/Perfil (ALUNO/PROFESSOR)', category: 'success' },
  success_belt: { name: 'Faixa / Graduação', category: 'success' },
  success_entryTime: { name: 'Horário de Entrada', category: 'success' },
  success_entryDate: { name: 'Data de Entrada', category: 'success' },
  success_message: { name: 'Mensagem "BOM TREINO! OSS!"', category: 'success' },

  // ERRO / DUPLICIDADE
  error_badge: { name: 'Selo "CARTEIRINHA NÃO ENCONTRADA"', category: 'error' },
  error_title: { name: 'Título Erro Credencial', category: 'error' },
  error_message: { name: 'Mensagem Erro Credencial', category: 'error' },
  dup_badge: { name: 'Selo "PRESENÇA JÁ REGISTRADA"', category: 'error' },
  dup_userName: { name: 'Nome Atleta Duplicado', category: 'error' },
  dup_message: { name: 'Mensagem Duplicidade', category: 'error' },
  dberror_badge: { name: 'Selo "ERRO BANCO DE DADOS"', category: 'error' },
  dberror_title: { name: 'Título Falha Servidor', category: 'error' },
  dberror_message: { name: 'Mensagem Falha Servidor', category: 'error' },

  // RODAPÉ
  footer_terminalBadge: { name: 'Badge Rodapé "Terminal Operacional"', category: 'footer' },
  footer_connectionBadge: { name: 'Badge Rodapé "Cloud SQL Sync"', category: 'footer' },
};

type PreviewStateMode = 'WAITING' | 'IDENTIFYING' | 'REGISTERING' | 'SUCCESS' | 'NOT_FOUND' | 'DUPLICATE' | 'ERROR';

export default function EditorTerminalPresenca({ usuarioLogado, onBack, onClose }: EditorTerminalPresencaProps) {
  // Check Admin Authorization
  const isAdmin = useMemo(() => {
    if (!usuarioLogado) return true;
    const tipo = (usuarioLogado.tipo || '').toLowerCase();
    if (tipo === 'admin' || tipo === 'administrador' || tipo === 'master') return true;
    const email = (usuarioLogado.email || '').toLowerCase();
    if (
      email === 'admin@admin.com' ||
      email === 'acbjj@acbjj.com.br' ||
      email.includes('admin') ||
      email.includes('unicruz') ||
      email.includes('yuricruz')
    ) return true;
    const nome = (usuarioLogado.nome || '').toUpperCase();
    if (nome.includes('ADMIN') || nome.includes('URI CRUZ') || nome.includes('YURI CRUZ')) return true;
    return false;
  }, [usuarioLogado]);

  // Config State
  const [config, setConfig] = useState<TerminalLayoutConfig>(getTerminalLayoutFromLocalStorage());
  const [selectedKeys, setSelectedKeys] = useState<string[]>(['header_logo']);
  const [previewState, setPreviewState] = useState<PreviewStateMode>('WAITING');
  const [searchLayer, setSearchLayer] = useState('');

  // Canvas Zoom / Grid Snap / Alignment Guides / Calibration
  const [editorZoom, setEditorZoom] = useState<number>(0); // 0 = FIT (Ajustar à tela), or 0.4 - 2.5
  const [gridSnapEnabled, setGridSnapEnabled] = useState<boolean>(true);
  const [gridSnapSize, setGridSnapSize] = useState<number>(10);
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(true);
  const [showCenterGuides, setShowCenterGuides] = useState<boolean>(true);
  const [showRulers, setShowRulers] = useState<boolean>(true);
  const [previewResolution, setPreviewResolution] = useState<string>('1920x1080');
  const [snapGuideLines, setSnapGuideLines] = useState<{ x?: number; y?: number }>({});

  const workspaceContainerRef = useRef<HTMLDivElement>(null);
  const [workspaceSize, setWorkspaceSize] = useState<{ width: number; height: number }>({ width: 1200, height: 800 });

  // Dynamic Workspace Size Tracking for pixel-perfect Fit-to-Area Scaling
  useEffect(() => {
    if (!workspaceContainerRef.current) return;
    const updateSize = () => {
      if (workspaceContainerRef.current) {
        const rect = workspaceContainerRef.current.getBoundingClientRect();
        setWorkspaceSize({
          width: Math.max(320, rect.width),
          height: Math.max(320, rect.height),
        });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(workspaceContainerRef.current);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const activePreset = useMemo(() => {
    return RESOLUTION_PRESETS[previewResolution] || RESOLUTION_PRESETS['1920x1080'];
  }, [previewResolution]);

  const targetWidth = useMemo(() => {
    return typeof activePreset.width === 'number' ? activePreset.width : Math.max(800, workspaceSize.width - 48);
  }, [activePreset, workspaceSize.width]);

  const targetHeight = useMemo(() => {
    return typeof activePreset.height === 'number' ? activePreset.height : Math.max(600, workspaceSize.height - 48);
  }, [activePreset, workspaceSize.height]);

  const autoFitScale = useMemo(() => {
    const pad = 48;
    const availW = Math.max(200, workspaceSize.width - pad);
    const availH = Math.max(200, workspaceSize.height - pad);
    return Math.min(availW / targetWidth, availH / targetHeight);
  }, [workspaceSize, targetWidth, targetHeight]);

  const effectiveZoom = editorZoom === 0 ? autoFitScale : editorZoom;

  const handleResetCalibrationView = () => {
    setEditorZoom(0); // Reset to FIT
    setGridSnapEnabled(true);
    setGridSnapSize(10);
    setShowGridOverlay(true);
    setShowCenterGuides(true);
    setShowRulers(true);
    setPreviewResolution('1920x1080');
  };

  // Save & Reset Modals
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  // Logo config state
  const [logoConfig, setLogoConfig] = useState(getContractLogoConfig());
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Canvas Dragging & Marquee Selection State
  const canvasRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isMarquee, setIsMarquee] = useState(false);
  const [marqueeBox, setMarqueeBox] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null);

  // Resizing state for Parent Container (stage_card) and custom elements
  const [isResizing, setIsResizing] = useState(false);
  const [activeResizeHandle, setActiveResizeHandle] = useState<string | null>(null);
  const resizeStartRef = useRef<{
    key: string;
    handle: string;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startScale: number;
    startXPos: number;
    startYPos: number;
  }>({
    key: '',
    handle: '',
    startX: 0,
    startY: 0,
    startWidth: 680,
    startHeight: 520,
    startScale: 1,
    startXPos: 0,
    startYPos: 0,
  });

  const dragStartRef = useRef<{
    x: number;
    y: number;
    initialPosMap: Record<string, { x: number; y: number; unitX: string; unitY: string }>;
  }>({ x: 0, y: 0, initialPosMap: {} });

  // Load configuration from API on mount
  useEffect(() => {
    fetchTerminalLayoutFromApi().then((loadedConfig) => {
      setConfig(loadedConfig);
      if (loadedConfig.gridSnapEnabled !== undefined) setGridSnapEnabled(loadedConfig.gridSnapEnabled);
      if (loadedConfig.gridSnapSize !== undefined) setGridSnapSize(loadedConfig.gridSnapSize);
    });
  }, []);

  // Primary active element key for single-element property inspection
  const primarySelectedKey = useMemo(() => {
    return selectedKeys.length > 0 ? selectedKeys[selectedKeys.length - 1] : null;
  }, [selectedKeys]);

  const primaryElement = useMemo(() => {
    if (!primarySelectedKey) return null;
    return config.elements[primarySelectedKey] || DEFAULT_ELEMENT_STYLES[primarySelectedKey] || null;
  }, [config, primarySelectedKey]);

  // Update a single element property
  const updateElementStyle = useCallback((key: string, updates: Partial<ElementStyle>) => {
    setConfig((prev) => {
      const current = prev.elements[key] || DEFAULT_ELEMENT_STYLES[key] || {};
      return {
        ...prev,
        elements: {
          ...prev.elements,
          [key]: {
            ...current,
            ...updates,
          },
        },
      };
    });
  }, []);

  // Bulk update properties for all currently selected elements
  const updateSelectedElements = useCallback((updates: Partial<ElementStyle>) => {
    setConfig((prev) => {
      const nextElements = { ...prev.elements };
      selectedKeys.forEach((key) => {
        const current = nextElements[key] || DEFAULT_ELEMENT_STYLES[key] || {};
        nextElements[key] = {
          ...current,
          ...updates,
        };
      });
      return {
        ...prev,
        elements: nextElements,
      };
    });
  }, [selectedKeys]);

  // Fine adjust a numerical property with delta (+1, +10, +100, -1, -10, -100)
  const adjustProperty = (prop: keyof ElementStyle, delta: number) => {
    selectedKeys.forEach((key) => {
      const current = config.elements[key] || DEFAULT_ELEMENT_STYLES[key];
      if (!current) return;
      const val = (current[prop] as number) ?? 0;
      let newVal = val + delta;
      if (prop === 'scale') newVal = Math.max(0.1, Math.round((val + delta) * 100) / 100);
      if (prop === 'fontSize' || prop === 'width' || prop === 'height' || prop === 'borderRadius' || prop === 'padding') {
        newVal = Math.max(0, newVal);
      }
      updateElementStyle(key, { [prop]: newVal });
    });
  };

  // Memoized check if selected keys form a group
  const isSelectedGrouped = useMemo(() => {
    if (selectedKeys.length === 0) return false;
    const firstGroup = config.elements[selectedKeys[0]]?.group;
    return !!firstGroup && selectedKeys.every((k) => config.elements[k]?.group === firstGroup);
  }, [selectedKeys, config]);

  // Group / Ungroup Selected Elements
  const handleToggleGroup = () => {
    if (selectedKeys.length === 0) return;
    const groupId = `grupo_${Date.now()}`;
    setConfig((prev) => {
      const nextElements = { ...prev.elements };
      const nextGroups = { ...(prev.groups || {}) };

      const firstGroup = nextElements[selectedKeys[0]]?.group;
      const allSameGroup = firstGroup && selectedKeys.every((k) => nextElements[k]?.group === firstGroup);

      if (allSameGroup) {
        // Ungroup
        selectedKeys.forEach((k) => {
          if (nextElements[k]) nextElements[k] = { ...nextElements[k], group: undefined };
        });
        delete nextGroups[firstGroup];
      } else {
        if (selectedKeys.length < 2) return prev;
        // Group together
        selectedKeys.forEach((k) => {
          if (nextElements[k]) nextElements[k] = { ...nextElements[k], group: groupId };
        });
        nextGroups[groupId] = { name: `Grupo (${selectedKeys.length} elem)`, elementKeys: [...selectedKeys] };
      }

      return {
        ...prev,
        elements: nextElements,
        groups: nextGroups,
      };
    });
  };

  // Mass Alignment Operations
  const alignSelected = (direction: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom' | 'center-canvas-h' | 'center-canvas-v') => {
    if (selectedKeys.length === 0) return;

    if (direction === 'center-canvas-h') {
      updateSelectedElements({ x: 0, unitX: 'px', alignHorizontal: 'center' });
      return;
    }
    if (direction === 'center-canvas-v') {
      updateSelectedElements({ y: 0, unitY: 'px' });
      return;
    }

    const coords = selectedKeys.map((k) => {
      const el = config.elements[k] || DEFAULT_ELEMENT_STYLES[k];
      return { key: k, x: el.x || 0, y: el.y || 0 };
    });

    let targetX = 0;
    let targetY = 0;

    if (direction === 'left') targetX = Math.min(...coords.map((c) => c.x));
    if (direction === 'right') targetX = Math.max(...coords.map((c) => c.x));
    if (direction === 'center-h') targetX = Math.round(coords.reduce((a, b) => a + b.x, 0) / coords.length);

    if (direction === 'top') targetY = Math.min(...coords.map((c) => c.y));
    if (direction === 'bottom') targetY = Math.max(...coords.map((c) => c.y));
    if (direction === 'center-v') targetY = Math.round(coords.reduce((a, b) => a + b.y, 0) / coords.length);

    if (direction === 'left' || direction === 'right' || direction === 'center-h') {
      updateSelectedElements({ x: targetX, unitX: 'px' });
    } else {
      updateSelectedElements({ y: targetY, unitY: 'px' });
    }
  };

  // Reset single element
  const handleResetElement = (key: string) => {
    if (!DEFAULT_ELEMENT_STYLES[key]) return;
    updateElementStyle(key, DEFAULT_ELEMENT_STYLES[key]);
  };

  // Reset full layout
  const handleResetFullLayout = () => {
    setConfig(DEFAULT_TERMINAL_LAYOUT_CONFIG);
    setShowResetConfirmModal(false);
  };

  // Save layout to API / Cloud SQL
  const handleSaveConfig = async () => {
    setSaveStatus('saving');
    try {
      const success = await saveTerminalLayoutToApi({
        ...config,
        gridSnapEnabled,
        gridSnapSize,
      });
      if (success) {
        setSaveStatus('success');
        setTimeout(() => setSaveStatus('idle'), 3000);
      } else {
        setSaveStatus('error');
      }
    } catch (e) {
      setSaveStatus('error');
    }
  };

  // Upload Logo with automatic compression and quota protection
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingLogo(true);
      const optimizedBase64 = await processAndResizeUploadedImage(file, 480, 480, 0.88);
      if (optimizedBase64) {
        const currentLogo = getContractLogoConfig();
        const updatedConfig = {
          imageUrl: optimizedBase64,
          showBox: currentLogo.showBox ?? true,
          boxColor: currentLogo.boxColor || '#ea580c',
        };
        await saveContractLogoConfig(updatedConfig);
        setLogoConfig(updatedConfig);
        setConfig((prev) => ({ ...prev, logoUrl: optimizedBase64 }));
      }
    } catch (err: any) {
      console.error('Erro ao processar imagem de logo:', err);
    } finally {
      setIsUploadingLogo(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Handle Drag / Selection on Canvas
  const handleElementMouseDown = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();

    const elGroup = config.elements[key]?.group;
    let keysToGroupSelect = [key];

    if (elGroup) {
      keysToGroupSelect = Object.keys(config.elements).filter(
        (k) => config.elements[k]?.group === elGroup
      );
      if (keysToGroupSelect.length === 0) keysToGroupSelect = [key];
    }

    // Multi-selection with Shift or Ctrl/Cmd
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      setSelectedKeys((prev) => {
        const hasAll = keysToGroupSelect.every((k) => prev.includes(k));
        if (hasAll) {
          return prev.filter((k) => !keysToGroupSelect.includes(k));
        } else {
          return Array.from(new Set([...prev, ...keysToGroupSelect]));
        }
      });
    } else {
      if (!keysToGroupSelect.every((k) => selectedKeys.includes(k))) {
        setSelectedKeys(keysToGroupSelect);
      }
    }

    setIsDragging(true);

    // Record initial positions for multi-drag
    const activeList = selectedKeys.includes(key) ? selectedKeys : keysToGroupSelect;
    const initialPosMap: Record<string, { x: number; y: number; unitX: string; unitY: string }> = {};

    activeList.forEach((k) => {
      const el = config.elements[k] || DEFAULT_ELEMENT_STYLES[k];
      initialPosMap[k] = {
        x: el.x || 0,
        y: el.y || 0,
        unitX: el.unitX || 'px',
        unitY: el.unitY || 'px',
      };
    });

    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      initialPosMap,
    };
  };

  // Resize handle mousedown for parent container or resizable elements
  const handleResizeMouseDown = (e: React.MouseEvent, key: string, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    const el = config.elements[key] || DEFAULT_ELEMENT_STYLES[key];
    if (!el) return;

    setIsResizing(true);
    setActiveResizeHandle(handle);
    if (!selectedKeys.includes(key)) {
      setSelectedKeys([key]);
    }

    resizeStartRef.current = {
      key,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: typeof el.width === 'number' && el.width > 0 ? el.width : 680,
      startHeight: typeof el.height === 'number' && el.height > 0 ? el.height : 520,
      startScale: el.scale ?? 1,
      startXPos: el.x ?? 0,
      startYPos: el.y ?? 0,
    };
  };

  // Canvas background mousedown (deselect or marquee)
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.target === canvasRef.current || (e.target as HTMLElement).getAttribute('data-canvas-bg') === 'true') {
      if (!e.shiftKey && !e.ctrlKey) {
        setSelectedKeys([]);
      }
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const startX = (e.clientX - rect.left) / effectiveZoom;
        const startY = (e.clientY - rect.top) / effectiveZoom;
        setIsMarquee(true);
        setMarqueeBox({ startX, startY, currentX: startX, currentY: startY });
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    // 1. Resizing Parent Container or Element
    if (isResizing && resizeStartRef.current.key) {
      const { key, handle, startX, startY, startWidth, startHeight, startScale } = resizeStartRef.current;
      const deltaX = (e.clientX - startX) / effectiveZoom;
      const deltaY = (e.clientY - startY) / effectiveZoom;

      let newWidth = startWidth;
      let newHeight = startHeight;
      let newScale = startScale;

      if (handle.includes('e')) {
        newWidth = Math.max(280, Math.round(startWidth + deltaX * 2));
      }
      if (handle.includes('w')) {
        newWidth = Math.max(280, Math.round(startWidth - deltaX * 2));
      }
      if (handle.includes('s')) {
        newHeight = Math.max(180, Math.round(startHeight + deltaY * 2));
      }
      if (handle.includes('n')) {
        newHeight = Math.max(180, Math.round(startHeight - deltaY * 2));
      }

      if (gridSnapEnabled) {
        newWidth = Math.round(newWidth / gridSnapSize) * gridSnapSize;
        newHeight = Math.round(newHeight / gridSnapSize) * gridSnapSize;
      }

      if (e.shiftKey && (handle === 'se' || handle === 'sw' || handle === 'ne' || handle === 'nw')) {
        const factor = Math.max(0.3, Math.min(3.0, (newWidth / startWidth) * startScale));
        newScale = Math.round(factor * 100) / 100;
      }

      updateElementStyle(key, {
        width: newWidth,
        height: newHeight,
        unitWidth: 'px',
        unitHeight: 'px',
        scale: newScale,
      });
      return;
    }

    if (isMarquee && canvasRef.current && marqueeBox) {
      const rect = canvasRef.current.getBoundingClientRect();
      const currentX = (e.clientX - rect.left) / effectiveZoom;
      const currentY = (e.clientY - rect.top) / effectiveZoom;
      setMarqueeBox((prev) => (prev ? { ...prev, currentX, currentY } : null));
      return;
    }

    if (!isDragging || selectedKeys.length === 0 || !canvasRef.current) return;

    const canvasRect = canvasRef.current.getBoundingClientRect();
    const deltaXPixels = (e.clientX - dragStartRef.current.x) / effectiveZoom;
    const deltaYPixels = (e.clientY - dragStartRef.current.y) / effectiveZoom;

    // Alignment snap guides
    let snapX: number | undefined = undefined;
    let snapY: number | undefined = undefined;

    selectedKeys.forEach((key) => {
      const init = dragStartRef.current.initialPosMap[key];
      if (!init) return;

      let newX = init.x;
      let newY = init.y;

      if (init.unitX === '%') {
        const deltaXPercent = (deltaXPixels / (canvasRect.width / effectiveZoom)) * 100;
        newX = Math.round((init.x + deltaXPercent) * 10) / 10;
      } else {
        newX = Math.round(init.x + deltaXPixels);
        if (gridSnapEnabled) {
          newX = Math.round(newX / gridSnapSize) * gridSnapSize;
        }
      }

      if (init.unitY === '%') {
        const deltaYPercent = (deltaYPixels / (canvasRect.height / effectiveZoom)) * 100;
        newY = Math.round((init.y + deltaYPercent) * 10) / 10;
      } else {
        newY = Math.round(init.y + deltaYPixels);
        if (gridSnapEnabled) {
          newY = Math.round(newY / gridSnapSize) * gridSnapSize;
        }
      }

      // Check alignment snap guides
      if (Math.abs(newX) < 5) {
        newX = 0;
        snapX = 0;
      }
      if (Math.abs(newY) < 5) {
        newY = 0;
        snapY = 0;
      }

      updateElementStyle(key, { x: newX, y: newY });
    });

    setSnapGuideLines({ x: snapX, y: snapY });
  };

  const handleMouseUp = () => {
    if (isMarquee && marqueeBox && canvasRef.current) {
      const boxLeft = Math.min(marqueeBox.startX, marqueeBox.currentX);
      const boxTop = Math.min(marqueeBox.startY, marqueeBox.currentY);
      const boxRight = Math.max(marqueeBox.startX, marqueeBox.currentX);
      const boxBottom = Math.max(marqueeBox.startY, marqueeBox.currentY);

      if (boxRight - boxLeft > 5 || boxBottom - boxTop > 5) {
        const canvasRect = canvasRef.current.getBoundingClientRect();
        const marqueeScreenLeft = canvasRect.left + boxLeft * effectiveZoom;
        const marqueeScreenTop = canvasRect.top + boxTop * effectiveZoom;
        const marqueeScreenRight = canvasRect.left + boxRight * effectiveZoom;
        const marqueeScreenBottom = canvasRect.top + boxBottom * effectiveZoom;

        const newlySelected: string[] = [];
        const domElements = canvasRef.current.querySelectorAll<HTMLElement>('[data-element-key]');

        domElements.forEach((el) => {
          const key = el.getAttribute('data-element-key');
          if (!key) return;
          const r = el.getBoundingClientRect();
          if (
            r.left < marqueeScreenRight &&
            r.right > marqueeScreenLeft &&
            r.top < marqueeScreenBottom &&
            r.bottom > marqueeScreenTop
          ) {
            newlySelected.push(key);
          }
        });

        if (newlySelected.length > 0) {
          setSelectedKeys((prev) => Array.from(new Set([...prev, ...newlySelected])));
        }
      }
    }

    setIsDragging(false);
    setIsResizing(false);
    setActiveResizeHandle(null);
    setIsMarquee(false);
    setMarqueeBox(null);
    setSnapGuideLines({});
  };

  // Keyboard controls for fine pixel movement
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

      if (selectedKeys.length > 0) {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          adjustProperty('x', -step);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          adjustProperty('x', step);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          adjustProperty('y', -step);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          adjustProperty('y', step);
        } else if (e.key === 'Escape') {
          setSelectedKeys([]);
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedKeys(Object.keys(ELEMENT_METADATA));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedKeys, config]);

  // Build style object for canvas element rendering
  const getRenderStyle = (key: string): React.CSSProperties => {
    const el = config.elements[key] || DEFAULT_ELEMENT_STYLES[key];
    if (!el || el.visible === false) {
      return { display: 'none' };
    }

    const scale = el.scale ?? 1;
    const rotation = el.rotation ?? 0;

    const style: React.CSSProperties = {
      position: 'relative',
      transform: `translate(${el.x || 0}${el.unitX || 'px'}, ${el.y || 0}${el.unitY || 'px'}) scale(${scale}) rotate(${rotation}deg)`,
      transformOrigin: 'center center',
      fontFamily: el.fontFamily || 'Inter, system-ui, sans-serif',
      fontSize: el.fontSize ? `${el.fontSize}px` : undefined,
      fontWeight: el.fontWeight || undefined,
      letterSpacing: el.letterSpacing || undefined,
      lineHeight: el.lineHeight || undefined,
      textTransform: el.textTransform || undefined,
      textAlign: el.alignHorizontal || undefined,
      zIndex: el.zIndex || 1,
      color: el.color || undefined,
      backgroundColor: el.bgColor || undefined,
      borderColor: el.borderColor || undefined,
      borderWidth: el.borderWidth ? `${el.borderWidth}px` : undefined,
      borderStyle: el.borderWidth ? 'solid' : undefined,
      borderRadius: el.borderRadius ? `${el.borderRadius}px` : undefined,
      padding: el.padding ? `${el.padding}px` : undefined,
      opacity: el.opacity ?? undefined,
    };

    if (el.width) style.width = `${el.width}${el.unitWidth || 'px'}`;
    if (el.height) style.height = `${el.height}${el.unitHeight || 'px'}`;
    if (el.objectFit) style.objectFit = el.objectFit;

    return style;
  };

  // Open standalone terminal tab for live testing
  const handleOpenTestTerminal = () => {
    const url = `${window.location.origin}${window.location.pathname}?mode=terminal&preview=true`;
    window.open(url, '_blank');
  };

  const handleExit = () => {
    if (onClose) {
      onClose();
    } else if (onBack) {
      onBack();
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 text-center space-y-4 max-w-md mx-auto">
        <AlertCircle className="w-16 h-16 text-red-500 mx-auto" />
        <h2 className="text-xl font-black text-white uppercase">Acesso Restrito</h2>
        <p className="text-sm text-neutral-400">
          Apenas administradores podem acessar o Editor do Terminal de Presença.
        </p>
        <button
          onClick={handleExit}
          className="px-6 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider"
        >
          Voltar
        </button>
      </div>
    );
  }

  // Filter layers by search
  const filteredLayerKeys = Object.keys(ELEMENT_METADATA).filter((key) => {
    const meta = ELEMENT_METADATA[key];
    return meta.name.toLowerCase().includes(searchLayer.toLowerCase());
  });

  return (
    <div
      className="flex flex-col h-screen max-h-screen bg-[#0a0a0a] text-white font-sans overflow-hidden select-none"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* HEADER TOOLBAR */}
      <div className="bg-[#141414] border-b border-neutral-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 z-50">
        <div className="flex items-center gap-3">
          <button
            onClick={handleExit}
            className="p-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white rounded-xl transition cursor-pointer flex items-center gap-2 text-xs font-bold"
            title="Voltar ao Painel Administrativo"
          >
            <ArrowLeft className="w-4 h-4 text-orange-500" />
            <span className="hidden sm:inline">VOLTAR AO PAINEL</span>
          </button>
          <div className="h-6 w-px bg-neutral-800 hidden sm:block" />
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-orange-500" />
            <h1 className="text-sm sm:text-base font-black tracking-wider text-white uppercase">
              EDITOR DO TERMINAL DE PRESENÇA
            </h1>
          </div>
        </div>

        {/* STATE PREVIEW SWITCHER */}
        <div className="flex items-center gap-1 bg-[#0a0a0a] p-1 rounded-2xl border border-neutral-800 overflow-x-auto max-w-full">
          <span className="text-[10px] font-black uppercase text-neutral-500 px-2 flex items-center gap-1">
            <Eye className="w-3 h-3 text-orange-500" /> ESTADO:
          </span>
          {(
            [
              ['WAITING', 'Aguardando'],
              ['IDENTIFYING', 'Identificando'],
              ['REGISTERING', 'Registrando'],
              ['SUCCESS', 'Sucesso'],
              ['NOT_FOUND', 'Não Encontrado'],
              ['DUPLICATE', 'Duplicidade'],
              ['ERROR', 'Erro Banco'],
            ] as const
          ).map(([stateKey, label]) => (
            <button
              key={stateKey}
              onClick={() => setPreviewState(stateKey)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
                previewState === stateKey
                  ? 'bg-orange-500 text-black shadow'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TOP ACTIONS */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowResetConfirmModal(true)}
            className="p-2.5 bg-neutral-900 hover:bg-red-950/40 border border-neutral-800 hover:border-red-500/40 text-neutral-400 hover:text-red-300 rounded-xl transition cursor-pointer text-xs font-bold flex items-center gap-1.5"
            title="Restaurar Todos os Elementos ao Padrão"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden md:inline">PADRÃO INICIAL</span>
          </button>

          <button
            onClick={handleOpenTestTerminal}
            className="p-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-orange-400 hover:text-white rounded-xl transition cursor-pointer text-xs font-bold flex items-center gap-1.5"
            title="Testar em Nova Janela Operacional"
          >
            <Monitor className="w-4 h-4" />
            <span className="hidden lg:inline">ABRIR TERMINAL</span>
          </button>

          <button
            onClick={handleSaveConfig}
            disabled={saveStatus === 'saving'}
            className="px-4 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="w-4 h-4 animate-spin text-black" />
            ) : saveStatus === 'success' ? (
              <Check className="w-4 h-4 text-black" />
            ) : (
              <Save className="w-4 h-4 text-black" />
            )}
            <span>
              {saveStatus === 'saving'
                ? 'SALVANDO...'
                : saveStatus === 'success'
                ? 'CONFIGURAÇÃO SALVA!'
                : saveStatus === 'error'
                ? 'ERRO AO SALVAR'
                : 'SALVAR CONFIGURAÇÃO'}
            </span>
          </button>
        </div>
      </div>

      {/* CALIBRATION & CANVAS CONTROL TOOLBAR */}
      <TerminalCalibrationToolbar
        showGrid={showGridOverlay}
        onToggleGrid={() => setShowGridOverlay((g) => !g)}
        snapEnabled={gridSnapEnabled}
        onToggleSnap={() => setGridSnapEnabled((s) => !s)}
        gridSize={gridSnapSize}
        onChangeGridSize={(sz) => setGridSnapSize(sz)}
        showCenterGuides={showCenterGuides}
        onToggleCenterGuides={() => setShowCenterGuides((cg) => !cg)}
        showRulers={showRulers}
        onToggleRulers={() => setShowRulers((r) => !r)}
        previewZoom={editorZoom}
        onChangePreviewZoom={(z) => setEditorZoom(z)}
        resolutionKey={previewResolution}
        onChangeResolutionKey={(rk) => setPreviewResolution(rk)}
        onCenterCanvasH={() => alignSelected('center-canvas-h')}
        onCenterCanvasV={() => alignSelected('center-canvas-v')}
        onResetView={handleResetCalibrationView}
      />

      {/* THREE PANELS MAIN CONTAINER */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT PANEL: PROPERTY INSPECTOR */}
        <div className="w-80 sm:w-96 bg-[#121212] border-r border-neutral-800 flex flex-col overflow-y-auto shrink-0 z-20">
          <div className="p-3.5 border-b border-neutral-800 bg-[#161616] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-orange-500" />
              <h2 className="text-xs font-black uppercase text-white tracking-wider">
                Propriedades ({selectedKeys.length} Selecionados)
              </h2>
            </div>
            {primarySelectedKey && (
              <span className="text-[10px] font-mono text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-full border border-orange-500/20">
                {primarySelectedKey}
              </span>
            )}
          </div>

          {primarySelectedKey && primaryElement ? (
            <div className="p-4 space-y-5 text-xs text-neutral-300">
              {/* ELEMENT IDENTIFIER & VISIBILITY */}
              <div className="bg-[#181818] p-3.5 rounded-2xl border border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-black text-sm text-white uppercase">
                    {ELEMENT_METADATA[primarySelectedKey]?.name || primarySelectedKey}
                  </div>
                  <button
                    onClick={() =>
                      updateSelectedElements({
                        visible: !primaryElement.visible,
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl font-extrabold text-[11px] uppercase flex items-center gap-1.5 transition cursor-pointer ${
                      primaryElement.visible
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                    }`}
                  >
                    {primaryElement.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{primaryElement.visible ? 'VISÍVEL' : 'OCULTO'}</span>
                  </button>
                </div>

                <div className="flex justify-between items-center text-[10px] text-neutral-500 pt-1">
                  <span>Categoria: {ELEMENT_METADATA[primarySelectedKey]?.category.toUpperCase()}</span>
                  <button
                    onClick={() => handleResetElement(primarySelectedKey)}
                    className="text-orange-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Restaurar Este
                  </button>
                </div>
              </div>

              {/* LOGO SPECIFIC UPLOADER (If header_logo selected) */}
              {primarySelectedKey === 'header_logo' && (
                <div className="bg-[#181818] p-3.5 rounded-2xl border border-orange-500/30 space-y-3">
                  <span className="font-extrabold uppercase text-orange-400 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4" /> Imagem da Logomarca
                  </span>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-12 bg-neutral-900 border border-neutral-700 rounded-xl overflow-hidden flex items-center justify-center p-1">
                      {logoConfig.imageUrl ? (
                        <img src={logoConfig.imageUrl} alt="Logo Preview" className="w-full h-full object-contain" />
                      ) : (
                        <ScanLine className="w-6 h-6 text-orange-500" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1">
                      <button
                        type="button"
                        disabled={isUploadingLogo}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 transition cursor-pointer border border-neutral-700"
                      >
                        {isUploadingLogo ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin" /> Otimizando Imagem...
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 text-orange-400" /> Alterar Foto Logo
                          </>
                        )}
                      </button>
                      <input ref={fileInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                    </div>
                  </div>
                </div>
              )}

              {/* CONTAINER PAI REDIMENSIONÁVEL (MASTER GROUP CONTROLS) */}
              {primarySelectedKey === 'stage_card' && (
                <div className="bg-gradient-to-br from-[#1e150a] to-[#141414] p-4 rounded-2xl border-2 border-orange-500/60 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-orange-500/20 pb-2">
                    <div className="flex items-center gap-2">
                      <Layout className="w-4 h-4 text-orange-500" />
                      <div>
                        <h3 className="font-black text-xs text-orange-400 uppercase tracking-wider">
                          Container Pai (Box Central)
                        </h3>
                        <p className="text-[10px] text-neutral-400">
                          Grupo mestre da área central do terminal
                        </p>
                      </div>
                    </div>
                    <span className="bg-orange-500 text-black text-[9px] font-black uppercase px-2 py-0.5 rounded-full shadow">
                      PAI / MASTER
                    </span>
                  </div>

                  <div className="bg-black/40 border border-orange-500/30 p-2.5 rounded-xl space-y-1 text-[11px] text-neutral-300">
                    <div className="flex items-center gap-1.5 text-orange-400 font-bold">
                      <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                      <span>Redimensionamento Proporcional Ativo</span>
                    </div>
                    <p className="text-[10px] text-neutral-400 leading-snug">
                      Ao ajustar a largura, altura ou escala deste box pai (ou arrastar as 8 alças no canvas), todos os elementos filhos acompanham de forma proporcional e preservam suas posições relativas.
                    </p>
                  </div>

                  {/* PRESET SIZES */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                      <span>Presets de Tamanho do Box</span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { label: 'Padrão (680×520)', w: 680, h: 520, sc: 1 },
                        { label: 'Compacto (540×420)', w: 540, h: 420, sc: 0.9 },
                        { label: 'Expandido (800×600)', w: 800, h: 600, sc: 1.15 },
                        { label: 'Widescreen (960×680)', w: 960, h: 680, sc: 1.3 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          onClick={() => {
                            updateElementStyle('stage_card', {
                              width: preset.w,
                              height: preset.h,
                              unitWidth: 'px',
                              unitHeight: 'px',
                              scale: preset.sc,
                            });
                          }}
                          className="px-2 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 hover:border-orange-500 rounded-xl text-[10px] font-bold text-neutral-300 hover:text-white transition cursor-pointer text-left truncate"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* DIRECT WIDTH & HEIGHT FOR CONTAINER */}
                  <div className="space-y-2 pt-1 border-t border-neutral-800">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                          <span>Largura (W)</span>
                          <span className="font-mono text-orange-400">{primaryElement.width ?? 680}px</span>
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => adjustProperty('width', -20)}
                            className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                          >
                            -20
                          </button>
                          <input
                            type="number"
                            value={primaryElement.width ?? 680}
                            onChange={(e) => updateSelectedElements({ width: parseInt(e.target.value, 10) || 300, unitWidth: 'px' })}
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2 py-1 text-white font-mono text-center text-xs focus:border-orange-500 outline-none"
                          />
                          <button
                            onClick={() => adjustProperty('width', 20)}
                            className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                          >
                            +20
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                          <span>Altura (H)</span>
                          <span className="font-mono text-orange-400">{primaryElement.height ?? 520}px</span>
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => adjustProperty('height', -20)}
                            className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                          >
                            -20
                          </button>
                          <input
                            type="number"
                            value={primaryElement.height ?? 520}
                            onChange={(e) => updateSelectedElements({ height: parseInt(e.target.value, 10) || 200, unitHeight: 'px' })}
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2 py-1 text-white font-mono text-center text-xs focus:border-orange-500 outline-none"
                          />
                          <button
                            onClick={() => adjustProperty('height', 20)}
                            className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                          >
                            +20
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* QUICK CHILD SELECTOR */}
                  <div className="space-y-1.5 pt-1 border-t border-neutral-800">
                    <div className="flex items-center justify-between text-[10px] text-neutral-400 font-bold uppercase">
                      <span>Elementos Filhos do Box:</span>
                      <button
                        onClick={() => {
                          const childKeys = ['stage_badge', 'stage_title', 'stage_scannerIcon', 'stage_waitingTitle', 'stage_subtitle', 'stage_scannerInput', 'manualCardInput'];
                          setSelectedKeys(['stage_card', ...childKeys]);
                        }}
                        className="text-orange-400 hover:underline cursor-pointer"
                      >
                        Selecionar Todos
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[
                        ['stage_badge', 'Selo'],
                        ['stage_title', 'Título'],
                        ['stage_scannerIcon', 'Ícone Scanner'],
                        ['stage_waitingTitle', 'Texto Leitura'],
                        ['stage_subtitle', 'Descrição'],
                        ['stage_scannerInput', 'Campo HID'],
                        ['manualCardInput', 'Entrada Manual'],
                      ].map(([k, label]) => (
                        <button
                          key={k}
                          onClick={() => setSelectedKeys([k])}
                          className={`px-2 py-1 rounded-lg text-[9px] font-bold transition cursor-pointer border ${
                            selectedKeys.includes(k)
                              ? 'bg-orange-500 text-black border-orange-500'
                              : 'bg-neutral-900 text-neutral-400 hover:text-white border-neutral-800'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SCALE & ZOOM OF THE ELEMENT */}
              <div className="space-y-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold uppercase text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-orange-500" /> Escala / Zoom do Elemento
                  </span>
                  <span className="font-mono text-orange-400 font-bold">
                    {Math.round((primaryElement.scale ?? 1) * 100)}%
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => adjustProperty('scale', -0.1)}
                      className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-white font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                    >
                      -10%
                    </button>
                    <input
                      type="range"
                      min={0.1}
                      max={4.0}
                      step={0.05}
                      value={primaryElement.scale ?? 1}
                      onChange={(e) => updateSelectedElements({ scale: parseFloat(e.target.value) || 1 })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <button
                      onClick={() => adjustProperty('scale', 0.1)}
                      className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-white font-mono text-xs rounded-lg border border-neutral-700 cursor-pointer"
                    >
                      +10%
                    </button>
                  </div>

                  {/* PRESET SCALE BUTTONS */}
                  <div className="grid grid-cols-4 gap-1 pt-1">
                    {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0, 4.0].map((sc) => (
                      <button
                        key={sc}
                        onClick={() => updateSelectedElements({ scale: sc })}
                        className={`py-1 rounded-lg text-[9px] font-mono font-bold cursor-pointer ${
                          Math.abs((primaryElement.scale ?? 1) - sc) < 0.01
                            ? 'bg-orange-500 text-black'
                            : 'bg-neutral-900 text-neutral-400 hover:text-white'
                        }`}
                      >
                        {sc * 100}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* POSICIONAMENTO (X / Y) */}
              <div className="space-y-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <span className="font-extrabold uppercase text-white flex items-center gap-1.5">
                  <Move className="w-4 h-4 text-orange-500" /> Posicionamento (X / Y)
                </span>

                {/* X CONTROLS WITH STEPPERS */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                    <span>Posição X</span>
                    <span className="font-mono text-orange-400">
                      {primaryElement.x}
                      {primaryElement.unitX}
                    </span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => adjustProperty('x', -100)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -100
                    </button>
                    <button
                      onClick={() => adjustProperty('x', -10)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -10
                    </button>
                    <button
                      onClick={() => adjustProperty('x', -1)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -1
                    </button>
                    <input
                      type="number"
                      value={primaryElement.x ?? 0}
                      onChange={(e) => updateSelectedElements({ x: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2 py-1 text-white font-mono text-center text-xs focus:border-orange-500 outline-none"
                    />
                    <button
                      onClick={() => adjustProperty('x', 1)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +1
                    </button>
                    <button
                      onClick={() => adjustProperty('x', 10)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +10
                    </button>
                    <button
                      onClick={() => adjustProperty('x', 100)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +100
                    </button>
                    <button
                      onClick={() => updateSelectedElements({ unitX: primaryElement.unitX === '%' ? 'px' : '%' })}
                      className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-[10px] font-mono font-bold text-orange-400 cursor-pointer border border-neutral-700"
                    >
                      {primaryElement.unitX}
                    </button>
                  </div>
                </div>

                {/* Y CONTROLS WITH STEPPERS */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                    <span>Posição Y</span>
                    <span className="font-mono text-orange-400">
                      {primaryElement.y}
                      {primaryElement.unitY}
                    </span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => adjustProperty('y', -100)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -100
                    </button>
                    <button
                      onClick={() => adjustProperty('y', -10)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -10
                    </button>
                    <button
                      onClick={() => adjustProperty('y', -1)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      -1
                    </button>
                    <input
                      type="number"
                      value={primaryElement.y ?? 0}
                      onChange={(e) => updateSelectedElements({ y: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2 py-1 text-white font-mono text-center text-xs focus:border-orange-500 outline-none"
                    />
                    <button
                      onClick={() => adjustProperty('y', 1)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-orange-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +1
                    </button>
                    <button
                      onClick={() => adjustProperty('y', 10)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +10
                    </button>
                    <button
                      onClick={() => adjustProperty('y', 100)}
                      className="px-1.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-[10px] font-mono rounded cursor-pointer border border-neutral-700"
                    >
                      +100
                    </button>
                    <button
                      onClick={() => updateSelectedElements({ unitY: primaryElement.unitY === '%' ? 'px' : '%' })}
                      className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-[10px] font-mono font-bold text-orange-400 cursor-pointer border border-neutral-700"
                    >
                      {primaryElement.unitY}
                    </button>
                  </div>
                </div>
              </div>

              {/* DIMENSÕES (WIDTH / HEIGHT) */}
              <div className="space-y-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <span className="font-extrabold uppercase text-white flex items-center gap-1.5">
                  <Layout className="w-4 h-4 text-orange-500" /> Dimensões (Sem Limite)
                </span>

                <div className="grid grid-cols-2 gap-3">
                  {/* WIDTH */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Largura (Width)</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={primaryElement.width || ''}
                        placeholder="Auto"
                        onChange={(e) =>
                          updateSelectedElements({
                            width: e.target.value ? parseFloat(e.target.value) : undefined,
                          })
                        }
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                      />
                      <button
                        onClick={() => updateSelectedElements({ unitWidth: primaryElement.unitWidth === 'px' ? '%' : 'px' })}
                        className="px-2 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-[10px] font-mono font-bold text-orange-400 cursor-pointer border border-neutral-700"
                      >
                        {primaryElement.unitWidth || 'px'}
                      </button>
                    </div>
                  </div>

                  {/* HEIGHT */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Altura (Height)</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={primaryElement.height || ''}
                        placeholder="Auto"
                        onChange={(e) =>
                          updateSelectedElements({
                            height: e.target.value ? parseFloat(e.target.value) : undefined,
                          })
                        }
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                      />
                      <button
                        onClick={() => updateSelectedElements({ unitHeight: primaryElement.unitHeight === 'px' ? '%' : 'px' })}
                        className="px-2 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-[10px] font-mono font-bold text-orange-400 cursor-pointer border border-neutral-700"
                      >
                        {primaryElement.unitHeight || 'px'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* IMAGE OBJECT FIT CONTROL */}
                {(primarySelectedKey === 'header_logo' || primarySelectedKey === 'success_photo') && (
                  <div className="space-y-1 pt-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Ajuste da Imagem (Object-Fit)</label>
                    <div className="grid grid-cols-3 gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-700">
                      {[
                        ['contain', 'Conter'],
                        ['cover', 'Preencher'],
                        ['fill', 'Esticar'],
                      ].map(([fit, label]) => (
                        <button
                          key={fit}
                          onClick={() => updateSelectedElements({ objectFit: fit as any })}
                          className={`py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                            (primaryElement.objectFit || 'contain') === fit ? 'bg-orange-500 text-black' : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* CONTAINER / BOX STYLING */}
              <div className="space-y-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <span className="font-extrabold uppercase text-white flex items-center gap-1.5">
                  <Layout className="w-4 h-4 text-orange-500" /> Borda, Fundo & Espaçamento
                </span>

                <div className="grid grid-cols-2 gap-3">
                  {/* BORDER RADIUS */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                      <span>Arredondamento</span>
                      <span className="font-mono text-orange-400">{primaryElement.borderRadius || 0}px</span>
                    </label>
                    <input
                      type="number"
                      value={primaryElement.borderRadius ?? 0}
                      onChange={(e) => updateSelectedElements({ borderRadius: parseInt(e.target.value, 10) || 0 })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                    />
                  </div>

                  {/* PADDING */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                      <span>Padding</span>
                      <span className="font-mono text-orange-400">{primaryElement.padding || 0}px</span>
                    </label>
                    <input
                      type="number"
                      value={primaryElement.padding ?? 0}
                      onChange={(e) => updateSelectedElements({ padding: parseInt(e.target.value, 10) || 0 })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                {/* COLORS (BG & BORDER) */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Cor de Fundo (Bg)</label>
                    <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 p-1 rounded-xl">
                      <input
                        type="color"
                        value={primaryElement.bgColor || '#141414'}
                        onChange={(e) => updateSelectedElements({ bgColor: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                      />
                      <input
                        type="text"
                        value={primaryElement.bgColor || ''}
                        placeholder="Transparente"
                        onChange={(e) => updateSelectedElements({ bgColor: e.target.value })}
                        className="w-full bg-transparent text-white font-mono text-[10px] outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Cor da Borda</label>
                    <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 p-1 rounded-xl">
                      <input
                        type="color"
                        value={primaryElement.borderColor || '#262626'}
                        onChange={(e) => updateSelectedElements({ borderColor: e.target.value, borderWidth: primaryElement.borderWidth || 1 })}
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                      />
                      <input
                        type="text"
                        value={primaryElement.borderColor || ''}
                        placeholder="Sem Borda"
                        onChange={(e) => updateSelectedElements({ borderColor: e.target.value })}
                        className="w-full bg-transparent text-white font-mono text-[10px] outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* TIPOGRAFIA & ALINHAMENTO */}
              <div className="space-y-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <span className="font-extrabold uppercase text-white flex items-center gap-1.5">
                  <Type className="w-4 h-4 text-orange-500" /> Tipografia & Estilo
                </span>

                {/* FONT FAMILY */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400">Família de Fonte</label>
                  <select
                    value={primaryElement.fontFamily || 'Inter, system-ui, sans-serif'}
                    onChange={(e) => updateSelectedElements({ fontFamily: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-2 text-white font-sans text-xs focus:border-orange-500 outline-none cursor-pointer"
                  >
                    {SAFE_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* FONT SIZE */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                      <span>Tamanho Fonte</span>
                      <span className="font-mono text-orange-400">{primaryElement.fontSize || 14}px</span>
                    </label>
                    <input
                      type="number"
                      value={primaryElement.fontSize || 14}
                      onChange={(e) => updateSelectedElements({ fontSize: parseInt(e.target.value, 10) || 12 })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                    />
                  </div>

                  {/* FONT WEIGHT */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Peso (Weight)</label>
                    <select
                      value={primaryElement.fontWeight || 'normal'}
                      onChange={(e) => updateSelectedElements({ fontWeight: e.target.value })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white text-xs focus:border-orange-500 outline-none cursor-pointer"
                    >
                      <option value="normal">Normal (400)</option>
                      <option value="bold">Bold (700)</option>
                      <option value="800">Extra Bold (800)</option>
                      <option value="900">Black (900)</option>
                    </select>
                  </div>
                </div>

                {/* LETTER SPACING & LINE HEIGHT */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Espaçamento Letras</label>
                    <input
                      type="text"
                      value={primaryElement.letterSpacing || ''}
                      placeholder="ex: 0.1em"
                      onChange={(e) => updateSelectedElements({ letterSpacing: e.target.value })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-neutral-400">Altura da Linha</label>
                    <input
                      type="text"
                      value={primaryElement.lineHeight || ''}
                      placeholder="ex: 1.2"
                      onChange={(e) => updateSelectedElements({ lineHeight: e.target.value })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-white font-mono text-xs focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                {/* TEXT COLOR */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400">Cor do Texto</label>
                  <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 p-1.5 rounded-xl">
                    <input
                      type="color"
                      value={primaryElement.color || '#ffffff'}
                      onChange={(e) => updateSelectedElements({ color: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                    />
                    <input
                      type="text"
                      value={primaryElement.color || ''}
                      placeholder="Padrão"
                      onChange={(e) => updateSelectedElements({ color: e.target.value })}
                      className="w-full bg-transparent text-white font-mono text-xs outline-none"
                    />
                  </div>
                </div>

                {/* HORIZONTAL ALIGNMENT */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400">Alinhamento Horizontal</label>
                  <div className="grid grid-cols-3 gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-700">
                    <button
                      onClick={() => updateSelectedElements({ alignHorizontal: 'left' })}
                      className={`py-1.5 rounded-lg flex items-center justify-center transition cursor-pointer ${
                        primaryElement.alignHorizontal === 'left' ? 'bg-orange-500 text-black' : 'text-neutral-400'
                      }`}
                    >
                      <AlignLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => updateSelectedElements({ alignHorizontal: 'center' })}
                      className={`py-1.5 rounded-lg flex items-center justify-center transition cursor-pointer ${
                        primaryElement.alignHorizontal === 'center' ? 'bg-orange-500 text-black' : 'text-neutral-400'
                      }`}
                    >
                      <AlignCenter className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => updateSelectedElements({ alignHorizontal: 'right' })}
                      className={`py-1.5 rounded-lg flex items-center justify-center transition cursor-pointer ${
                        primaryElement.alignHorizontal === 'right' ? 'bg-orange-500 text-black' : 'text-neutral-400'
                      }`}
                    >
                      <AlignRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Z-INDEX / LAYER ORDER */}
                <div className="space-y-1 pt-1">
                  <label className="text-[10px] font-bold uppercase text-neutral-400 flex justify-between">
                    <span>Ordem da Camada (Z-Index)</span>
                    <span className="font-mono text-orange-400">{primaryElement.zIndex || 1}</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      onClick={() => updateSelectedElements({ zIndex: 1 })}
                      className="py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-xl text-neutral-400 hover:text-white cursor-pointer text-[10px] font-bold"
                      title="Enviar para o Fundo (Z-Index 1)"
                    >
                      Fundo
                    </button>
                    <button
                      onClick={() =>
                        updateSelectedElements({
                          zIndex: Math.max(1, (primaryElement.zIndex || 1) - 1),
                        })
                      }
                      className="py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-xl text-neutral-300 cursor-pointer flex items-center justify-center gap-0.5 text-[10px] font-bold"
                      title="Descer Camada (-1)"
                    >
                      <ChevronDown className="w-3.5 h-3.5 text-orange-500" /> Trás
                    </button>
                    <button
                      onClick={() =>
                        updateSelectedElements({
                          zIndex: (primaryElement.zIndex || 1) + 1,
                        })
                      }
                      className="py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-xl text-neutral-300 cursor-pointer flex items-center justify-center gap-0.5 text-[10px] font-bold"
                      title="Subir Camada (+1)"
                    >
                      <ChevronUp className="w-3.5 h-3.5 text-orange-500" /> Frente
                    </button>
                    <button
                      onClick={() => updateSelectedElements({ zIndex: 99 })}
                      className="py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-xl text-orange-400 hover:text-white cursor-pointer text-[10px] font-bold"
                      title="Trazer para Frente de Tudo (Z-Index 99)"
                    >
                      Topo
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center space-y-3 text-neutral-500 my-auto">
              <Move className="w-10 h-10 mx-auto text-neutral-700 animate-pulse" />
              <p className="text-xs font-bold uppercase">Nenhum elemento selecionado</p>
              <p className="text-[11px] text-neutral-600">
                Clique em qualquer elemento do Terminal para editar suas propriedades de posição, tamanho, escala e estilo.
              </p>
            </div>
          )}
        </div>

        {/* CENTER PANEL: REAL-TIME INTERACTIVE CANVAS PREVIEW */}
        <div
          ref={workspaceContainerRef}
          className="flex-1 bg-[#050505] p-4 sm:p-8 flex items-center justify-center relative overflow-auto select-none"
          onMouseDown={handleCanvasMouseDown}
        >
          {/* GRID OVERLAY PATTERN */}
          {showGridOverlay && (
            <div
              className="absolute inset-0 pointer-events-none opacity-15"
              style={{
                backgroundImage: `radial-gradient(circle, #f97316 1px, transparent 1px)`,
                backgroundSize: `${gridSnapSize * 2}px ${gridSnapSize * 2}px`,
              }}
            />
          )}

          {/* SNAP ALIGNMENT GUIDE LINES */}
          {snapGuideLines.x !== undefined && (
            <div className="absolute top-0 bottom-0 w-px bg-red-500 shadow-[0_0_8px_#ef4444] z-[9999] pointer-events-none" style={{ left: '50%' }} />
          )}
          {snapGuideLines.y !== undefined && (
            <div className="absolute left-0 right-0 h-px bg-red-500 shadow-[0_0_8px_#ef4444] z-[9999] pointer-events-none" style={{ top: '50%' }} />
          )}

          {/* SIZED FRAME THAT CONTROLS SCROLLABLE BOUNDS AND REALISTIC PROPORTIONS */}
          <div
            style={{
              width: `${Math.round(targetWidth * effectiveZoom)}px`,
              height: `${Math.round(targetHeight * effectiveZoom)}px`,
              minWidth: `${Math.round(targetWidth * effectiveZoom)}px`,
              minHeight: `${Math.round(targetHeight * effectiveZoom)}px`,
              position: 'relative',
              margin: 'auto',
            }}
          >
            {/* MARQUEE DRAG SELECTION BOX */}
            {isMarquee && marqueeBox && (
              <div
                className="absolute border border-orange-500 bg-orange-500/20 pointer-events-none z-[9999] rounded"
                style={{
                  left: `${Math.min(marqueeBox.startX, marqueeBox.currentX) * effectiveZoom}px`,
                  top: `${Math.min(marqueeBox.startY, marqueeBox.currentY) * effectiveZoom}px`,
                  width: `${Math.abs(marqueeBox.currentX - marqueeBox.startX) * effectiveZoom}px`,
                  height: `${Math.abs(marqueeBox.currentY - marqueeBox.startY) * effectiveZoom}px`,
                }}
              />
            )}

            {/* THE NATIVE CANVAS SCALED TO THE EXACT VIEWPORT RESOLUTION */}
            <div
              ref={canvasRef}
              data-canvas-bg="true"
              style={{
                width: `${targetWidth}px`,
                height: `${targetHeight}px`,
                transform: `scale(${effectiveZoom})`,
                transformOrigin: 'top left',
                position: 'absolute',
                top: 0,
                left: 0,
              }}
              className={`bg-[#0a0a0a] text-white p-6 sm:p-10 flex flex-col justify-between border-2 border-neutral-800 rounded-3xl shadow-2xl relative overflow-hidden select-none transition-shadow duration-150 ${
                isDragging ? 'cursor-grabbing' : ''
              }`}
            >
              {/* GRID MESH OVERLAY */}
              {showGridOverlay && <TerminalGridMeshOverlay gridSize={gridSnapSize} />}

              {/* CENTER GUIDES */}
              {showCenterGuides && <TerminalCenterGuides />}

              {/* PIXEL RULERS */}
              {showRulers && (
                <TerminalPixelRulers widthPx={targetWidth} heightPx={targetHeight} />
              )}

              {/* RESOLUTION BADGE */}
              <TerminalResolutionBadge resolutionKey={previewResolution} zoom={effectiveZoom} />
            {/* TERMINAL HEADER SECTION */}
            <div className="flex flex-wrap items-center justify-between border-b border-neutral-900 pb-4 gap-4 relative">
              {/* LOGO + BRANDING */}
              <div className="flex items-center gap-4">
                <div
                  style={getRenderStyle('header_logo')}
                  onMouseDown={(e) => handleElementMouseDown(e, 'header_logo')}
                  className={`cursor-grab relative transition-ring ${
                    selectedKeys.includes('header_logo') ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-black rounded-xl' : ''
                  }`}
                >
                  {logoConfig.imageUrl ? (
                    <img src={logoConfig.imageUrl} alt="Logo" className="h-12 sm:h-16 w-auto object-contain shrink-0" />
                  ) : (
                    <div className="p-3 bg-orange-500 rounded-2xl text-black shadow-lg shadow-orange-500/20 shrink-0">
                      <ScanLine className="w-8 h-8" />
                    </div>
                  )}
                </div>

                <div>
                  <h1
                    style={getRenderStyle('header_academyName')}
                    onMouseDown={(e) => handleElementMouseDown(e, 'header_academyName')}
                    className={`text-xl sm:text-2xl font-black tracking-widest text-white uppercase cursor-grab ${
                      selectedKeys.includes('header_academyName') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                    }`}
                  >
                    ARENA DO COMPETIDOR
                  </h1>

                  <p
                    style={getRenderStyle('header_unitName')}
                    onMouseDown={(e) => handleElementMouseDown(e, 'header_unitName')}
                    className={`text-xs text-orange-400 font-extrabold uppercase tracking-widest flex items-center gap-2 cursor-grab ${
                      selectedKeys.includes('header_unitName') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                    }`}
                  >
                    <Building className="w-3.5 h-3.5 text-orange-500" />
                    <span>{config.unitName || 'ARENA DO COMPETIDOR — MATRIZ'}</span>
                  </p>
                </div>
              </div>

              {/* CLOCK CONTAINER BOX & TEXT */}
              <div
                style={getRenderStyle('header_clockBox')}
                onMouseDown={(e) => handleElementMouseDown(e, 'header_clockBox')}
                className={`text-center bg-[#141414] border border-neutral-800 py-2.5 px-6 rounded-2xl shadow-xl flex flex-col items-center justify-center cursor-grab ${
                  selectedKeys.includes('header_clockBox') ? 'ring-2 ring-orange-500' : ''
                }`}
              >
                <div
                  style={getRenderStyle('header_clock')}
                  onMouseDown={(e) => handleElementMouseDown(e, 'header_clock')}
                  className={`text-2xl sm:text-3xl font-black font-mono text-orange-400 tracking-wider cursor-grab ${
                    selectedKeys.includes('header_clock') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                  }`}
                >
                  09:32:47
                </div>

                <div
                  style={getRenderStyle('header_date')}
                  onMouseDown={(e) => handleElementMouseDown(e, 'header_date')}
                  className={`text-[10px] sm:text-xs text-neutral-400 font-extrabold tracking-widest uppercase mt-0.5 cursor-grab ${
                    selectedKeys.includes('header_date') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                  }`}
                >
                  QUINTA-FEIRA, 13 DE AGOSTO DE 2026
                </div>
              </div>

              {/* CONTROLS */}
              <div
                style={getRenderStyle('header_controls')}
                onMouseDown={(e) => handleElementMouseDown(e, 'header_controls')}
                className={`flex items-center gap-2 cursor-grab ${
                  selectedKeys.includes('header_controls') ? 'ring-2 ring-orange-500 rounded p-1' : ''
                }`}
              >
                <div className="p-2.5 bg-neutral-900 border border-neutral-800 text-orange-400 rounded-xl">
                  <Volume2 className="w-4 h-4" />
                </div>
                <div className="p-2.5 bg-neutral-900 border border-neutral-800 text-neutral-300 rounded-xl">
                  <Maximize2 className="w-4 h-4" />
                </div>
                <div className="px-3 py-2 bg-red-600/20 border border-red-500/40 text-red-300 rounded-xl text-[10px] font-black uppercase flex items-center gap-1">
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ENCERRAR</span>
                </div>
              </div>
            </div>

            {/* FLOATING CALIBRATION BUTTON ELEMENT */}
            {(config.elements?.terminalCalibrationButton?.visible !== false || selectedKeys.includes('terminalCalibrationButton')) && (
              <div
                style={{
                  ...getRenderStyle('terminalCalibrationButton'),
                  position: 'absolute',
                  left: `${config.elements?.terminalCalibrationButton?.x ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.x ?? 24}${config.elements?.terminalCalibrationButton?.unitX ?? 'px'}`,
                  top: `${config.elements?.terminalCalibrationButton?.y ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.y ?? 24}${config.elements?.terminalCalibrationButton?.unitY ?? 'px'}`,
                  width: `${config.elements?.terminalCalibrationButton?.width ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.width ?? 120}${config.elements?.terminalCalibrationButton?.unitWidth ?? 'px'}`,
                  height: `${config.elements?.terminalCalibrationButton?.height ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.height ?? 40}${config.elements?.terminalCalibrationButton?.unitHeight ?? 'px'}`,
                  transform: `scale(${config.elements?.terminalCalibrationButton?.scale ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.scale ?? 1})`,
                  transformOrigin: 'top left',
                  zIndex: config.elements?.terminalCalibrationButton?.zIndex ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.zIndex ?? 100,
                }}
                onMouseDown={(e) => handleElementMouseDown(e, 'terminalCalibrationButton')}
                className={`cursor-grab p-2 bg-neutral-900/90 border border-neutral-700/60 text-orange-400 rounded-xl transition shadow-xl backdrop-blur-md flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase select-none ${
                  selectedKeys.includes('terminalCalibrationButton') ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-black' : ''
                } ${config.elements?.terminalCalibrationButton?.visible === false ? 'opacity-40 border-dashed border-2 border-orange-500' : ''}`}
              >
                <Sliders className="w-4 h-4 text-orange-500 shrink-0" />
                <span>{config.elements?.terminalCalibrationButton?.customText || 'CALIBRAÇÃO'}</span>
                {selectedKeys.includes('terminalCalibrationButton') && (
                  <div className="absolute -top-3 -right-3 bg-orange-500 text-black text-[9px] font-mono font-black px-1.5 py-0.5 rounded shadow z-50 pointer-events-none">
                    CALIBRAÇÃO
                  </div>
                )}
              </div>
            )}

            {/* DYNAMIC STAGE CONTAINER ACCORDING TO ACTIVE PREVIEW STATE */}
            <div className="my-auto py-6 flex flex-col items-center justify-center text-center">
              {/* MASTER RESIZABLE PARENT CONTAINER (stage_card) */}
              <div
                id="terminal-stage-card-parent"
                data-element-key="stage_card"
                style={{
                  ...getRenderStyle('stage_card'),
                  width: `${config.elements?.stage_card?.width ?? DEFAULT_ELEMENT_STYLES.stage_card?.width ?? 680}${config.elements?.stage_card?.unitWidth || 'px'}`,
                  minHeight: config.elements?.stage_card?.height ? `${config.elements?.stage_card.height}${config.elements?.stage_card.unitHeight || 'px'}` : undefined,
                  maxWidth: '100%',
                }}
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget || (e.target as HTMLElement).getAttribute('data-stage-parent-bg') === 'true') {
                    handleElementMouseDown(e, 'stage_card');
                  }
                }}
                className={`relative transition-all select-none group/stage-parent ${
                  selectedKeys.includes('stage_card')
                    ? 'ring-2 ring-orange-500 ring-offset-4 ring-offset-black shadow-[0_0_60px_rgba(249,115,22,0.35)]'
                    : 'hover:ring-1 hover:ring-orange-500/40'
                }`}
              >
                {/* 8-POINT INTERACTIVE RESIZE HANDLES & HEADER BADGE WHEN CONTAINER PAI IS SELECTED */}
                {selectedKeys.includes('stage_card') && (
                  <>
                    {/* CONTAINER BADGE WITH REAL-TIME DIMENSIONS */}
                    <div className="absolute -top-8 left-0 bg-orange-500 text-black text-[10px] font-black uppercase px-3 py-1 rounded-t-xl shadow-lg flex items-center gap-1.5 pointer-events-none z-50 select-none">
                      <Layout className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>
                        CONTAINER PAI (BOX CENTRAL) — {config.elements?.stage_card?.width ?? 680}px × {config.elements?.stage_card?.height ?? 520}px ({Math.round((config.elements?.stage_card?.scale ?? 1) * 100)}%)
                      </span>
                    </div>

                    {/* NW */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'nw')}
                      className="absolute -top-2.5 -left-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-nwse-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Canto Superior Esquerdo"
                    />
                    {/* N */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'n')}
                      className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-ns-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Altura Superior"
                    />
                    {/* NE */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'ne')}
                      className="absolute -top-2.5 -right-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-nesw-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Canto Superior Direito"
                    />
                    {/* W */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'w')}
                      className="absolute top-1/2 -translate-y-1/2 -left-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-ew-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Largura Esquerda"
                    />
                    {/* E */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'e')}
                      className="absolute top-1/2 -translate-y-1/2 -right-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-ew-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Largura Direita"
                    />
                    {/* SW */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'sw')}
                      className="absolute -bottom-2.5 -left-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-nesw-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Canto Inferior Esquerdo"
                    />
                    {/* S */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 's')}
                      className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-ns-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Altura Inferior"
                    />
                    {/* SE */}
                    <div
                      onMouseDown={(e) => handleResizeMouseDown(e, 'stage_card', 'se')}
                      className="absolute -bottom-2.5 -right-2.5 w-5 h-5 bg-orange-500 border-2 border-white rounded-md cursor-nwse-resize z-50 shadow-xl hover:scale-125 transition-transform flex items-center justify-center"
                      title="Redimensionar Canto Inferior Direito"
                    />
                  </>
                )}

                {/* QUICK SELECTOR BADGE ON HOVER */}
                {!selectedKeys.includes('stage_card') && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedKeys(['stage_card']);
                    }}
                    className="opacity-0 group-hover/stage-parent:opacity-100 absolute -top-6 left-0 bg-orange-500/90 hover:bg-orange-500 text-black text-[9px] font-black uppercase px-2 py-0.5 rounded-t-lg transition flex items-center gap-1 cursor-pointer z-40"
                  >
                    <Layout className="w-3 h-3" />
                    <span>Selecionar Container Pai</span>
                  </button>
                )}

                {/* STATE 1: WAITING */}
                {previewState === 'WAITING' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <span
                      style={getRenderStyle('stage_badge')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_badge')}
                      className={`text-xs font-black uppercase tracking-[0.3em] text-orange-500 bg-orange-500/10 px-4 py-1 rounded-full border border-orange-500/20 inline-block cursor-grab ${
                        selectedKeys.includes('stage_badge') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      TERMINAL DE ENTRADA — PORTARIA
                    </span>

                    <h2
                      style={getRenderStyle('stage_title')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_title')}
                      className={`text-2xl sm:text-3xl font-black text-white uppercase tracking-wider cursor-grab ${
                        selectedKeys.includes('stage_title') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                      }`}
                    >
                      REGISTRO DE PRESENÇA
                    </h2>

                    <div
                      style={getRenderStyle('stage_scannerIcon')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_scannerIcon')}
                      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-orange-500/10 border-2 border-orange-500/30 flex items-center justify-center mx-auto text-orange-500 shadow-xl cursor-grab ${
                        selectedKeys.includes('stage_scannerIcon') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <ScanLine className="w-10 h-10 sm:w-12 sm:h-12 animate-bounce" />
                    </div>

                    <h3
                      style={getRenderStyle('stage_waitingTitle')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_waitingTitle')}
                      className={`text-lg sm:text-2xl font-black text-white uppercase tracking-wider cursor-grab ${
                        selectedKeys.includes('stage_waitingTitle') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                      }`}
                    >
                      APROXIME SUA CARTEIRINHA DO LEITOR
                    </h3>

                    <p
                      style={getRenderStyle('stage_subtitle')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_subtitle')}
                      className={`text-xs sm:text-sm text-neutral-400 max-w-md mx-auto cursor-grab ${
                        selectedKeys.includes('stage_subtitle') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                      }`}
                    >
                      Posicione o código de barras da sua carteirinha em frente ao leitor da portaria.
                    </p>

                    <div
                      style={getRenderStyle('stage_scannerInput')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'stage_scannerInput')}
                      className={`w-full bg-[#0d0d0d] border border-orange-500/60 text-orange-400 font-mono text-center text-xs sm:text-sm py-3 px-4 sm:px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-inner cursor-grab ${
                        selectedKeys.includes('stage_scannerInput') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                      </span>
                      <span>Leitor USB / HID ativo — Aguardando aproximação da carteirinha...</span>
                    </div>

                    {/* ENTRADA MANUAL — CARD ID */}
                    {(config.elements?.manualCardInput?.visible !== false || selectedKeys.includes('manualCardInput')) && (
                      <div
                        style={{
                          ...getRenderStyle('manualCardInput'),
                          width: `${config.elements?.manualCardInput?.width ?? DEFAULT_ELEMENT_STYLES.manualCardInput?.width ?? 672}${config.elements?.manualCardInput?.unitWidth ?? 'px'}`,
                          maxWidth: '100%',
                        }}
                        onMouseDown={(e) => handleElementMouseDown(e, 'manualCardInput')}
                        className={`cursor-grab bg-[#141414] border border-neutral-800 rounded-2xl p-3.5 sm:p-4 text-left space-y-2.5 w-full shadow-lg transition select-none ${
                          selectedKeys.includes('manualCardInput') ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-black' : ''
                        } ${config.elements?.manualCardInput?.visible === false ? 'opacity-40 border-dashed border-2 border-orange-500' : ''}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-widest text-orange-400 flex items-center gap-1.5">
                            <CreditCard className="w-3.5 h-3.5 text-orange-500" />
                            <span>{config.elements?.manualCardInput?.customText || 'DIGITAÇÃO MANUAL DO CARD ID'}</span>
                          </span>
                          <span className="text-[10px] text-neutral-500 font-mono">
                            FORMATO: CARD-0000-0000 (LETRAS OU NÚMEROS)
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-[#0a0a0a] border border-neutral-700 rounded-xl px-4 py-2 font-mono text-xs sm:text-sm text-orange-400 font-bold tracking-widest flex items-center justify-between">
                            <span>CARD-0037-X51P</span>
                            <span className="text-[10px] text-neutral-500 uppercase font-sans font-bold">ENTER ↵</span>
                          </div>

                          <button
                            type="button"
                            className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition flex items-center gap-1.5 shrink-0"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>PROCESSAR</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STATE 2: IDENTIFYING */}
                {previewState === 'IDENTIFYING' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-blue-500/20 border-2 border-blue-500/40 flex items-center justify-center mx-auto text-blue-400">
                      <Loader2 className="w-8 h-8 animate-spin" />
                    </div>
                    <h3
                      style={getRenderStyle('ident_title')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'ident_title')}
                      className={`text-xl sm:text-2xl font-black text-blue-400 uppercase tracking-wider cursor-grab ${
                        selectedKeys.includes('ident_title') ? 'ring-2 ring-orange-500 rounded' : ''
                      }`}
                    >
                      IDENTIFICANDO CARTEIRINHA...
                    </h3>
                    <p
                      style={getRenderStyle('ident_subtitle')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'ident_subtitle')}
                      className={`text-xs sm:text-sm text-neutral-400 cursor-grab ${
                        selectedKeys.includes('ident_subtitle') ? 'ring-2 ring-orange-500 rounded' : ''
                      }`}
                    >
                      Consultando credenciais do atleta no sistema...
                    </p>
                  </div>
                )}

                {/* STATE 3: REGISTERING */}
                {previewState === 'REGISTERING' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-500/40 flex items-center justify-center mx-auto text-amber-400">
                      <Loader2 className="w-8 h-8 animate-spin" />
                    </div>
                    <h3
                      style={getRenderStyle('reg_title')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'reg_title')}
                      className={`text-xl sm:text-2xl font-black text-amber-400 uppercase tracking-wider cursor-grab ${
                        selectedKeys.includes('reg_title') ? 'ring-2 ring-orange-500 rounded' : ''
                      }`}
                    >
                      REGISTRANDO PRESENÇA...
                    </h3>
                    <p
                      style={getRenderStyle('reg_subtitle')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'reg_subtitle')}
                      className={`text-xs sm:text-sm text-neutral-400 cursor-grab ${
                        selectedKeys.includes('reg_subtitle') ? 'ring-2 ring-orange-500 rounded' : ''
                      }`}
                    >
                      Gravando presença no banco de dados Cloud SQL...
                    </p>
                  </div>
                )}

                {/* STATE 4: SUCCESS */}
                {previewState === 'SUCCESS' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div
                      style={getRenderStyle('success_badge')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'success_badge')}
                      className={`flex items-center justify-center gap-2 bg-emerald-500/20 border-2 border-emerald-500 text-emerald-400 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl cursor-grab ${
                        selectedKeys.includes('success_badge') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                      <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                        PRESENÇA CONFIRMADA
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-5 max-w-xl mx-auto bg-[#103a22] border border-emerald-500/40 p-5 rounded-2xl text-left">
                      <div
                        style={getRenderStyle('success_photo')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'success_photo')}
                        className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-emerald-400 overflow-hidden bg-neutral-900 shrink-0 flex items-center justify-center shadow-lg cursor-grab ${
                          selectedKeys.includes('success_photo') ? 'ring-2 ring-orange-500' : ''
                        }`}
                      >
                        <User className="w-10 h-10 text-emerald-400/60" />
                      </div>

                      <div className="space-y-1.5 flex-1 min-w-0">
                        <span
                          style={getRenderStyle('success_userType')}
                          onMouseDown={(e) => handleElementMouseDown(e, 'success_userType')}
                          className={`text-[10px] font-black uppercase tracking-widest text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-400/30 inline-block cursor-grab ${
                            selectedKeys.includes('success_userType') ? 'ring-2 ring-orange-500' : ''
                          }`}
                        >
                          ALUNO
                        </span>
                        <h3
                          style={getRenderStyle('success_userName')}
                          onMouseDown={(e) => handleElementMouseDown(e, 'success_userName')}
                          className={`text-lg sm:text-xl font-black text-white uppercase leading-tight truncate cursor-grab ${
                            selectedKeys.includes('success_userName') ? 'ring-2 ring-orange-500 rounded' : ''
                          }`}
                        >
                          GABRIEL SILVA (EXEMPLO)
                        </h3>
                        <div
                          style={getRenderStyle('success_belt')}
                          onMouseDown={(e) => handleElementMouseDown(e, 'success_belt')}
                          className={`text-xs text-amber-300 font-bold cursor-grab ${
                            selectedKeys.includes('success_belt') ? 'ring-2 ring-orange-500 rounded' : ''
                          }`}
                        >
                          Faixa Azul - 2º Grau
                        </div>

                        <div className="pt-2 border-t border-emerald-500/30 text-[11px] font-mono text-emerald-300 font-bold flex items-center justify-between">
                          <span
                            style={getRenderStyle('success_entryTime')}
                            onMouseDown={(e) => handleElementMouseDown(e, 'success_entryTime')}
                            className={`cursor-grab ${selectedKeys.includes('success_entryTime') ? 'ring-2 ring-orange-500' : ''}`}
                          >
                            Horário: 09:32:47
                          </span>
                          <span
                            style={getRenderStyle('success_entryDate')}
                            onMouseDown={(e) => handleElementMouseDown(e, 'success_entryDate')}
                            className={`cursor-grab ${selectedKeys.includes('success_entryDate') ? 'ring-2 ring-orange-500' : ''}`}
                          >
                            Data: 2026-08-13
                          </span>
                        </div>
                      </div>
                    </div>

                    <p
                      style={getRenderStyle('success_message')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'success_message')}
                      className={`text-xs text-emerald-300 font-bold uppercase tracking-wider cursor-grab ${
                        selectedKeys.includes('success_message') ? 'ring-2 ring-orange-500 rounded' : ''
                      }`}
                    >
                      Entrada registrada com sucesso. Bom treino! OSS! 🥋
                    </p>
                  </div>
                )}

                {/* STATE 5: NOT FOUND */}
                {previewState === 'NOT_FOUND' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div
                      style={getRenderStyle('error_badge')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'error_badge')}
                      className={`flex items-center justify-center gap-2 bg-red-600/20 border-2 border-red-500 text-red-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl cursor-grab ${
                        selectedKeys.includes('error_badge') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <XCircle className="w-6 h-6 text-red-400" />
                      <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                        CARTEIRINHA NÃO ENCONTRADA
                      </span>
                    </div>
                    <div className="max-w-xl mx-auto bg-[#3d1010] border border-red-500/40 p-6 rounded-2xl space-y-2">
                      <h3
                        style={getRenderStyle('error_title')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'error_title')}
                        className={`text-lg sm:text-xl font-black text-white uppercase cursor-grab ${
                          selectedKeys.includes('error_title') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        CÓDIGO INVÁLIDO OU NÃO CADASTRADO
                      </h3>
                      <p
                        style={getRenderStyle('error_message')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'error_message')}
                        className={`text-xs sm:text-sm text-neutral-300 cursor-grab ${
                          selectedKeys.includes('error_message') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        Não foi possível identificar esta carteirinha. Verifique o cadastro do atleta.
                      </p>
                    </div>
                  </div>
                )}

                {/* STATE 6: DUPLICATE */}
                {previewState === 'DUPLICATE' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div
                      style={getRenderStyle('dup_badge')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'dup_badge')}
                      className={`flex items-center justify-center gap-2 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl cursor-grab ${
                        selectedKeys.includes('dup_badge') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <AlertCircle className="w-6 h-6 text-amber-400" />
                      <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                        PRESENÇA JÁ REGISTRADA
                      </span>
                    </div>
                    <div className="max-w-xl mx-auto bg-[#38280f] border border-amber-500/40 p-6 rounded-2xl space-y-2">
                      <h3
                        style={getRenderStyle('dup_userName')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'dup_userName')}
                        className={`text-lg sm:text-xl font-black text-white uppercase cursor-grab ${
                          selectedKeys.includes('dup_userName') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        GABRIEL SILVA
                      </h3>
                      <p
                        style={getRenderStyle('dup_message')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'dup_message')}
                        className={`text-xs sm:text-sm text-amber-300 font-bold cursor-grab ${
                          selectedKeys.includes('dup_message') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        A presença desta pessoa já foi registrada recentemente.
                      </p>
                    </div>
                  </div>
                )}

                {/* STATE 7: DATABASE ERROR */}
                {previewState === 'ERROR' && (
                  <div
                    data-stage-parent-bg="true"
                    className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center"
                  >
                    <div
                      style={getRenderStyle('dberror_badge')}
                      onMouseDown={(e) => handleElementMouseDown(e, 'dberror_badge')}
                      className={`flex items-center justify-center gap-2 bg-red-600/20 border-2 border-red-500 text-red-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl cursor-grab ${
                        selectedKeys.includes('dberror_badge') ? 'ring-2 ring-orange-500' : ''
                      }`}
                    >
                      <XCircle className="w-6 h-6 text-red-400" />
                      <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                        ERRO AO REGISTRAR PRESENÇA
                      </span>
                    </div>
                    <div className="max-w-xl mx-auto bg-[#3d1010] border border-red-500/40 p-6 rounded-2xl space-y-2">
                      <h3
                        style={getRenderStyle('dberror_title')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'dberror_title')}
                        className={`text-base sm:text-lg font-black text-red-300 uppercase cursor-grab ${
                          selectedKeys.includes('dberror_title') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        FALHA DE COMUNICAÇÃO
                      </h3>
                      <p
                        style={getRenderStyle('dberror_message')}
                        onMouseDown={(e) => handleElementMouseDown(e, 'dberror_message')}
                        className={`text-xs sm:text-sm text-neutral-300 cursor-grab ${
                          selectedKeys.includes('dberror_message') ? 'ring-2 ring-orange-500 rounded' : ''
                        }`}
                      >
                        Não foi possível registrar a presença no servidor. Tente novamente.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* TERMINAL FOOTER SECTION */}
            <div className="border-t border-neutral-900 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500 relative">
              <div
                style={getRenderStyle('footer_terminalBadge')}
                onMouseDown={(e) => handleElementMouseDown(e, 'footer_terminalBadge')}
                className={`flex items-center gap-2 cursor-grab ${
                  selectedKeys.includes('footer_terminalBadge') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                }`}
              >
                <span>TERMINAL OPERACIONAL DA RECEPÇÃO — FOCO AUTOMÁTICO ATIVO</span>
              </div>

              <div
                style={getRenderStyle('footer_connectionBadge')}
                onMouseDown={(e) => handleElementMouseDown(e, 'footer_connectionBadge')}
                className={`cursor-grab ${
                  selectedKeys.includes('footer_connectionBadge') ? 'ring-2 ring-orange-500 rounded px-1' : ''
                }`}
              >
                <span>CLOUD SQL SYNC OK</span>
              </div>
            </div>
          </div>
        </div>
      </div>

        {/* RIGHT PANEL: LAYERS / CAMADAS LIST WITH MULTI-CHECK */}
        <div className="w-72 sm:w-80 bg-[#121212] border-l border-neutral-800 flex flex-col shrink-0 z-20">
          <div className="p-3.5 border-b border-neutral-800 bg-[#161616] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-orange-500" />
                <h2 className="text-xs font-black uppercase text-white tracking-wider">
                  Camadas / Elementos
                </h2>
              </div>
              <button
                onClick={() =>
                  selectedKeys.length === Object.keys(ELEMENT_METADATA).length
                    ? setSelectedKeys([])
                    : setSelectedKeys(Object.keys(ELEMENT_METADATA))
                }
                className="text-[10px] text-orange-400 hover:underline cursor-pointer uppercase font-bold"
              >
                {selectedKeys.length === Object.keys(ELEMENT_METADATA).length ? 'Limpar Seleção' : 'Selecionar Tudo'}
              </button>
            </div>

            {/* SEARCH LAYERS */}
            <input
              type="text"
              value={searchLayer}
              onChange={(e) => setSearchLayer(e.target.value)}
              placeholder="Filtrar camada..."
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-neutral-600 focus:border-orange-500 outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1">
            {filteredLayerKeys.map((key) => {
              const meta = ELEMENT_METADATA[key];
              const isSelected = selectedKeys.includes(key);
              const elStyle = config.elements[key] || DEFAULT_ELEMENT_STYLES[key];
              const isVisible = elStyle?.visible !== false;

              return (
                <div
                  key={key}
                  onClick={(e) => {
                    if (e.shiftKey || e.ctrlKey) {
                      if (isSelected) setSelectedKeys((prev) => prev.filter((k) => k !== key));
                      else setSelectedKeys((prev) => [...prev, key]);
                    } else {
                      setSelectedKeys([key]);
                    }
                  }}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition cursor-pointer text-xs ${
                    isSelected
                      ? 'bg-orange-500/15 border-orange-500 text-white font-bold shadow-md'
                      : 'bg-neutral-900/60 hover:bg-neutral-800/80 border-neutral-800 text-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isVisible ? 'bg-emerald-500' : 'bg-neutral-600'
                      }`}
                    />
                    <span className="truncate uppercase font-medium text-[11px]">{meta.name}</span>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateElementStyle(key, { visible: !isVisible });
                    }}
                    className="p-1 text-neutral-400 hover:text-white transition cursor-pointer"
                    title={isVisible ? 'Ocultar' : 'Mostrar'}
                  >
                    {isVisible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-neutral-600" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* CONFIRMATION MODAL FOR FULL RESET */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-5 shadow-2xl relative animate-scale-in">
            <button
              onClick={() => setShowResetConfirmModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-500">
              <RotateCcw className="w-8 h-8 animate-spin" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-black text-white uppercase tracking-wider">
                Restaurar Layout Padrão?
              </h3>
              <p className="text-xs text-neutral-300 leading-relaxed">
                Tem certeza que deseja restaurar o layout completo do Terminal de Presença? Todas as personalizações visuais de posicionamento, tamanho e tipografia retornarão aos valores originais do layout inicial.
              </p>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                onClick={() => setShowResetConfirmModal(false)}
                className="flex-1 py-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs uppercase rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>

              <button
                onClick={handleResetFullLayout}
                className="flex-1 py-3 bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase rounded-xl transition shadow-lg cursor-pointer"
              >
                Sim, Restaurar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
