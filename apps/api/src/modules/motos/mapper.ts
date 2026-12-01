import type { Moto } from '@prisma/client';
import type { MotoResponse } from '@mobloc/shared';
import { decimalToNumber } from '@/lib/prisma';

export function toMotoResponse(m: Moto): MotoResponse {
  return {
    id: m.id,
    tenantId: m.tenantId,
    chassi: m.chassi,
    numeroMotor: m.numeroMotor,
    modelo: m.modelo,
    marca: m.marca,
    cor: m.cor,
    ano: m.ano,
    imeiRastreador: m.imeiRastreador,
    trackerDeviceId: m.trackerDeviceId,
    status: m.status,
    bateriaAtual: m.bateriaAtual,
    ultimaLat: decimalToNumber(m.ultimaLat),
    ultimaLng: decimalToNumber(m.ultimaLng),
    ignicao: m.ignicao,
    velocidadeKmh: m.velocidadeKmh,
    ultimaComunicacaoEm: m.ultimaComunicacaoEm,
    bloqueada: m.bloqueada,
    hodometroKm: m.hodometroKm,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}
