import { useEffect, useRef } from 'react';
import { Bomb, Heart, Shield, ShieldCheck } from 'lucide-react';
import type { HudSnapshot, MapBuildResult } from '../game/types';
import { KillFeed } from './KillFeed';

interface Props {
  snap: HudSnapshot;
  radarBlocks: MapBuildResult['radarBlocks'];
  bounds: MapBuildResult['bounds'];
  crosshairColor: string;
}

function time(seconds: number) {
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

function Radar({
  snap,
  blocks,
  bounds,
}: {
  snap: HudSnapshot;
  blocks: Props['radarBlocks'];
  bounds: Props['bounds'];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const size = canvas.width;
    const pad = 7;
    const sx = (size - pad * 2) / (bounds.maxX - bounds.minX);
    const sz = (size - pad * 2) / (bounds.maxZ - bounds.minZ);
    const x = (value: number) => pad + (value - bounds.minX) * sx;
    const y = (value: number) => pad + (value - bounds.minZ) * sz;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#111b25';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#827867';
    ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

    const colors = {
      wall: '#202c37',
      tunnel: '#706d64',
      platform: '#b0a797',
      cover: '#a39273',
      siteA: '#bb5a3c',
      siteB: '#b9913f',
      spawnT: '#9d814d',
      spawnCT: '#527c94',
    };
    for (const block of blocks) {
      ctx.fillStyle = colors[block.kind];
      ctx.fillRect(x(block.x), y(block.z), block.w * sx, block.d * sz);
    }

    ctx.font = 'bold 13px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe4cf';
    ctx.fillText('A', x(29), y(-23));
    ctx.fillStyle = '#fff0c5';
    ctx.fillText('B', x(-29.5), y(-20.5));

    if (snap.bombPos) {
      const pulse = 0.5 + Math.sin(performance.now() * 0.014) * 0.5;
      ctx.fillStyle = snap.roundState === 'bomb_planted'
        ? `rgba(255,65,40,${0.55 + pulse * 0.45})`
        : `rgba(255,188,65,${0.65 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(x(snap.bombPos.x), y(snap.bombPos.z), 4.2 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const blip of snap.radarBlips) {
      const px = x(blip.x);
      const py = y(blip.z);

      if (blip.hasBomb) {
        ctx.strokeStyle = '#ffbf47';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, 7.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (blip.isPlayer) {
        const angle = -blip.yaw - Math.PI / 2;
        ctx.fillStyle = '#ffffff28';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, 21, angle - 0.48, angle + 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-blip.yaw);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(0, -5.5);
        ctx.lineTo(4, 4);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle =
          blip.team === snap.playerTeam
            ? blip.team === 'T'
              ? '#ffc15b'
              : '#85d5ff'
            : '#ff5145';
        ctx.beginPath();
        ctx.arc(px, py, blip.team === snap.playerTeam ? 3 : 3.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [snap, blocks, bounds]);

  return <canvas ref={ref} width={176} height={176} className="radar-canvas" aria-label="Mini harita" />;
}

export function HudOverlay({ snap, radarBlocks, bounds, crosshairColor }: Props) {
  const scoped = snap.scopeLevel > 0 && snap.alive;
  const gap = snap.crosshairGapPx;
  const lowAmmo = snap.ammo !== null && snap.ammo <= 5;

  return (
    <div className="match-hud fixed inset-0 pointer-events-none select-none" aria-label="Oyun göstergeleri">
      {snap.damageFlash > 0.01 && (
        <div className="damage-vignette" style={{ opacity: snap.damageFlash * 0.72 }} />
      )}

      {!scoped && (
        <div className="hud-map">
          <Radar snap={snap} blocks={radarBlocks} bounds={bounds} />
          {snap.playerTeam === 'T' && snap.bombCarrierName && snap.roundState !== 'bomb_planted' && (
            <div className="hud-c4-carrier" aria-label="C4 taşıyıcısı">
              <Bomb size={12} />
              <span>{snap.bombCarrierName}</span>
            </div>
          )}
        </div>
      )}

      <div className={`hud-round ${snap.roundState === 'bomb_planted' ? 'planted' : ''}`}>
        <div className="team-score team-t">
          <div className="alive-pips">
            {snap.aliveT.map((alive, i) => (
              <i key={i} className={alive ? 'alive' : ''} />
            ))}
          </div>
          <strong>{snap.scoreT}</strong>
        </div>
        <div className="round-clock">
          {snap.roundState === 'bomb_planted' && <Bomb size={15} />}
          <span>
            {snap.roundState === 'bomb_planted' ? snap.bombTimer.toFixed(1) : time(snap.roundTimer)}
          </span>
        </div>
        <div className="team-score team-ct">
          <strong>{snap.scoreCT}</strong>
          <div className="alive-pips">
            {snap.aliveCT.map((alive, i) => (
              <i key={i} className={alive ? 'alive' : ''} />
            ))}
          </div>
        </div>
      </div>

      <KillFeed entries={snap.killFeed} />

      {snap.alive && (
        <>
          {scoped ? (
            <div className="scope-overlay">
              <div className="scope-mask" />
              <div
                className="scope-horizontal"
                style={{ height: snap.crosshairGapPx > 8 ? 3 : 1.5 }}
              />
              <div
                className="scope-vertical"
                style={{ width: snap.crosshairGapPx > 8 ? 3 : 1.5 }}
              />
              <i className="scope-dot" />
            </div>
          ) : (
            <div
              className={`crosshair ${snap.activeWeaponId === 'awp' ? 'unscoped-awp' : ''}`}
              style={{ color: crosshairColor }}
            >
              <i className="cross-top" style={{ bottom: gap }} />
              <i className="cross-bottom" style={{ top: gap }} />
              <i className="cross-left" style={{ right: gap }} />
              <i className="cross-right" style={{ left: gap }} />
              <i className="cross-dot" />
            </div>
          )}

          {snap.hitFeedback && (
            <div
              key={snap.hitFeedback.id}
              className={`hitmarker ${snap.hitFeedback.headshot ? 'headshot' : ''} ${
                snap.hitFeedback.kill ? 'kill' : ''
              }`}
            >
              {[45, 135, 225, 315].map(angle => (
                <i key={angle} style={{ transform: `rotate(${angle}deg) translateX(5px)` }} />
              ))}
            </div>
          )}

          {snap.actionProgress > 0 && (
            <svg className="objective-progress" viewBox="0 0 60 60" aria-label="Etkileşim ilerlemesi">
              <circle cx="30" cy="30" r="25" fill="none" stroke="#ffffff35" strokeWidth="3" />
              <circle
                cx="30"
                cy="30"
                r="25"
                fill="none"
                stroke="#ff9b45"
                strokeWidth="3"
                strokeDasharray={`${snap.actionProgress * 157.08} 157.08`}
                transform="rotate(-90 30 30)"
              />
            </svg>
          )}

          <div className="hud-health">
            <div className={snap.hp <= 25 ? 'health-low' : ''}>
              <Heart size={21} />
              <strong>{snap.hp}</strong>
            </div>
            <span className="hud-divider" />
            <div>
              {snap.hasHelmet ? <ShieldCheck size={21} /> : <Shield size={21} />}
              <strong>{snap.armor}</strong>
            </div>
            {snap.hasBomb && (
              <>
                <span className="hud-divider" />
                <div className="hud-c4-owned" aria-label="C4 sende">
                  <Bomb size={19} />
                </div>
              </>
            )}
          </div>

          {(snap.ammo !== null || snap.reloading) && (
            <div className="hud-ammo">
              {snap.ammo !== null && (
                <div className={lowAmmo ? 'ammo-low' : ''}>
                  <strong>{snap.ammo}</strong>
                  <span>/</span>
                  <small>{snap.reserve}</small>
                </div>
              )}
              {snap.reloading && (
                <div className="reload-track">
                  <i style={{ width: `${snap.reloadProgress * 100}%` }} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
