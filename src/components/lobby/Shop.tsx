import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, LockKeyhole, PackageOpen, Sparkles, Star } from 'lucide-react';
import {
  CASES,
  CASE_IDS,
  casePool,
  type CaseDefinition,
  type CaseId,
} from '../../game/progression/catalog';
import {
  COLLECTIBLE_RARITIES,
  RARITIES,
  getSkinDef,
  type SkinDefinition,
} from '../../game/progression/skinCatalog';
import type { CaseDropResult, PlayerStore, Profile } from '../../game/progression/PlayerStore';
import type { AudioEngine } from '../../game/core/AudioEngine';
import { CaseOpeningStage, CasePreviewScene } from '../../game/render/CaseScene3D';
import { WEAPONS } from '../../game/weapons/weaponData';
import { Coin, Dialog, ItemImage, format, tint } from './Common';
import { SkinInspection } from './SkinInspection';

function Case3DCardCanvas({ def, hovered }: { def: CaseDefinition; hovered: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CasePreviewScene | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    try {
      sceneRef.current = new CasePreviewScene(el, def);
    } catch {
      sceneRef.current = null;
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [def]);

  useEffect(() => {
    sceneRef.current?.setHovered(hovered);
  }, [hovered]);

  return <canvas ref={ref} className="case-3d-canvas" aria-label={`${def.name} 3B önizleme`} />;
}

function CaseOpenModal({
  caseDef,
  drop,
  skinDef,
  store,
  profile,
  audio,
  onOpenAnother,
  onPreview,
  onClose,
}: {
  caseDef: CaseDefinition;
  drop: CaseDropResult;
  skinDef: SkinDefinition;
  store: PlayerStore;
  profile: Profile;
  audio: AudioEngine;
  onOpenAnother: () => void;
  onPreview: () => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<CaseOpeningStage | null>(null);
  const [revealed, setRevealed] = useState(false);

  const meta = RARITIES[skinDef.rarity];
  const equipped = profile.equipped[skinDef.weapon] === skinDef.id;
  const isShowcase =
    profile.showcase.weapon === skinDef.weapon && profile.showcase.variant === skinDef.id;

  useEffect(() => {
    setRevealed(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    let stage: CaseOpeningStage | null = null;
    try {
      stage = new CaseOpeningStage(
        canvas,
        caseDef,
        skinDef,
        phase => {
          if (phase === 'latch') audio.playCaseLatch();
          else audio.playCaseOpen();
        },
        () => {
          audio.playCaseReveal(skinDef.rarity);
          setRevealed(true);
        }
      );
      stageRef.current = stage;
    } catch {
      setRevealed(true);
    }
    return () => {
      stage?.dispose();
      stageRef.current = null;
    };
  }, [caseDef, skinDef, audio]);

  return (
    <Dialog
      wide
      fullscreen
      locked={!revealed}
      title={revealed ? 'Kasa Açıldı · Envantere Eklendi' : `${caseDef.name} Açılıyor`}
      close={onClose}
    >
      <div className={`case-open-stage rarity-${skinDef.rarity}`} style={tint(meta.color)}>
        <canvas ref={canvasRef} className="case-open-canvas" />
        {!revealed && (
          <button
            type="button"
            className="quiet skip-open-btn"
            onClick={() => stageRef.current?.skip()}
          >
            Animasyonu geç <ArrowRight size={15} />
          </button>
        )}
      </div>

      {revealed && (
        <div className={`case-reveal-info rarity-${skinDef.rarity}`} style={tint(meta.color)}>
          <div className="reveal-badges">
            <span className="rarity-pill" style={{ color: meta.color }}>
              {meta.name}
            </span>
            {skinDef.geometryMod && (
              <span className="geo-badge">
                <Sparkles size={12} /> 3B Özel Geometri
              </span>
            )}
            {drop.duplicate && (
              <span className="dup-badge">Tekrar · +{format(drop.bonusCredits)} Kredi İadesi</span>
            )}
          </div>
          <h2 className="reveal-title">
            {WEAPONS[skinDef.weapon].name} <span>|</span> {skinDef.name}
          </h2>
          <p className="reveal-desc">{skinDef.description}</p>

          <div className="reveal-actions">
            <button type="button" className="secondary-btn" onClick={onPreview}>
              <Eye size={16} /> 3B İncele
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={isShowcase}
              onClick={() => {
                store.setShowcase({ weapon: skinDef.weapon, variant: skinDef.id });
                audio.menuTick();
              }}
            >
              <Star size={16} fill={isShowcase ? 'currentColor' : 'none'} />
              {isShowcase ? 'Vitrin Skini' : 'Vitrin Skini Yap'}
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={equipped}
              onClick={() => {
                store.equipSkin(skinDef.weapon, skinDef.id);
                audio.playDraw();
              }}
            >
              {equipped ? (
                <>
                  <Check size={16} /> Kuşanıldı
                </>
              ) : (
                'Kuşan'
              )}
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={profile.credits < caseDef.cost}
              onClick={onOpenAnother}
            >
              Tekrar Aç <Coin amount={caseDef.cost} />
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function Shop({
  profile,
  store,
  audio,
  navigateInventory,
}: {
  profile: Profile;
  store: PlayerStore;
  audio: AudioEngine;
  navigateInventory: () => void;
}) {
  const [hoveredCase, setHoveredCase] = useState<CaseId | null>(null);
  const [inspectCase, setInspectCase] = useState<CaseId | null>(null);
  const [activeDrop, setActiveDrop] = useState<{ caseId: CaseId; drop: CaseDropResult } | null>(
    null
  );
  const [previewSkin, setPreviewSkin] = useState<SkinDefinition | null>(null);

  function openCase(id: CaseId) {
    audio.unlock();
    const drop = store.openCase(id);
    if (!drop) return;
    setInspectCase(null);
    setActiveDrop({ caseId: id, drop });
  }

  const dropSkin = activeDrop ? getSkinDef(activeDrop.drop.skinId) : undefined;
  const inspectDef = inspectCase ? CASES[inspectCase] : null;
  const inspectItems = inspectCase
    ? [...casePool(inspectCase)].sort((a, b) => RARITIES[b.rarity].order - RARITIES[a.rarity].order)
    : [];

  return (
    <div className="vault shop-view">
      <header className="vault-header">
        <h1 className="vault-title">MAĞAZA</h1>
        <button className="quiet ml-auto" onClick={navigateInventory}>
          Envantere Git <ArrowRight size={15} />
        </button>
      </header>

      <div className="shop-cases-grid">
        {CASE_IDS.map(id => {
          const def = CASES[id];
          const canAfford = profile.credits >= def.cost;
          return (
            <section
              key={id}
              className="case-3d-card"
              style={tint(def.accent)}
              onMouseEnter={() => setHoveredCase(id)}
              onMouseLeave={() => setHoveredCase(null)}
            >
              <div className="case-3d-viewport">
                <Case3DCardCanvas def={def} hovered={hoveredCase === id} />
              </div>

              <div className="case-card-body">
                <div className="case-card-head">
                  <div>
                    <h2>{def.name}</h2>
                    <p>{def.subtitle}</p>
                  </div>
                  <Coin amount={def.cost} />
                </div>

                <div className="case-odds-strip">
                  {COLLECTIBLE_RARITIES.map(r => (
                    <span key={r} style={{ color: RARITIES[r].color }}>
                      {RARITIES[r].name} <b>%{def.odds[r]}</b>
                    </span>
                  ))}
                </div>

                <div className="case-card-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      audio.menuTick();
                      setInspectCase(id);
                    }}
                  >
                    <Eye size={16} /> İçeriği Gör
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={!canAfford}
                    onClick={() => openCase(id)}
                  >
                    <PackageOpen size={17} />
                    {canAfford ? 'Satın Al & Aç' : 'Yetersiz Kredi'}
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <p className="fine-print">
        Kasa açıldığında düşen skin otomatik olarak envanterine eklenir; aynı skin tekrar çıkarsa nadirliğine göre kredi iadesi alırsın.
      </p>

      {/* Case Contents Modal */}
      {inspectDef && inspectCase && (
        <Dialog wide fullscreen title={`${inspectDef.name} / İçerik`} close={() => setInspectCase(null)}>
          <div className="case-inspect-top">
            <p>{inspectDef.subtitle}</p>
            <button
              type="button"
              className="primary-btn"
              disabled={profile.credits < inspectDef.cost}
              onClick={() => openCase(inspectCase)}
            >
              <PackageOpen size={16} /> Satın Al & Aç <Coin amount={inspectDef.cost} />
            </button>
          </div>
          <div className="finish-grid skin-catalog-grid tactical-scroll">
            {inspectItems.map(item => {
              const meta = RARITIES[item.rarity];
              const unlocked = store.isUnlocked(item.weapon, item.id);
              return (
                <div
                  key={item.id}
                  style={tint(meta.color)}
                  className={`finish-card rarity-${item.rarity} ${unlocked ? 'unlocked-item' : 'locked'}`}
                >
                  <div className="finish-state">
                    {unlocked ? (
                      <span className="state-open">
                        <Check size={14} /> Açık
                      </span>
                    ) : (
                      <span className="state-locked">
                        <LockKeyhole size={14} /> Kilitli
                      </span>
                    )}
                    <span className="rarity-pill" style={{ color: meta.color }}>
                      {meta.name}
                    </span>
                  </div>
                  <div className="finish-thumb-wrap">
                    <ItemImage finish={{ weapon: item.weapon, variant: item.id }} />
                    {item.geometryMod && (
                      <span className="geo-badge">
                        <Sparkles size={11} /> 3B Model
                      </span>
                    )}
                  </div>
                  <h3>
                    {WEAPONS[item.weapon].name} · {item.name}
                  </h3>
                  <p>{item.description}</p>
                  <button
                    type="button"
                    className="secondary-btn preview-skin-btn"
                    onClick={() => {
                      setInspectCase(null);
                      setPreviewSkin(item);
                    }}
                  >
                    <Eye size={15} /> 3B İncele
                  </button>
                </div>
              );
            })}
          </div>
        </Dialog>
      )}

      {/* 3D Case Opening Reveal Modal */}
      {activeDrop && dropSkin && (
        <CaseOpenModal
          caseDef={CASES[activeDrop.caseId]}
          drop={activeDrop.drop}
          skinDef={dropSkin}
          store={store}
          profile={profile}
          audio={audio}
          onOpenAnother={() => openCase(activeDrop.caseId)}
          onPreview={() => dropSkin && setPreviewSkin(dropSkin)}
          onClose={() => setActiveDrop(null)}
        />
      )}
      {previewSkin && <SkinInspection skin={previewSkin} close={() => setPreviewSkin(null)} />}
    </div>
  );
}
