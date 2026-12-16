import React from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Circle,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  Polyline,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap
} from '@vis.gl/react-google-maps';
import {
  Building2,
  CheckCircle2,
  Crosshair,
  LocateFixed,
  MapPin,
  Navigation,
  Pencil,
  Radio,
  Satellite,
  Layers,
  AlertTriangle
} from 'lucide-react';
import { Button } from '../ui';
import {
  computeHaversineMeters,
  formatDecimalToDms
} from '../../utils/geofence';
import type { LanguageCode } from '../../types/enterprise';

export interface OfficeGeofenceTarget {
  id: string;
  nameLo: string;
  nameEn?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export interface LiveGpsSample {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  updatedAtIso: string;
}

interface OfficeGeofenceLiveMapProps {
  lang: LanguageCode;
  geofence: OfficeGeofenceTarget;
  canEditGeofence: boolean;
  onEditGeofence: () => void;
  onPickOfficeCoordinates?: (latitude: number, longitude: number) => void;
  onCheckInFromLiveGps?: (latitude: number, longitude: number, accuracyMeters: number) => Promise<void> | void;
}

function formatVientianeTimeOnly(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 19);
  }
}

const MapViewportController: React.FC<{
  officeLat: number;
  officeLng: number;
  userLat: number | null;
  userLng: number | null;
  centerNonce: number;
  fitBothNonce: number;
}> = ({ officeLat, officeLng, userLat, userLng, centerNonce, fitBothNonce }) => {
  const map = useMap();
  const prevOfficeKeyRef = React.useRef<string>(`${officeLat.toFixed(6)},${officeLng.toFixed(6)}`);

  // Smoothly pan to office when HR updates Firestore geofence coordinates or user clicks Center
  React.useEffect(() => {
    if (!map) return;
    const key = `${officeLat.toFixed(6)},${officeLng.toFixed(6)}`;
    if (key !== prevOfficeKeyRef.current || centerNonce > 0) {
      prevOfficeKeyRef.current = key;
      map.panTo({ lat: officeLat, lng: officeLng });
      if (centerNonce > 0) {
        map.setZoom(17);
      }
    }
  }, [map, officeLat, officeLng, centerNonce]);

  // Fit bounds to show both LHSE HQ and live user GPS pin
  React.useEffect(() => {
    if (!map || fitBothNonce === 0 || userLat === null || userLng === null) return;
    if (typeof google === 'undefined' || !google.maps?.LatLngBounds) return;
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: officeLat, lng: officeLng });
    bounds.extend({ lat: userLat, lng: userLng });
    map.fitBounds(bounds, 72);
  }, [map, officeLat, officeLng, userLat, userLng, fitBothNonce]);

  return null;
};

