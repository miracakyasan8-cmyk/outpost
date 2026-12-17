import { useEffect, useRef, type CSSProperties } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { RARITIES } from '../../game/progression/skinCatalog';
import type { SkinDefinition } from '../../game/progression/skinCatalog';
import { SkinPreviewScene } from '../../game/render/SkinPreviewScene';
import { WEAPONS } from '../../game/weapons/weaponData';
import { Dialog, tint } from './Common';

export function SkinInspection({ skin, close }: { skin: SkinDefinition; close: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SkinPreviewScene | null>(null);
  const meta = RARITIES[skin.rarity];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      sceneRef.current = new SkinPreviewScene(canvas, skin);
      canvas.dataset.ready = 'true';
    } catch {
      canvas.dataset.ready = 'fallback';
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [skin]);

  return (
    <Dialog wide fullscreen title="3B SİLAH İNCELEMESİ" close={close}>
      <section className="skin-inspection" style={tint(meta.color)}>
        <div className={`skin-preview-stage rarity-${skin.rarity}`}>
          <canvas
            ref={canvasRef}
            className={RARITIES[skin.rarity].order >= RARITIES.epic.order ? 'skin-energy-canvas' : ''}
            style={{ '--tint': meta.color } as CSSProperties}
            aria-label={`${skin.name} döndürülebilir 3B silah önizlemesi`}
          />
          <div className="skin-preview-controls" aria-label="Önizleme kontrolleri">
            <button type="button" aria-label="Uzaklaştır" onClick={() => sceneRef.current?.zoomBy(0.14)}><ZoomOut size={17} /></button>
            <button type="button" aria-label="Görünümü sıfırla" onClick={() => sceneRef.current?.resetView()}><RotateCcw size={16} /></button>
            <button type="button" aria-label="Yakınlaştır" onClick={() => sceneRef.current?.zoomBy(-0.14)}><ZoomIn size={17} /></button>
          </div>
          <span className="skin-preview-hint">Sürükle: döndür · Tekerlek: yakınlaştır</span>
        </div>
        <div className="skin-preview-copy">
          <div>
            <span className="rarity-pill" style={{ color: meta.color }}>{meta.name}</span>
            <p className="skin-preview-weapon">{WEAPONS[skin.weapon].name} · {skin.caseId === 'vanguard' ? 'Öncü Operasyon Kasası' : 'Çöl Fırtınası Kasası'}</p>
            <h2>{skin.name}</h2>
            <p>{skin.description}</p>
          </div>
          {skin.geometryMod && <span className="skin-preview-addon">3B kozmetik parçalar ve animasyon</span>}
        </div>
      </section>
    </Dialog>
  );
}
