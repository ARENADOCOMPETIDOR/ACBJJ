import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  Search,
  Crosshair,
  Navigation,
  ShieldCheck,
  Info,
  Radio,
  Sliders,
  Building2,
  Save,
  X,
  RefreshCw,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { CheckinLocation, User } from '../types';
import { getAuthHeaders } from '../utils/authHeaders';
import { calculateDistanceMeters, getCurrentUserPosition } from '../utils/geoUtils';

// Default Coordinates: São Luís - Maranhão (Capital)
const SAO_LUIS_DEFAULT_LAT = -2.53874;
const SAO_LUIS_DEFAULT_LNG = -44.2825;
const SAO_LUIS_DEFAULT_ZOOM = 12;

interface CheckinLocationsPaneProps {
  currentUser: User;
  locations?: CheckinLocation[];
  onSaveLocation?: (loc: CheckinLocation) => Promise<boolean | void>;
  onDeleteLocation?: (id: string) => Promise<boolean | void>;
  onToggleLocationAtivo?: (id: string) => Promise<boolean | void>;
  onRefreshLocations?: () => void;
  themeKey?: string;
}

// Custom Leaflet DivIcon for pins
const createCustomPinIcon = (color: string = '#f97316', label?: string) => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        transform: translate(-50%, -100%);
      ">
        <div style="
          background-color: ${color};
          color: #ffffff;
          padding: 6px;
          border-radius: 50%;
          box-shadow: 0 4px 12px rgba(0,0,0,0.5), 0 0 0 2px #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
        ">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
            <circle cx="12" cy="10" r="3"/>
          </svg>
        </div>
        <div style="
          width: 0;
          height: 0;
          border-left: 6px solid transparent;
          border-right: 6px solid transparent;
          border-top: 8px solid ${color};
          margin-top: -2px;
        "></div>
        ${label ? `
          <div style="
            background: rgba(10,10,10,0.9);
            color: #ffffff;
            font-size: 11px;
            font-weight: 700;
            padding: 2px 8px;
            border-radius: 6px;
            margin-top: 4px;
            white-space: nowrap;
            border: 1px solid rgba(255,255,255,0.2);
            box-shadow: 0 2px 6px rgba(0,0,0,0.4);
          ">${label}</div>
        ` : ''}
      </div>
    `,
    iconSize: [34, 42],
    iconAnchor: [17, 42],
  });
};

export const CheckinLocationsPane: React.FC<CheckinLocationsPaneProps> = ({
  currentUser,
  locations,
  onSaveLocation,
  onDeleteLocation,
  onToggleLocationAtivo,
  onRefreshLocations,
}) => {
  // Safe parse and normalize a location object
  const sanitizeLocation = (raw: any): CheckinLocation | null => {
    if (!raw || typeof raw !== 'object') return null;
    const actual = raw.location && typeof raw.location === 'object' ? raw.location : raw;
    if (!actual.id || !actual.nome) return null;
    const lat = Number(actual.latitude);
    const lng = Number(actual.longitude);
    return {
      id: String(actual.id),
      nome: String(actual.nome),
      latitude: isFinite(lat) ? lat : SAO_LUIS_DEFAULT_LAT,
      longitude: isFinite(lng) ? lng : SAO_LUIS_DEFAULT_LNG,
      raioMetros: Math.max(10, Number(actual.raioMetros) || 100),
      ativo: actual.ativo !== undefined ? Boolean(actual.ativo) : true,
    };
  };

  // Internal locations state if not controlled via props
  const [internalLocations, setInternalLocations] = useState<CheckinLocation[]>(() => {
    try {
      const raw = localStorage.getItem('arena_checkin_locations');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.locations) ? parsed.locations : []);
      return list.map(sanitizeLocation).filter(Boolean) as CheckinLocation[];
    } catch {
      return [];
    }
  });
  const [isLoadingLocations, setIsLoadingLocations] = useState(false);

  // Fetch locations from backend API if not provided in props
  const fetchLocationsFromApi = async () => {
    setIsLoadingLocations(true);
    try {
      const res = await fetch('/api/cloudsql/checkin-locations', {
        headers: { ...getAuthHeaders() },
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (Array.isArray(data?.locations) ? data.locations : []);
        const sanitized = list.map(sanitizeLocation).filter(Boolean) as CheckinLocation[];
        setInternalLocations(sanitized);
        try {
          localStorage.setItem('arena_checkin_locations', JSON.stringify(sanitized));
        } catch (e) {
          console.warn('Failed to cache checkin locations:', e);
        }
      }
    } catch (err) {
      console.warn('Could not fetch checkin locations from server:', err);
    } finally {
      setIsLoadingLocations(false);
    }
  };

  useEffect(() => {
    if (!locations) {
      fetchLocationsFromApi();
    }
  }, [locations]);

  // Safe resolved locations array
  const rawList = Array.isArray(locations)
    ? locations
    : (Array.isArray(internalLocations) ? internalLocations : []);
  const activeLocationsList: CheckinLocation[] = rawList
    .map(sanitizeLocation)
    .filter(Boolean) as CheckinLocation[];

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<CheckinLocation | null>(null);
  const [formData, setFormData] = useState({
    id: '',
    nome: '',
    latitude: SAO_LUIS_DEFAULT_LAT,
    longitude: SAO_LUIS_DEFAULT_LNG,
    raioMetros: 100,
    ativo: true,
  });

  // Search address state
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);

  // Current user GPS probe
  const [probingUserLocation, setProbingUserLocation] = useState(false);
  const [userCurrentGps, setUserCurrentGps] = useState<{ lat: number; lng: number } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Deletion modal state
  const [locationToDelete, setLocationToDelete] = useState<CheckinLocation | null>(null);
  const [isDeletingLocation, setIsDeletingLocation] = useState(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const overviewMapContainerRef = useRef<HTMLDivElement>(null);
  const overviewMapInstanceRef = useRef<L.Map | null>(null);
  const overviewLayersRef = useRef<L.LayerGroup | null>(null);

  // Selected unit for focus on overview map
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);

  // Initialize or update Overview Map
  useEffect(() => {
    if (!overviewMapContainerRef.current) return;

    if (!overviewMapInstanceRef.current) {
      const defaultCenter: [number, number] = activeLocationsList.length > 0
        ? [Number(activeLocationsList[0].latitude), Number(activeLocationsList[0].longitude)]
        : [SAO_LUIS_DEFAULT_LAT, SAO_LUIS_DEFAULT_LNG];

      const map = L.map(overviewMapContainerRef.current, {
        center: defaultCenter,
        zoom: activeLocationsList.length > 0 ? 15 : SAO_LUIS_DEFAULT_ZOOM,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);

      const layerGroup = L.layerGroup().addTo(map);
      overviewLayersRef.current = layerGroup;
      overviewMapInstanceRef.current = map;
    }

    // Update markers and circles on overview map
    if (overviewLayersRef.current && overviewMapInstanceRef.current) {
      overviewLayersRef.current.clearLayers();

      const bounds: L.LatLngBounds = L.latLngBounds([]);

      activeLocationsList.forEach((loc) => {
        const lat = Number(loc.latitude);
        const lng = Number(loc.longitude);
        if (!isFinite(lat) || !isFinite(lng)) return;

        const isSelected = loc.id === selectedLocationId;
        const color = loc.ativo ? (isSelected ? '#3b82f6' : '#ea580c') : '#64748b';
        const circleColor = loc.ativo ? (isSelected ? '#3b82f6' : '#f97316') : '#94a3b8';

        const latLng: [number, number] = [lat, lng];
        bounds.extend(latLng);

        // Marker
        const marker = L.marker(latLng, {
          icon: createCustomPinIcon(color, loc.nome),
        });

        marker.bindPopup(`
          <div style="font-family: sans-serif; color: #1e293b; padding: 4px;">
            <strong style="font-size: 14px; color: #0f172a;">${loc.nome}</strong>
            <p style="margin: 4px 0; font-size: 12px; color: #64748b;">
              Raio de Presença: <strong>${loc.raioMetros}m</strong>
            </p>
            <p style="margin: 0; font-size: 11px; color: ${loc.ativo ? '#16a34a' : '#dc2626'}; font-weight: bold;">
              ${loc.ativo ? '● Unidade Ativa' : '○ Unidade Inativa'}
            </p>
          </div>
        `);

        overviewLayersRef.current?.addLayer(marker);

        // Circle
        const circle = L.circle(latLng, {
          radius: loc.raioMetros,
          color: circleColor,
          fillColor: circleColor,
          fillOpacity: loc.ativo ? 0.18 : 0.08,
          weight: isSelected ? 3 : 2,
          dashArray: loc.ativo ? undefined : '4, 6',
        });

        overviewLayersRef.current?.addLayer(circle);
      });

      // If user GPS is available, show user marker on overview
      if (userCurrentGps && isFinite(userCurrentGps.lat) && isFinite(userCurrentGps.lng)) {
        const userMarker = L.marker([userCurrentGps.lat, userCurrentGps.lng], {
          icon: L.divIcon({
            className: 'user-gps-marker',
            html: `
              <div style="
                width: 20px;
                height: 20px;
                background-color: #2563eb;
                border: 3px solid #ffffff;
                border-radius: 50%;
                box-shadow: 0 0 12px rgba(37, 99, 235, 0.8);
                transform: translate(-50%, -50%);
              "></div>
            `,
            iconSize: [20, 20],
            iconAnchor: [10, 10],
          }),
        }).bindPopup('<strong>Sua Posição Atual</strong>');
        overviewLayersRef.current?.addLayer(userMarker);
        bounds.extend([userCurrentGps.lat, userCurrentGps.lng]);
      }

      if (activeLocationsList.length > 0 && bounds.isValid()) {
        try {
          overviewMapInstanceRef.current.fitBounds(bounds.pad(0.2));
        } catch (e) {
          console.warn('Could not fit overview bounds:', e);
        }
      }
    }
  }, [activeLocationsList, selectedLocationId, userCurrentGps]);

  // Clean up overview map on unmount
  useEffect(() => {
    return () => {
      if (overviewMapInstanceRef.current) {
        overviewMapInstanceRef.current.remove();
        overviewMapInstanceRef.current = null;
      }
    };
  }, []);

  // Modal Map Lifecycle
  useEffect(() => {
    if (!isModalOpen || !mapContainerRef.current) return;

    const timeout = setTimeout(() => {
      if (!mapContainerRef.current) return;

      if (!mapInstanceRef.current) {
        const center: [number, number] = [formData.latitude, formData.longitude];
        const map = L.map(mapContainerRef.current, {
          center,
          zoom: 16,
          zoomControl: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        }).addTo(map);

        // Marker (draggable)
        const marker = L.marker(center, {
          draggable: true,
          icon: createCustomPinIcon('#ea580c', formData.nome || 'Local da Academia'),
        }).addTo(map);

        marker.on('dragend', (e) => {
          const pos = e.target.getLatLng();
          setFormData((prev) => ({
            ...prev,
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          }));
        });

        // Circle
        const circle = L.circle(center, {
          radius: formData.raioMetros,
          color: '#f97316',
          fillColor: '#f97316',
          fillOpacity: 0.22,
          weight: 2,
        }).addTo(map);

        // Click to set position
        map.on('click', (e) => {
          const { lat, lng } = e.latlng;
          setFormData((prev) => ({
            ...prev,
            latitude: Number(lat.toFixed(6)),
            longitude: Number(lng.toFixed(6)),
          }));
        });

        mapInstanceRef.current = map;
        markerRef.current = marker;
        circleRef.current = circle;
      } else {
        mapInstanceRef.current.invalidateSize();
      }
    }, 100);

    return () => {
      clearTimeout(timeout);
    };
  }, [isModalOpen]);

  // Sync Modal Map elements when formData changes
  useEffect(() => {
    if (!mapInstanceRef.current || !markerRef.current || !circleRef.current) return;

    const lat = Number(formData.latitude);
    const lng = Number(formData.longitude);
    if (!isFinite(lat) || !isFinite(lng)) return;

    const newPos: [number, number] = [lat, lng];
    try {
      markerRef.current.setLatLng(newPos);
      circleRef.current.setLatLng(newPos);
      circleRef.current.setRadius(formData.raioMetros || 100);

      // Update pin label
      markerRef.current.setIcon(createCustomPinIcon('#ea580c', formData.nome || 'Local da Academia'));
    } catch (e) {
      console.warn('Could not sync modal map marker position:', e);
    }
  }, [formData.latitude, formData.longitude, formData.raioMetros, formData.nome]);

  // Handle open modal for new unit
  const handleOpenNewModal = () => {
    setEditingLocation(null);

    // Default coords: user's current GPS or existing first unit or São Luís - MA
    let lat = SAO_LUIS_DEFAULT_LAT;
    let lng = SAO_LUIS_DEFAULT_LNG;
    if (userCurrentGps && isFinite(userCurrentGps.lat) && isFinite(userCurrentGps.lng)) {
      lat = userCurrentGps.lat;
      lng = userCurrentGps.lng;
    } else if (activeLocationsList.length > 0) {
      const firstLat = Number(activeLocationsList[0].latitude);
      const firstLng = Number(activeLocationsList[0].longitude);
      if (isFinite(firstLat) && isFinite(firstLng)) {
        lat = firstLat;
        lng = firstLng;
      }
    }

    setFormData({
      id: `loc-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      nome: '',
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      raioMetros: 100,
      ativo: true,
    });
    setSearchQuery('');
    setSearchResults([]);
    setIsModalOpen(true);
  };

  // Handle open modal for edit
  const handleOpenEditModal = (loc: CheckinLocation) => {
    setEditingLocation(loc);
    const lat = Number(loc.latitude);
    const lng = Number(loc.longitude);
    setFormData({
      id: loc.id,
      nome: loc.nome || '',
      latitude: isFinite(lat) ? lat : SAO_LUIS_DEFAULT_LAT,
      longitude: isFinite(lng) ? lng : SAO_LUIS_DEFAULT_LNG,
      raioMetros: Number(loc.raioMetros) || 100,
      ativo: loc.ativo !== undefined ? Boolean(loc.ativo) : true,
    });
    setSearchQuery('');
    setSearchResults([]);
    setIsModalOpen(true);
  };

  // Close modal and destroy inner map instance
  const handleCloseModal = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    }
    setIsModalOpen(false);
    setEditingLocation(null);
  };

  // Search Address via Nominatim OSM
  const handleSearchAddress = async () => {
    if (!searchQuery.trim()) return;
    setIsSearchingAddress(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          searchQuery.trim()
        )}&countrycodes=br&limit=5`
      );
      const data = await res.json();
      setSearchResults(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0) {
        const first = data[0];
        const lat = parseFloat(first.lat);
        const lon = parseFloat(first.lon);
        setFormData((prev) => ({
          ...prev,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lon.toFixed(6)),
        }));
        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([lat, lon], 16);
        }
      }
    } catch (err) {
      console.error('Error searching address:', err);
    } finally {
      setIsSearchingAddress(false);
    }
  };

  // Use Admin's Current GPS (resolves on PC / mobile seamlessly)
  const handleUseCurrentGps = async () => {
    setProbingUserLocation(true);
    try {
      const pos = await getCurrentUserPosition();
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      setUserCurrentGps({ lat, lng });
      setFormData((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lng,
      }));
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([lat, lng], 17);
      }
      if (overviewMapInstanceRef.current) {
        overviewMapInstanceRef.current.flyTo([lat, lng], 16);
      }
    } catch (err: any) {
      console.warn('GPS Error in handleUseCurrentGps:', err);
      setActionMessage({
        type: 'error',
        text: err.message || 'Não foi possível obter sua localização atual. Verifique as permissões de GPS.',
      });
      setTimeout(() => setActionMessage(null), 5000);
    } finally {
      setProbingUserLocation(false);
    }
  };

  // Submit Save
  const handleSubmitSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nome.trim()) {
      setActionMessage({
        type: 'error',
        text: 'Por favor, informe o nome da unidade.',
      });
      setTimeout(() => setActionMessage(null), 4000);
      return;
    }

    setIsSaving(true);
    try {
      const locToSave: CheckinLocation = {
        id: formData.id,
        nome: formData.nome.trim(),
        latitude: isFinite(Number(formData.latitude)) ? Number(formData.latitude) : SAO_LUIS_DEFAULT_LAT,
        longitude: isFinite(Number(formData.longitude)) ? Number(formData.longitude) : SAO_LUIS_DEFAULT_LNG,
        raioMetros: Math.max(10, Number(formData.raioMetros) || 100),
        ativo: formData.ativo,
      };

      if (onSaveLocation) {
        await onSaveLocation(locToSave);
      } else {
        // Direct API save fallback
        const res = await fetch('/api/cloudsql/checkin-locations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(locToSave),
        });
        if (res.ok) {
          const resJson = await res.json();
          const raw = resJson?.location || (resJson?.success ? locToSave : resJson);
          const clean = sanitizeLocation(raw) || locToSave;
          setInternalLocations((prev) => {
            const exists = prev.some((l) => l.id === clean.id);
            const next = exists ? prev.map((l) => (l.id === clean.id ? clean : l)) : [...prev, clean];
            try {
              localStorage.setItem('arena_checkin_locations', JSON.stringify(next));
            } catch (e) {
              console.warn('Failed to cache checkin locations:', e);
            }
            return next;
          });
        } else {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || 'Erro ao salvar no servidor');
        }
      }

      setActionMessage({ type: 'success', text: `Unidade "${locToSave.nome}" salva com sucesso!` });
      setTimeout(() => setActionMessage(null), 4000);
      handleCloseModal();
    } catch (err: any) {
      console.error('Error saving location:', err);
      setActionMessage({ type: 'error', text: err?.message || 'Erro ao salvar unidade.' });
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Prompt Delete
  const handlePromptDelete = (loc: CheckinLocation) => {
    setLocationToDelete(loc);
  };

  // Handle Confirm Delete
  const handleConfirmDelete = async () => {
    if (!locationToDelete) return;
    const loc = locationToDelete;
    setIsDeletingLocation(true);
    try {
      if (onDeleteLocation) {
        await onDeleteLocation(loc.id);
      } else {
        await fetch(`/api/cloudsql/checkin-locations/${loc.id}`, {
          method: 'DELETE',
          headers: { ...getAuthHeaders() },
        });
        setInternalLocations((prev) => {
          const next = prev.filter((l) => l.id !== loc.id);
          try {
            localStorage.setItem('arena_checkin_locations', JSON.stringify(next));
          } catch (e) {}
          return next;
        });
      }
      setActionMessage({ type: 'success', text: `Unidade "${loc.nome}" excluída com sucesso.` });
      setTimeout(() => setActionMessage(null), 4000);
      setLocationToDelete(null);
    } catch (err: any) {
      console.error('Error deleting location:', err);
      setActionMessage({ type: 'error', text: err?.message || 'Erro ao excluir unidade.' });
    } finally {
      setIsDeletingLocation(false);
    }
  };

  // Handle Toggle Ativo
  const handleToggle = async (loc: CheckinLocation) => {
    try {
      if (onToggleLocationAtivo) {
        await onToggleLocationAtivo(loc.id);
      } else {
        const res = await fetch(`/api/cloudsql/checkin-locations/${loc.id}/toggle-ativo`, {
          method: 'POST',
          headers: { ...getAuthHeaders() },
        });
        if (res.ok) {
          const updated = await res.json();
          const novoAtivo = typeof updated?.ativo === 'boolean' ? updated.ativo : !loc.ativo;
          setInternalLocations((prev) => {
            const next = prev.map((l) => (l.id === loc.id ? { ...l, ativo: novoAtivo } : l));
            try {
              localStorage.setItem('arena_checkin_locations', JSON.stringify(next));
            } catch (e) {}
            return next;
          });
        }
      }
    } catch (err) {
      console.error('Error toggling location active state:', err);
    }
  };

  // Focus location on overview map
  const handleFocusLocationOnMap = (loc: CheckinLocation) => {
    setSelectedLocationId(loc.id);
    if (overviewMapInstanceRef.current) {
      overviewMapInstanceRef.current.flyTo([Number(loc.latitude), Number(loc.longitude)], 17, {
        duration: 1.2,
      });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in" id="checkin-locations-pane">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-neutral-900 via-neutral-900 to-orange-950/30 border border-orange-500/20 rounded-2xl p-6 relative overflow-hidden shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0 shadow-inner">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-wider">
                  Geolocalização & Raio de Presença
                </h2>
                <span className="bg-orange-500/20 border border-orange-500/30 text-orange-400 text-xs font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Admin
                </span>
              </div>
              <p className="text-neutral-400 text-sm mt-1 max-w-2xl leading-relaxed">
                Cadastre as unidades físicas da academia e defina o raio permitido em metros. Alunos e professores
                precisam estar dentro do raio de pelo menos uma unidade ativa para confirmar presença pelo app.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onRefreshLocations || fetchLocationsFromApi}
              className="p-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl border border-neutral-700 transition"
              title="Recarregar unidades"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingLocations ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              id="btn-nova-unidade"
              onClick={handleOpenNewModal}
              className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold rounded-xl shadow-lg shadow-orange-600/20 hover:shadow-orange-600/40 transition duration-200 active:scale-95"
            >
              <Plus className="w-5 h-5" />
              <span>Nova Unidade</span>
            </button>
          </div>
        </div>

        {/* Informative Security Callout */}
        <div className="mt-4 pt-4 border-t border-neutral-800/80 flex flex-wrap items-center gap-4 text-xs text-neutral-400">
          <div className="flex items-center gap-1.5 text-orange-400">
            <ShieldCheck className="w-4 h-4" />
            <span className="font-semibold">Trava de Segurança Ativa:</span>
          </div>
          <span>• Validação cumulativa com a janela de horário</span>
          <span>• Exclusivo para check-in no celular/navegador</span>
          <span className="text-amber-400/90 font-medium">
            • O Terminal Físico da Recepção permanece livre de GPS
          </span>
        </div>
      </div>

      {actionMessage && (
        <div
          className={`p-4 rounded-xl border flex items-center gap-3 ${
            actionMessage.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-red-950/40 border-red-500/40 text-red-300'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span className="text-sm font-medium">{actionMessage.text}</span>
        </div>
      )}

      {/* Main Grid: Map Overview + List of Units */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Interactive Leaflet Map (7 cols) */}
        <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-4 shadow-xl flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-3">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-orange-400 animate-pulse" />
              <h3 className="text-sm font-bold text-neutral-200 uppercase tracking-wider">
                Mapa Geral das Unidades & Cobertura
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block"></span>
                Ativa ({activeLocationsList.filter((l) => l.ativo).length})
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-neutral-500 inline-block"></span>
                Inativa ({activeLocationsList.filter((l) => !l.ativo).length})
              </span>
            </div>
          </div>

          {/* Leaflet Container */}
          <div className="relative w-full h-[380px] md:h-[460px] rounded-xl overflow-hidden border border-neutral-800 bg-neutral-950">
            <div ref={overviewMapContainerRef} className="w-full h-full z-0" />

            {/* Float probe GPS button */}
            <button
              type="button"
              onClick={handleUseCurrentGps}
              className="absolute bottom-4 right-4 z-[400] bg-neutral-900/90 hover:bg-neutral-800 text-neutral-200 text-xs font-semibold px-3 py-2 rounded-lg border border-neutral-700 shadow-xl backdrop-blur-sm flex items-center gap-2 transition"
              title="Mostrar minha posição atual no mapa"
            >
              <Navigation className="w-4 h-4 text-blue-400" />
              <span>{probingUserLocation ? 'Obtendo GPS...' : 'Minha Posição'}</span>
            </button>
          </div>

          <p className="text-[11px] text-neutral-500 mt-2 flex items-center gap-1">
            <Info className="w-3.5 h-3.5" />
            O círculo laranja representa a área geográfica onde o check-in é permitido para aquela unidade.
          </p>
        </div>

        {/* Right Column: Registered Units List (5 cols) */}
        <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-2xl p-5 shadow-xl flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-orange-400" />
              <h3 className="text-sm font-bold text-neutral-200 uppercase tracking-wider">
                Unidades Cadastradas ({activeLocationsList.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={handleOpenNewModal}
              className="text-xs text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar
            </button>
          </div>

          {activeLocationsList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center text-neutral-500">
              <MapPin className="w-12 h-12 text-neutral-600 mb-3 stroke-1" />
              <p className="font-semibold text-neutral-300">Nenhuma unidade cadastrada</p>
              <p className="text-xs text-neutral-500 mt-1 max-w-xs">
                Clique no botão "Nova Unidade" para definir o local e o raio de presença da sua academia.
              </p>
              <button
                type="button"
                onClick={handleOpenNewModal}
                className="mt-4 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold rounded-lg border border-neutral-700 transition"
              >
                Cadastrar Primeira Unidade
              </button>
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-[460px] pr-1 custom-scrollbar">
              {activeLocationsList.map((loc) => {
                const isSelected = loc.id === selectedLocationId;
                return (
                  <div
                    key={loc.id}
                    id={`location-card-${loc.id}`}
                    onClick={() => handleFocusLocationOnMap(loc)}
                    className={`p-4 rounded-xl border transition cursor-pointer relative group ${
                      isSelected
                        ? 'bg-neutral-800/90 border-blue-500/60 shadow-lg ring-1 ring-blue-500/30'
                        : 'bg-neutral-950/60 hover:bg-neutral-800/40 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            loc.ativo
                              ? 'bg-orange-600/20 text-orange-400 border border-orange-500/30'
                              : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                          }`}
                        >
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-sm text-neutral-100">{loc.nome}</h4>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                loc.ativo
                                  ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                              }`}
                            >
                              {loc.ativo ? 'ATIVA' : 'INATIVA'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-neutral-400">
                            <span className="flex items-center gap-1 font-semibold text-amber-400">
                              <Radio className="w-3 h-3" />
                              Raio: {loc.raioMetros} metros
                            </span>
                            <span className="text-neutral-500">
                              Lat: {Number(loc.latitude).toFixed(4)}, Lng: {Number(loc.longitude).toFixed(4)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleToggle(loc)}
                          className={`p-1.5 rounded-lg border transition text-xs font-semibold ${
                            loc.ativo
                              ? 'bg-emerald-950/40 hover:bg-emerald-900/60 border-emerald-500/30 text-emerald-300'
                              : 'bg-neutral-800 hover:bg-neutral-700 border-neutral-700 text-neutral-400'
                          }`}
                          title={loc.ativo ? 'Desativar unidade' : 'Ativar unidade'}
                        >
                          {loc.ativo ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <XCircle className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(loc)}
                          className="p-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition"
                          title="Editar unidade"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePromptDelete(loc)}
                          className="p-1.5 bg-neutral-800 hover:bg-red-950/60 hover:text-red-400 text-neutral-400 rounded-lg border border-neutral-700 hover:border-red-500/40 transition"
                          title="Excluir unidade"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Confirmation for Deleting Location */}
      {locationToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in">
            <div
              className="bg-neutral-900 border border-neutral-700/90 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/90 flex flex-col gap-5 relative z-[1000000]"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-950/80 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 leading-snug">
                    Excluir Unidade de Check-in
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Tem certeza que deseja remover a unidade <strong className="text-orange-400 font-bold">"{locationToDelete.nome}"</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-neutral-950/90 border border-neutral-800/90 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Impacto da exclusão:
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  Alunos e professores não poderão mais validar presença física nesta área de GPS (raio de {locationToDelete.raioMetros}m).
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  disabled={isDeletingLocation}
                  onClick={() => setLocationToDelete(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-700 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeletingLocation}
                  onClick={handleConfirmDelete}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-950/50 transition active:scale-95 disabled:opacity-50"
                >
                  {isDeletingLocation ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: New / Edit Location */}
      {isModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4 overflow-y-auto">
            <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl animate-fade-in my-auto overflow-hidden relative z-[100000]">
              {/* Modal Header */}
              <div className="px-4 sm:px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                      {editingLocation ? 'Editar Unidade' : 'Cadastrar Nova Unidade'}
                    </h3>
                    <p className="text-xs text-neutral-400 line-clamp-1">
                      Posicione o marcador no local exato e ajuste o raio de presença.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={handleSubmitSave} className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 custom-scrollbar">
                {/* Unit Name & Status */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider">
                      Nome da Unidade *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Unidade Centro, Unidade Praia, Matriz ACBJJ"
                      value={formData.nome}
                      onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-700 focus:border-orange-500 rounded-xl text-neutral-100 placeholder-neutral-500 text-sm focus:outline-none focus:ring-1 focus:ring-orange-500 transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider">
                      Status de Operação
                    </label>
                    <select
                      value={formData.ativo ? 'ativo' : 'inativo'}
                      onChange={(e) => setFormData({ ...formData, ativo: e.target.value === 'ativo' })}
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-700 focus:border-orange-500 rounded-xl text-neutral-100 text-sm focus:outline-none focus:ring-1 focus:ring-orange-500 transition cursor-pointer"
                    >
                      <option value="ativo">Ativa (Liberada)</option>
                      <option value="inativo">Inativa (Pausada)</option>
                    </select>
                  </div>
                </div>

                {/* Address Search Tool */}
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 sm:p-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Search className="w-4 h-4 text-orange-400" />
                    <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider">
                      Buscar Endereço (OpenStreetMap)
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Digite a rua, bairro, cidade ou ponto de referência..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSearchAddress();
                        }
                      }}
                      className="w-full sm:flex-1 px-3.5 py-2.5 bg-neutral-900 border border-neutral-700 rounded-xl text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-orange-500"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSearchAddress}
                        disabled={isSearchingAddress}
                        className="flex-1 sm:flex-initial px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold rounded-xl border border-neutral-700 transition flex items-center justify-center gap-1.5 min-h-[38px]"
                      >
                        {isSearchingAddress ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                        <span>Buscar</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleUseCurrentGps}
                        disabled={probingUserLocation}
                        className="flex-1 sm:flex-initial px-3.5 py-2.5 bg-blue-950/70 hover:bg-blue-900/80 text-blue-300 text-xs font-bold rounded-xl border border-blue-500/40 transition flex items-center justify-center gap-1.5 min-h-[38px]"
                        title="Preencher com sua localização atual"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>{probingUserLocation ? 'Buscando...' : 'Meu GPS'}</span>
                      </button>
                    </div>
                  </div>

                  {searchResults.length > 0 && (
                    <div className="mt-2 space-y-1 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
                      {searchResults.map((res, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            const lat = parseFloat(res.lat);
                            const lon = parseFloat(res.lon);
                            setFormData((prev) => ({
                              ...prev,
                              latitude: Number(lat.toFixed(6)),
                              longitude: Number(lon.toFixed(6)),
                            }));
                            if (mapInstanceRef.current) {
                              mapInstanceRef.current.flyTo([lat, lon], 17);
                            }
                            setSearchResults([]);
                          }}
                          className="w-full text-left p-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 text-xs border border-neutral-800 transition truncate"
                        >
                          📍 {res.display_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Interactive Modal Leaflet Map */}
                <div className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-orange-400" />
                      Posição no Mapa (Clique ou arraste o marcador)
                    </label>
                    <span className="text-[11px] text-neutral-400 bg-neutral-950 px-2.5 py-0.5 rounded-md border border-neutral-800 w-fit">
                      Lat: <strong className="text-neutral-200">{formData.latitude}</strong> | Lng:{' '}
                      <strong className="text-neutral-200">{formData.longitude}</strong>
                    </span>
                  </div>
                  <div className="w-full h-56 sm:h-64 rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 relative">
                    <div ref={mapContainerRef} className="w-full h-full z-0" />
                  </div>
                </div>

                {/* Radius Controller (Slider + Input synchronized) */}
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Sliders className="w-4 h-4 text-orange-400" />
                      Raio Permitido de Presença
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={10}
                        max={5000}
                        step={5}
                        value={formData.raioMetros}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            raioMetros: Math.max(10, Math.min(5000, Number(e.target.value) || 10)),
                          })
                        }
                        className="w-20 px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 focus:border-orange-500 rounded-lg text-right font-black text-orange-400 text-sm focus:outline-none"
                      />
                      <span className="text-xs font-bold text-neutral-400">metros</span>
                    </div>
                  </div>

                  {/* Range Slider */}
                  <input
                    type="range"
                    min={10}
                    max={1000}
                    step={5}
                    value={formData.raioMetros > 1000 ? 1000 : formData.raioMetros}
                    onChange={(e) => setFormData({ ...formData, raioMetros: Number(e.target.value) })}
                    className="w-full accent-orange-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                  />

                  {/* Quick Presets Grid */}
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[11px] text-neutral-500 font-semibold block">Atalhos rápidos:</span>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[30, 50, 100, 150, 250, 500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setFormData({ ...formData, raioMetros: preset })}
                          className={`w-full py-1.5 px-2 rounded-lg text-xs font-bold border transition text-center ${
                            formData.raioMetros === preset
                              ? 'bg-orange-600 text-white border-orange-500 shadow-sm'
                              : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-neutral-200 hover:border-neutral-700'
                          }`}
                        >
                          {preset}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="pt-3 flex items-center justify-end gap-3 border-t border-neutral-800 shrink-0">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs sm:text-sm rounded-xl transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex items-center gap-2 px-5 sm:px-6 py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-orange-600/20 transition active:scale-95 disabled:opacity-50"
                  >
                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>Salvar Unidade</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default CheckinLocationsPane;
