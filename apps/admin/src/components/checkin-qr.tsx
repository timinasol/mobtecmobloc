'use client';

import { useRef, useState } from 'react';
import { Printer, QrCode, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle } from '@/components/ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';

interface Qr { token: string | null; texto: string | null }

function escapar(t: string) {
  return t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Etiqueta de check-in da moto: o QR leva ao webapp (/app/checkin/<token>), que libera a moto. */
export function CheckinQr({ motoId, nome, chassi }: { motoId: string; nome: string; chassi: string }) {
  const { tem } = useAuth();
  const { data } = useGet<Qr>(`/motos/${motoId}/checkin-qr`);
  const [trocar, setTrocar] = useState(false);
  const svg = useRef<HTMLDivElement>(null);
  const gerar = useAcao(() => post<Qr>(`/motos/${motoId}/checkin-qr`, {}), {
    sucesso: data?.token ? 'QR Code trocado. Imprima e cole a etiqueta nova.' : 'QR Code gerado. Imprima e cole na moto.',
    invalidar: [[`/motos/${motoId}/checkin-qr`]],
    onSucesso: () => setTrocar(false),
  });

  function imprimir() {
    const html = svg.current?.innerHTML;
    if (!html) return;
    const w = window.open('', '_blank', 'width=420,height=560');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Etiqueta ${escapar(nome)}</title>
<style>body{font-family:Poppins,Arial,sans-serif;display:flex;justify-content:center;padding:24px}
.e{border:2px solid #2A3A59;border-radius:16px;padding:20px;text-align:center;width:300px}
h1{font-size:18px;color:#2A3A59;margin:0 0 4px}p{margin:4px 0;font-size:12px;color:#444}svg{width:240px;height:240px;margin:12px 0}</style></head>
<body><div class="e"><h1>Check-in Mobloc</h1><p>Aponte a câmera do celular para este código e libere a moto</p>${html}<p><strong>${escapar(nome)}</strong></p><p>Chassi ${escapar(chassi)}</p></div>
<script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  }

  return (
    <Card>
      <CardTitle>QR Code de check-in</CardTitle>
      {data?.texto ? (
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <div ref={svg} className="rounded-lg border border-border bg-white p-2">
            <QRCodeSVG value={data.texto} size={160} level="M" aria-label={`QR Code de check-in de ${nome}`} />
          </div>
          <div className="flex-1 space-y-3 text-sm">
            <p className="text-muted">Cole a etiqueta na moto. Depois da vistoria de entrega, o cliente aponta a câmera do celular para este código, abre o Mobloc e libera a moto.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir etiqueta</Button>
              {tem('motos.gerenciar') && <Button variant="outline" onClick={() => setTrocar(true)}><RefreshCw className="h-4 w-4" /> Trocar QR</Button>}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-muted">Esta moto ainda não tem QR Code. Sem ele, a locação fica ativa direto na vistoria de entrega, sem check-in pelo app.</p>
          {tem('motos.gerenciar') && <Button loading={gerar.isPending} onClick={() => gerar.mutate(undefined)}><QrCode className="h-4 w-4" /> Gerar QR Code</Button>}
        </div>
      )}

      <Dialog aberto={trocar} onFechar={() => setTrocar(false)} titulo={`Trocar QR Code de ${nome}?`}>
        <p className="text-sm">A etiqueta colada hoje em <strong>{nome}</strong> deixa de funcionar na hora. Imprima e cole a nova antes da próxima retirada.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setTrocar(false)}>Manter o atual</Button>
          <Button variant="danger" loading={gerar.isPending} onClick={() => gerar.mutate(undefined)}>Trocar QR Code</Button>
        </div>
      </Dialog>
    </Card>
  );
}
