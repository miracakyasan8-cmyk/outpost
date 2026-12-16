import { Check, Shield, ShieldCheck, X } from 'lucide-react';
import type { GameEngine } from '../game/core/GameEngine';
import { ARMOR_PRICES } from '../game/core/constants';
import type { HudSnapshot } from '../game/types';
import type { Profile } from '../game/progression/PlayerStore';
import { WEAPON_ORDER, WEAPONS } from '../game/weapons/weaponData';
import { Eyebrow, ItemImage } from './lobby/Common';

export function BuyMenu({
  engine,
  snap,
  profile,
}: {
  engine: GameEngine;
  snap: HudSnapshot;
  profile: Profile;
}) {
  const helmetCost = snap.armor === 100 ? ARMOR_PRICES.helmetUpgrade : ARMOR_PRICES.kevlarHelmet;

  return (
    <div
      className="game-shade"
      onClick={event => {
        if (event.target === event.currentTarget) engine.resume();
      }}
    >
      <section className="buy-view tactical-scroll" role="dialog" aria-label="Satın alma menüsü">
        <header>
          <Eyebrow>Satın alma</Eyebrow>
          <div className="flex items-center gap-4">
            <strong className="buy-budget">${snap.money.toLocaleString('tr-TR')}</strong>
            <button aria-label="Kapat" onClick={() => engine.resume()} className="icon-btn">
              <X size={20} />
            </button>
          </div>
        </header>

        {WEAPON_ORDER.map(weapon => {
          const data = WEAPONS[weapon];
          const owned = (data.slot === 'primary' ? snap.primary : snap.secondary)?.id === weapon;
          const active = weapon === snap.activeWeaponId;
          const variant = profile.equipped[weapon] ?? 'default';

          return (
            <div className="buy-item" key={weapon}>
              <ItemImage finish={{ weapon, variant }} />
              <div>
                <h3>{data.name}</h3>
                <p>{data.categoryTr}</p>
              </div>
              <div className="buy-stats">
                <b>
                  {data.magSize} / {data.reserveMax}
                </b>
                <p>Şarjör</p>
              </div>
              <button
                className={owned ? 'secondary-btn' : 'primary-btn'}
                disabled={active || (!owned && (!snap.canBuy || snap.money < data.price))}
                onClick={() => engine.buyWeapon(weapon)}
              >
                {active ? (
                  <>
                    <Check size={16} />
                    Kuşanıldı
                  </>
                ) : owned ? (
                  'Kuşan'
                ) : (
                  `$${data.price}`
                )}
              </button>
            </div>
          );
        })}

        <div className="armor-row">
          <button
            className="secondary-btn"
            disabled={!snap.canBuy || snap.armor === 100 || snap.money < ARMOR_PRICES.kevlar}
            onClick={() => engine.buyArmor(false)}
          >
            <Shield size={18} />
            Kevlar <b>${ARMOR_PRICES.kevlar}</b>
          </button>
          <button
            className="secondary-btn"
            disabled={
              !snap.canBuy ||
              (snap.armor === 100 && snap.hasHelmet) ||
              snap.money < helmetCost
            }
            onClick={() => engine.buyArmor(true)}
          >
            <ShieldCheck size={18} />
            Kevlar + Kask <b>${helmetCost}</b>
          </button>
        </div>

        <footer>
          <p>
            {snap.canBuy
              ? 'Envanterde seçili skinler maç içinde değiştirilemez.'
              : 'Satın alma süresi doldu.'}
          </p>
          <button onClick={() => engine.resume()} className="primary-btn">
            Oyuna dön
          </button>
        </footer>
      </section>
    </div>
  );
}
