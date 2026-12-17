import { HITZONE_MULTIPLIERS } from '../core/constants';
import type { DamageResult, HitZone, WeaponStats } from '../types';

export interface DamageTarget {
  hp: number;
  armor: number;
  hasHelmet: boolean;
}

/**
 * CS2-faithful hitzone & armor penetration calculator.
 *
 * Multipliers:
 *  - Head:    4.0x  (protected only by Helmet + armor > 0)
 *  - Chest:   1.0x  (protected by Kevlar)
 *  - Arm:     1.0x  (protected by Kevlar)
 *  - Stomach: 1.25x (protected by Kevlar)
 *  - Leg:     0.75x (never reduced by armor)
 *
 * Example verification (AK-47 vs Helmeted 100 HP target):
 *  36 * 4.0 = 144 raw -> 144 * 0.775 = 111.6 -> 111 HP damage (1-shot kill).
 */
export function calculateDamage(
  weapon: Pick<WeaponStats, 'damage' | 'armorPenetration' | 'rangeModifier'>,
  hitZone: HitZone,
  distanceMeters: number,
  target: DamageTarget
): DamageResult {
  const zoneMult = HITZONE_MULTIPLIERS[hitZone];
  // Gentle CS2-style range falloff (500 Source units ≈ 12.7 m)
  const falloff = Math.pow(weapon.rangeModifier, Math.max(0, distanceMeters) / 12.7);
  const rawDamage = weapon.damage * zoneMult * falloff;

  const isHead = hitZone === 'head';
  const isLeg = hitZone === 'leg';

  const hasApplicableArmor =
    !isLeg &&
    target.armor > 0 &&
    (isHead ? target.hasHelmet : true);

  let healthDamage = rawDamage;
  let armorDamage = 0;

  if (hasApplicableArmor) {
    // CS2 formula: armorRatio = armorPenetration (0..1)
    const penetrated = rawDamage * weapon.armorPenetration;
    const absorbed = rawDamage - penetrated;
    const neededArmor = absorbed * 0.5;

    if (neededArmor <= target.armor) {
      healthDamage = penetrated;
      armorDamage = neededArmor;
    } else {
      // Armor shatters mid-hit; remaining damage passes through unmitigated
      armorDamage = target.armor;
      healthDamage = rawDamage - target.armor * 2;
    }
  }

  const finalHealthDmg = Math.max(1, Math.round(healthDamage));
  const finalArmorDmg = Math.max(0, Math.round(armorDamage));

  return {
    rawDamage: Math.round(rawDamage),
    healthDamage: finalHealthDmg,
    armorDamage: finalArmorDmg,
    hitZone,
    armoredHit: hasApplicableArmor,
    helmetHit: isHead && hasApplicableArmor,
    lethal: target.hp - finalHealthDmg <= 0,
  };
}

export function getHitZoneLabelTr(zone: HitZone): string {
  switch (zone) {
    case 'head':
      return 'Kafa (4.0x)';
    case 'chest':
      return 'Göğüs (1.0x)';
    case 'arm':
      return 'Kol (1.0x)';
    case 'stomach':
      return 'Karın (1.25x)';
    case 'leg':
      return 'Bacak (0.75x)';
  }
}
