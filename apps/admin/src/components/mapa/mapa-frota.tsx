'use client';
import { useEffect, useMemo } from 'react';
import { rotulo } from '@/lib/rotulos';
import L from 'leaflet';
import { CircleMarker, MapContainer, Polygon, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';

export interface PontoMoto {
  id: string;
  chassi: string;
  modelo: string;
  status: string;
  bloqueada: boolean;
  bateriaAtual: number | null;
  velocidadeKmh: number | null;
  ultimaLat: number | null;
  ultimaLng: number | null;
  online?: boolean;
}
export interface CercaMapa {
  id: string;
  nome: string;
  tipo: string;
  geojson: { coordinates: number[][][] };
}

const UBERLANDIA: [number, number] = [-18.9186, -48.2772];

function corMoto(m: PontoMoto) {
  if (m.bloqueada) return '#D64545';
  if (m.online === false) return '#9AA1B1';
  if (m.status === 'LOCADA') return '#2E66A5';
  if (m.status === 'DISPONIVEL') return '#2E9E5B';
  return '#FCC917';
}
const corCerca: Record<string, string> = { PERMITIDA: '#2E9E5B', PATIO: '#2E66A5', PROIBIDA: '#D64545' };

function Ajustar({ pontos }: { pontos: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (pontos.length > 1) map.fitBounds(L.latLngBounds(pontos), { padding: [40, 40], maxZoom: 15 });
  }, [map, pontos]);
  return null;
}

function Cliques({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Mapa (OpenStreetMap) com frota, cercas, rota e desenho de polígono por cliques. */
export default function MapaFrota({
  motos = [],
  cercas = [],
  rota,
  desenho,
  onClickMapa,
  onClickMoto,
  altura = 480,
  ajustar = true,
}: {
  motos?: PontoMoto[];
  cercas?: CercaMapa[];
  rota?: Array<[number, number]>;
  desenho?: Array<[number, number]>;
  onClickMapa?: (lat: number, lng: number) => void;
  onClickMoto?: (m: PontoMoto) => void;
  altura?: number;
  ajustar?: boolean;
}) {
  const comPosicao = motos.filter((m) => m.ultimaLat !== null && m.ultimaLng !== null);
  const pontos = useMemo<Array<[number, number]>>(() => (rota?.length ? rota : comPosicao.map((m) => [m.ultimaLat!, m.ultimaLng!])), [rota, comPosicao]);
  return (
    <MapContainer center={UBERLANDIA} zoom={13} style={{ height: altura, width: '100%' }} scrollWheelZoom>
      <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {ajustar && <Ajustar pontos={pontos} />}
      <Cliques onClick={onClickMapa} />
      {cercas.map((c) => (
        <Polygon key={c.id} positions={c.geojson.coordinates[0]!.map(([lng, lat]) => [lat!, lng!] as [number, number])} pathOptions={{ color: corCerca[c.tipo] ?? '#2E66A5', weight: 2, fillOpacity: 0.08 }}>
          <Popup>{c.nome} ({rotulo(c.tipo).toLowerCase()})</Popup>
        </Polygon>
      ))}
      {rota && rota.length > 1 && <Polyline positions={rota} pathOptions={{ color: '#2E66A5', weight: 4 }} />}
      {desenho && desenho.length > 0 && <Polygon positions={desenho} pathOptions={{ color: '#FCC917', dashArray: '6 6', weight: 3 }} />}
      {comPosicao.map((m) => (
        <CircleMarker key={m.id} center={[m.ultimaLat!, m.ultimaLng!]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: corMoto(m), fillOpacity: 1 }} eventHandlers={{ click: () => onClickMoto?.(m) }}>
          <Popup>
            <strong>{m.modelo}</strong>
            <br />
            {m.chassi}
            <br />
            {m.status} {m.bloqueada ? '· BLOQUEADA' : ''}
            <br />
            Bateria {m.bateriaAtual ?? '—'}% · {m.velocidadeKmh ?? 0} km/h
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
