import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Eye, LockKeyhole, Sparkles, Star } from 'lucide-react';
import type { SkinRarity, WeaponId } from '../../game/types';
import { WEAPON_ORDER, WEAPONS } from '../../game/weapons/weaponData';
import { finishName, finishRarityMeta } from '../../game/progression/catalog';
import {
  COLLECTIBLE_RARITIES,
  RARITIES,
  SKIN_CATALOG,
  getWeaponSkins,
  type SkinDefinition,
} from '../../game/progression/skinCatalog';
import type { PlayerStore, Profile } from '../../game/progression/PlayerStore';
import type { AudioEngine } from '../../game/core/AudioEngine';
import { Dialog, ItemImage, tint } from './Common';
import { SkinInspection } from './SkinInspection';

export function Inventory({
  profile,
  store,
  audio,
}: {
  profile: Profile;
  store: PlayerStore;
  audio: AudioEngine;
}) {
  const [selected, setSelected] = useState<WeaponId | null>(null);
  const [previewSkin, setPreviewSkin] = useState<SkinDefinition | null>(null);
  const [rarityFilter, setRarityFilter] = useState<'all' | 'unlocked' | SkinRarity>('all');

  const weaponEntries = useMemo(() => {
    if (!selected) return [];
    const skins = getWeaponSkins(selected);
    const baseItem = {
      id: 'default',
      weapon: selected,
      name: 'Standart',
      rarity: 'default' as SkinRarity,
      desc: 'Standart fabrika çıkışı görünüm.',
      hasGeo: false,
      unlocked: true,
    };
    const collectible = skins.map((s: SkinDefinition) => ({
      id: s.id,
      weapon: selected,
      name: s.name,
      rarity: s.rarity as SkinRarity,
      desc: s.description,
      hasGeo: !!s.geometryMod,
      unlocked: store.isUnlocked(selected, s.id),
    }));
    const all = [baseItem, ...collectible];
    if (rarityFilter === 'all') return all;
    if (rarityFilter === 'unlocked') return all.filter(item => item.unlocked);
    return all.filter(item => item.rarity === rarityFilter);
  }, [selected, rarityFilter, profile.unlocked, store]);

  const unlockedTotal = Object.keys(profile.unlocked).length;

  return (
    <div className="vault inventory-view">
      <header className="vault-header">
        <h1 className="vault-title">ENVANTER</h1>
        <span className="inventory-count">
          05 SİLAH · {unlockedTotal} / {SKIN_CATALOG.length} SKİN AÇIK
        </span>
      </header>

      {/* Main Inventory displays the 5 base weapons in their normal default form */}
      <div className="weapon-grid">
        {WEAPON_ORDER.map((id, index) => {
          const weapon = WEAPONS[id];
          const allForWeapon = getWeaponSkins(id);
          const unlockedCount = allForWeapon.filter(s => store.isUnlocked(id, s.id)).length;
          const activeSkin = profile.equipped[id];
          const activeName = finishName(id, activeSkin);
          const activeMeta = finishRarityMeta(activeSkin);
          const isShowcase = profile.showcase.weapon === id;

          return (
            <button
              className="weapon-card"
              key={id}
              onClick={() => {
                audio.menuTick();
                setRarityFilter('all');
                setSelected(id);
              }}
              aria-label={`${weapon.name} skin penceresini aç`}
            >
              <div className="weapon-card-top">
                <span>0{index + 1}</span>
                {isShowcase && <Star size={15} fill="currentColor" aria-label="Vitrin silahı" />}
              </div>
              <div className="weapon-card-image">
                <ItemImage finish={{ weapon: id, variant: 'default' }} />
              </div>
              <div className="weapon-card-name">
                <h2>{weapon.name}</h2>
                <ArrowUpRight size={21} />
              </div>
              <p>{weapon.categoryTr}</p>
              <div className="weapon-card-bottom">
                <span style={{ color: activeMeta.color }}>
                  <Check size={13} />
                  {activeName}
                </span>
                <span>
                  {unlockedCount}/{allForWeapon.length} Açık <ArrowUpRight size={12} />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Weapon Detail Modal: Skin Selection Window */}
      {selected && (
        <Dialog
          fullscreen
          title={`${WEAPONS[selected].name} / Skin Seçimi`}
          close={() => setSelected(null)}
          wide
        >
          <div className="weapon-detail-top">
            <div className="weapon-detail-heading">
              <h2>{WEAPONS[selected].name}</h2>
              <p>
                {WEAPONS[selected].categoryTr} · Açık skinleri seçip kuşanabilir veya profil vitrininde sergileyebilirsin.
              </p>
            </div>
            <div className="rarity-filter-bar" role="tablist" aria-label="Nadirlik filtresi">
              <button
                className={rarityFilter === 'all' ? 'active' : ''}
                onClick={() => setRarityFilter('all')}
              >
                Tümü ({getWeaponSkins(selected).length + 1})
              </button>
              <button
                className={rarityFilter === 'unlocked' ? 'active' : ''}
                onClick={() => setRarityFilter('unlocked')}
              >
                Açık ({getWeaponSkins(selected).filter(s => store.isUnlocked(selected, s.id)).length + 1})
              </button>
              {COLLECTIBLE_RARITIES.map(r => {
                const count = getWeaponSkins(selected).filter(s => s.rarity === r).length;
                if (!count) return null;
                return (
                  <button
                    key={r}
                    className={rarityFilter === r ? 'active' : ''}
                    style={{ color: RARITIES[r].color }}
                    onClick={() => setRarityFilter(r)}
                  >
                    {RARITIES[r].name} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="finish-grid skin-catalog-grid tactical-scroll">
            {weaponEntries.map(item => {
              const meta = RARITIES[item.rarity];
              const equipped = profile.equipped[selected] === item.id;
              const isShowcase =
                profile.showcase.weapon === selected && profile.showcase.variant === item.id;
              const qty = item.id === 'default' ? 1 : profile.unlocked[item.id] ?? 0;

              return (
                <div
                  key={item.id}
                  style={tint(meta.color)}
                  className={`finish-card rarity-${item.rarity} ${item.unlocked ? 'unlocked-item' : 'locked'} ${
                    equipped ? 'equipped-item' : ''
                  }`}
                >
                  <div className="finish-state">
                    {item.unlocked ? (
                      equipped ? (
                        <span className="state-active">
                          <Check size={14} /> Kuşanıldı
                        </span>
                      ) : (
                        <span className="state-open">Açık{qty > 1 ? ` · x${qty}` : ''}</span>
                      )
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
                    <ItemImage finish={{ weapon: selected, variant: item.id }} />
                    {!item.unlocked && (
                      <span className="lock-badge" aria-hidden="true">
                        <LockKeyhole size={18} />
                      </span>
                    )}
                    {item.hasGeo && (
                      <span className="geo-badge">
                        <Sparkles size={11} /> 3B Model
                      </span>
                    )}
                  </div>

                  <h3>{item.name}</h3>
                  <p>{item.desc}</p>

                  <div className="finish-card-actions">
                    <button
                      type="button"
                      className={equipped ? 'secondary-btn' : 'primary-btn'}
                      disabled={!item.unlocked || equipped}
                      onClick={() => {
                        store.equipSkin(selected, item.id);
                        audio.playDraw();
                      }}
                    >
                      {equipped ? 'Kuşanıldı' : item.unlocked ? 'Seç / Kuşan' : 'Kilitli'}
                    </button>
                    {item.id !== 'default' && (
                      <button
                        type="button"
                        className="icon-preview-btn"
                        aria-label={`${item.name} 3B incele`}
                        title="3B İncele"
                        onClick={() => {
                          const skin = SKIN_CATALOG.find(entry => entry.id === item.id);
                          if (skin) setPreviewSkin(skin);
                        }}
                      >
                        <Eye size={16} />
                      </button>
                    )}
                    {item.unlocked && (
                      <button
                        type="button"
                        className="icon-star-btn"
                        aria-label={`${item.name} vitrin skini yap`}
                        title={isShowcase ? 'Vitrin skini' : 'Profilde vitrine koy'}
                        disabled={isShowcase}
                        onClick={() => {
                          store.setShowcase({ weapon: selected, variant: item.id });
                          audio.menuTick();
                        }}
                      >
                        <Star size={15} fill={isShowcase ? 'currentColor' : 'none'} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="finish-footer">
            <p>
              <LockKeyhole size={15} />
              Maç içinde skin değiştirilemez; burada seçili görünüm maçta kullanılır.
            </p>
          </div>
        </Dialog>
      )}
      {previewSkin && <SkinInspection skin={previewSkin} close={() => setPreviewSkin(null)} />}
    </div>
  );
}