const OfficeMapCanvas: React.FC<{
  lang: LanguageCode;
  geofence: OfficeGeofenceTarget;
  mapTypeId: 'roadmap' | 'hybrid';
  pickMode: boolean;
  livePosition: LiveGpsSample | null;
  distanceMeters: number | null;
  isWithinGeofence: boolean | null;
  centerNonce: number;
  fitBothNonce: number;
  onMapPick: (lat: number, lng: number) => void;
}> = ({
  lang,
  geofence,
  mapTypeId,
  pickMode,
  livePosition,
  distanceMeters,
  isWithinGeofence,
  centerNonce,
  fitBothNonce,
  onMapPick
}) => {
  const isLo = lang === 'lo';
  const apiStatus = useApiLoadingStatus();
  const [officeMarkerRef, officeMarker] = useAdvancedMarkerRef();
  const [userMarkerRef, userMarker] = useAdvancedMarkerRef();
  const [officeInfoOpen, setOfficeInfoOpen] = React.useState(true);
  const [userInfoOpen, setUserInfoOpen] = React.useState(false);

  const officeCenter = React.useMemo(
    () => ({ lat: geofence.latitude, lng: geofence.longitude }),
    [geofence.latitude, geofence.longitude]
  );

  const userCenter = React.useMemo(
    () =>
      livePosition
        ? { lat: livePosition.latitude, lng: livePosition.longitude }
        : null,
    [livePosition]
  );

  const circleStroke =
    isWithinGeofence === true
      ? '#0D7A56'
      : isWithinGeofence === false
      ? '#D97706'
      : '#0755AD';

  const circleFill =
    isWithinGeofence === true
      ? '#15966B'
      : isWithinGeofence === false
      ? '#F59E0B'
      : '#2196D3';

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[400px] lg:h-[440px] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-center px-6 gap-2">
        <AlertTriangle className="w-7 h-7 text-amber-600 dark:text-amber-400" />
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {isLo
            ? 'ບໍ່ສາມາດໂຫຼດແຜນທີ່ Google Maps ໄດ້ໃນຂະນະນີ້'
            : 'Unable to load Google Maps right now'}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">
          {isLo
            ? 'ກະລຸນາກວດສອບການເຊື່ອມຕໍ່ອິນເຕີເນັດ ຫຼື ໂຄຕ້າ Google Maps API Key. ພິກັດສຳນັກງານຍັງໃຊ້ງານຢືນຢັນ GPS ໄດ້ຕາມປົກກະຕິ.'
            : 'Please check your internet connection or Google Maps API quota. Office GPS verification remains operational.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-[400px] lg:h-[440px] w-full">
      {apiStatus === APILoadingStatus.LOADING && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100/90 dark:bg-slate-900/90 text-xs font-medium text-slate-700 dark:text-slate-300">
          {isLo ? 'ກຳລັງໂຫຼດແຜນທີ່ອອນລາຍ Real-time...' : 'Loading live online map...'}
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={officeCenter}
        defaultZoom={17}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        fullscreenControl
        streetViewControl
        zoomControl
        mapTypeControl={false}
        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
        onClick={(ev) => {
          if (!pickMode || !ev.detail.latLng) return;
          onMapPick(
            Math.round(ev.detail.latLng.lat * 1_000_000) / 1_000_000,
            Math.round(ev.detail.latLng.lng * 1_000_000) / 1_000_000
          );
        }}
        className="w-full h-full"
      >
        <MapViewportController
          officeLat={geofence.latitude}
          officeLng={geofence.longitude}
          userLat={livePosition?.latitude ?? null}
          userLng={livePosition?.longitude ?? null}
          centerNonce={centerNonce}
          fitBothNonce={fitBothNonce}
        />

        {/* Official Office Geofence Perimeter Circle */}
        <Circle
          center={officeCenter}
          radius={geofence.radiusMeters}
          strokeColor={circleStroke}
          strokeOpacity={0.9}
          strokeWeight={2}
          fillColor={circleFill}
          fillOpacity={0.16}
          clickable={false}
        />

        {/* LHSE Headquarters Advanced Marker */}
        <AdvancedMarker
          ref={officeMarkerRef}
          position={officeCenter}
          title={isLo ? geofence.nameLo : geofence.nameEn || geofence.nameLo}
          onClick={() => setOfficeInfoOpen((prev) => !prev)}
        >
          <Pin
            background="#0B2447"
            borderColor="#FFFFFF"
            glyphColor="#FFFFFF"
            scale={1.2}
          />
        </AdvancedMarker>

        {officeInfoOpen && officeMarker && (
          <InfoWindow
            anchor={officeMarker}
            onCloseClick={() => setOfficeInfoOpen(false)}
            maxWidth={270}
          >
            <div className="p-0.5 text-slate-900 space-y-1 font-lao">
              <div className="text-xs font-bold text-[#0B2447] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#0755AD] shrink-0" />
                <span>{isLo ? geofence.nameLo : geofence.nameEn || geofence.nameLo}</span>
              </div>
              <div className="text-[11px] font-mono-tabular font-semibold text-[#0755AD]">
                {formatDecimalToDms(geofence.latitude, geofence.longitude)}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-700">
                {geofence.latitude.toFixed(6)}, {geofence.longitude.toFixed(6)} ·{' '}
                {isLo ? `ລັດສະໝີ ${geofence.radiusMeters} ມ.` : `Radius ${geofence.radiusMeters}m`}
              </div>
            </div>
          </InfoWindow>
        )}

        {/* Live Employee Position Marker, Accuracy Circle & Distance Line */}
        {userCenter && livePosition && (
          <>
            <Circle
              center={userCenter}
              radius={Math.min(Math.max(livePosition.accuracyMeters, 8), 500)}
              strokeColor="#0284C7"
              strokeOpacity={0.55}
              strokeWeight={1}
              fillColor="#38BDF8"
              fillOpacity={0.18}
              clickable={false}
            />

            <Polyline
              path={[userCenter, officeCenter]}
              strokeColor={isWithinGeofence ? '#0D7A56' : '#D97706'}
              strokeOpacity={0.8}
              strokeWeight={2}
              geodesic
            />

            <AdvancedMarker
              ref={userMarkerRef}
              position={userCenter}
              title={isLo ? 'ຕຳແໜ່ງ GPS ປັດຈຸບັນຂອງທ່ານ' : 'Your Live GPS Position'}
              onClick={() => setUserInfoOpen((prev) => !prev)}
            >
              <div className="relative flex items-center justify-center">
                <span className="absolute w-7 h-7 rounded-full bg-sky-500/30 animate-ping" />
                <span
                  className={`relative w-4 h-4 rounded-full border-2 border-white shadow-md ${
                    isWithinGeofence ? 'bg-[#15966B]' : 'bg-[#0284C7]'
                  }`}
                />
              </div>
            </AdvancedMarker>

            {userInfoOpen && userMarker && (
              <InfoWindow
                anchor={userMarker}
                onCloseClick={() => setUserInfoOpen(false)}
                maxWidth={250}
              >
                <div className="p-0.5 text-slate-900 space-y-1 font-lao">
                  <div className="text-xs font-bold text-slate-900">
                    {isLo ? 'ຕຳແໜ່ງ GPS ປັດຈຸບັນຂອງທ່ານ' : 'Your Live GPS Position'}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-700">
                    {livePosition.latitude.toFixed(6)}, {livePosition.longitude.toFixed(6)}
                  </div>
                  {distanceMeters !== null && (
                    <div
                      className={`text-[11px] font-semibold font-mono-tabular ${
                        isWithinGeofence ? 'text-[#0D7A56]' : 'text-[#B45309]'
                      }`}
                    >
                      {isLo
                        ? `ໄລຍະຫ່າງ: ${distanceMeters} ແມັດ (${isWithinGeofence ? 'ໃນຂອບເຂດ' : 'ນອກຂອບເຂດ'})`
                        : `Distance: ${distanceMeters}m (${isWithinGeofence ? 'Inside' : 'Outside'})`}
                    </div>
                  )}
                  <div className="text-[11px] font-mono-tabular text-slate-600">
                    {isLo
                      ? `ຄວາມແມ່ນຍຳ ±${livePosition.accuracyMeters} ມ. · ${formatVientianeTimeOnly(livePosition.updatedAtIso)}`
                      : `Accuracy ±${livePosition.accuracyMeters}m · ${formatVientianeTimeOnly(livePosition.updatedAtIso)}`}
                  </div>
                </div>
              </InfoWindow>
            )}
          </>
        )}
      </GoogleMap>

      {pickMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-[#0B2447] text-white px-3.5 py-2 rounded-md shadow-md text-xs font-medium flex items-center gap-2 border border-white/20">
          <Crosshair className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span>
            {isLo
              ? 'ຄລິກເທິງແຜນທີ່ເພື່ອກຳນົດພິກັດໃໝ່ຂອງສຳນັກງານ'
              : 'Click anywhere on the map to set new office coordinates'}
          </span>
        </div>
      )}
    </div>
  );
};

export const OfficeGeofenceLiveMap: React.FC<OfficeGeofenceLiveMapProps> = ({
  lang,
  geofence,
  canEditGeofence,
  onEditGeofence,
  onPickOfficeCoordinates,
  onCheckInFromLiveGps
}) => {
  const isLo = lang === 'lo';
  const [mapTypeId, setMapTypeId] = React.useState<'roadmap' | 'hybrid'>('roadmap');
  const [pickMode, setPickMode] = React.useState(false);
  const [tracking, setTracking] = React.useState(false);
  const [livePosition, setLivePosition] = React.useState<LiveGpsSample | null>(null);
  const [gpsError, setGpsError] = React.useState<string>('');
  const [submittingCheckIn, setSubmittingCheckIn] = React.useState(false);
  const [centerNonce, setCenterNonce] = React.useState(0);
  const [fitBothNonce, setFitBothNonce] = React.useState(0);
  const watchIdRef = React.useRef<number | null>(null);

  const stopLiveTracking = React.useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTracking(false);
  }, []);

  React.useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const startLiveTracking = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(
        isLo
          ? 'ບຣາວເຊີນີ້ບໍ່ຮອງຮັບການຕິດຕາມ GPS Real-time'
          : 'Real-time geolocation is not supported by this browser.'
      );
      return;
    }
    setGpsError('');
    setTracking(true);
    let hasCenteredOnce = false;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const sample: LiveGpsSample = {
          latitude: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
          longitude: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
          accuracyMeters: Math.round(pos.coords.accuracy || 25),
          updatedAtIso: new Date().toISOString()
        };
        setLivePosition(sample);
        setGpsError('');
        if (!hasCenteredOnce) {
          hasCenteredOnce = true;
          setFitBothNonce((n) => n + 1);
        }
      },
      (err) => {
        const denied = err.code === 1;
        setGpsError(
          denied
            ? isLo
              ? 'ບໍ່ໄດ້ຮັບອະນຸຍາດເຂົ້າເຖິງ GPS — ກະລຸນາອະນຸຍາດຕຳແໜ່ງໃນບຣາວເຊີ ຫຼື ເປີດໃນແທັບໃໝ່'
              : 'Location permission denied — allow location access in browser settings or open in a new tab.'
            : isLo
            ? `ບໍ່ສາມາດອັບເດດພິກັດ GPS ໄດ້ (${err.message})`
            : `Unable to update live GPS (${err.message})`
        );
        stopLiveTracking();
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000
      }
    );
  };

  const distanceMeters = React.useMemo(() => {
    if (!livePosition) return null;
    return computeHaversineMeters(
      livePosition.latitude,
      livePosition.longitude,
      geofence.latitude,
      geofence.longitude
    );
  }, [livePosition, geofence.latitude, geofence.longitude]);

  const isWithinGeofence =
    distanceMeters !== null ? distanceMeters <= geofence.radiusMeters : null;

  const handleCheckInWithCurrentSample = async () => {
    if (!livePosition || !onCheckInFromLiveGps) return;
    setSubmittingCheckIn(true);
    try {
      await onCheckInFromLiveGps(
        livePosition.latitude,
        livePosition.longitude,
        livePosition.accuracyMeters
      );
    } finally {
      setSubmittingCheckIn(false);
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    setPickMode(false);
    onPickOfficeCoordinates?.(lat, lng);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      {/* Header & Real-Time Controls */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0755AD] dark:text-[#2196D3] shrink-0" />
            <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
              {isLo ? 'ແຜນທີ່ຕຳແໜ່ງພິກັດ GPS ສຳນັກງານ (Online Real-time)' : 'Office GPS Location Map (Online Real-time)'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {isLo ? geofence.nameLo : geofence.nameEn || geofence.nameLo}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular font-semibold text-[#0755AD] dark:text-[#2196D3]">
              {formatDecimalToDms(geofence.latitude, geofence.longitude)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {geofence.latitude.toFixed(6)}, {geofence.longitude.toFixed(6)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {isLo ? `ລັດສະໝີ ${geofence.radiusMeters} ແມັດ` : `Radius ${geofence.radiusMeters}m`}
            </span>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Map Type Toggle */}
          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMapTypeId('roadmap')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapTypeId === 'roadmap'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isLo ? 'ແຜນທີ່' : 'Map'}</span>
            </button>
            <button
              type="button"
              onClick={() => setMapTypeId('hybrid')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapTypeId === 'hybrid'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Satellite className="w-3.5 h-3.5" />
              <span>{isLo ? 'ດາວທຽມ' : 'Satellite'}</span>
            </button>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setCenterNonce((n) => n + 1)}
            title={isLo ? 'ກັບໄປຈຸດສູນກາງສຳນັກງານ' : 'Center on Office'}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>{isLo ? 'ສຳນັກງານ' : 'Office'}</span>
          </Button>

          {!tracking ? (
            <Button size="sm" onClick={startLiveTracking}>
              <Navigation className="w-3.5 h-3.5" />
              <span>{isLo ? 'ຕິດຕາມ GPS ແບບ Real-time' : 'Live GPS Tracking'}</span>
            </Button>
          ) : (
            <Button size="sm" variant="danger" onClick={stopLiveTracking}>
              <Radio className="w-3.5 h-3.5" />
              <span>{isLo ? 'ຢຸດຕິດຕາມ GPS' : 'Stop Live GPS'}</span>
            </Button>
          )}

          {canEditGeofence && (
            <>
              <Button
                size="sm"
                variant={pickMode ? 'primary' : 'outline'}
                onClick={() => setPickMode((prev) => !prev)}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>
                  {pickMode
                    ? isLo
                      ? 'ຍົກເລີກເລືອກຈຸດ'
                      : 'Cancel Pick'
                    : isLo
                    ? 'ປັກໝຸດເທິງແຜນທີ່'
                    : 'Pick on Map'}
                </span>
              </Button>
              <Button size="sm" variant="outline" onClick={onEditGeofence}>
                <Pencil className="w-3.5 h-3.5" />
                <span>{isLo ? 'ແກ້ໄຂພິກັດ' : 'Edit'}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Live Telemetry / Geolocation Readout Strip */}
      {(tracking || livePosition || gpsError) && (
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          {gpsError ? (
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{gpsError}</span>
            </div>
          ) : livePosition ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 dark:text-slate-200">
              <span className="font-semibold text-[#0B2447] dark:text-sky-300">
                {tracking
                  ? isLo
                    ? 'ກຳລັງຕິດຕາມ GPS Real-time'
                    : 'Live GPS Active'
                  : isLo
                  ? 'ພິກັດຫຼ້າສຸດ'
                  : 'Last GPS Fix'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {livePosition.latitude.toFixed(6)}, {livePosition.longitude.toFixed(6)}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono-tabular font-bold ${
                  isWithinGeofence
                    ? 'text-[#0D7A56] dark:text-emerald-400'
                    : 'text-[#B45309] dark:text-amber-400'
                }`}
              >
                {isLo
                  ? `ຫ່າງ ${distanceMeters} ແມັດ (${isWithinGeofence ? 'ຢູ່ໃນຂອບເຂດສຳນັກງານ' : 'ຢູ່ນອກຂອບເຂດ'})`
                  : `${distanceMeters}m from office (${isWithinGeofence ? 'Inside Geofence' : 'Outside Geofence'})`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                ±{livePosition.accuracyMeters} {isLo ? 'ມ.' : 'm'} · {formatVientianeTimeOnly(livePosition.updatedAtIso)}
              </span>
            </div>
          ) : (
            <div className="text-slate-700 dark:text-slate-300">
              {isLo
                ? 'ກຳລັງເຊື່ອມຕໍ່ສັນຍານ GPS ແບບ Real-time...'
                : 'Acquiring live GPS signal...'}
            </div>
          )}

          {livePosition && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFitBothNonce((n) => n + 1)}
              >
                {isLo ? 'ສະແດງທັງ 2 ຈຸດ' : 'Fit Both'}
              </Button>
              {onCheckInFromLiveGps && (
                <Button
                  size="sm"
                  onClick={handleCheckInWithCurrentSample}
                  disabled={submittingCheckIn}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {submittingCheckIn
                      ? isLo
                        ? 'ກຳລັງບັນທຶກ...'
                        : 'Recording...'
                      : isLo
                      ? 'ລົງເວລາຈາກພິກັດນີ້'
                      : 'Check In Here'}
                  </span>
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Interactive Google Map Canvas */}
      {GOOGLE_MAPS_API_KEY ? (
        <APIProvider
          apiKey={GOOGLE_MAPS_API_KEY}
          libraries={['marker']}
          language={lang === 'lo' ? 'lo' : 'en'}
          region="LA"
        >
          <OfficeMapCanvas
            lang={lang}
            geofence={geofence}
            mapTypeId={mapTypeId}
            pickMode={pickMode}
            livePosition={livePosition}
            distanceMeters={distanceMeters}
            isWithinGeofence={isWithinGeofence}
            centerNonce={centerNonce}
            fitBothNonce={fitBothNonce}
            onMapPick={handleMapPick}
          />
        </APIProvider>
      ) : (
        <div className="h-[360px] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-center px-6 gap-2">
          <AlertTriangle className="w-7 h-7 text-amber-600 dark:text-amber-400" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isLo ? 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Google Maps API Key' : 'Google Maps API key not configured'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">
            {isLo
              ? 'ກະລຸນາເປີດໃຊ້ງານ Google Maps ໃນໜ້າຕັ້ງຄ່າເພື່ອສະແດງແຜນທີ່ອອນລາຍ Real-time.'
              : 'Enable Google Maps in settings to render the live interactive office map.'}
          </p>
        </div>
      )}
    </div>
  );
};
