import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { ArrowUp, Crosshair, Focus, Footprints, Pause, RefreshCw, ShoppingBag, Sword, ChevronRight, Bomb, ScanLine } from 'lucide-react';
import type { InputManager } from '../game/core/InputManager';
import type { GameAction } from '../game/core/Keybindings';
import type { HudSnapshot } from '../game/types';

type Point = { x: number; y: number };
export function TouchPad({ input, snap }: { input: InputManager; snap: HudSnapshot }) {
  const stick = useRef<HTMLDivElement>(null);
  const stickPointer = useRef<number | null>(null);
  const lookPointers = useRef(new Map<number, Point>());
  const firePointers = useRef(new Map<number, Point>());
  const heldByAction = useRef(new Map<GameAction, Set<number>>());
  useEffect(() => () => input.clearTouch(), [input]);

  function moveStick(event: PointerEvent<HTMLDivElement>) {
    if (stickPointer.current !== event.pointerId || !stick.current) return;
    const rect = stick.current.getBoundingClientRect();
    const radius = rect.width * 0.34;
    let x = (event.clientX - rect.left - rect.width / 2) / radius;
    let y = (event.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    const deadzone = 0.10;
    const magnitude = Math.max(0, (Math.min(1, length) - deadzone) / (1 - deadzone));
    input.setTouchAxis(length ? x / Math.min(1, length) * magnitude : 0, length ? -y / Math.min(1, length) * magnitude : 0, event.pointerId);
    stick.current.style.setProperty('--x', `${x * radius}px`);
    stick.current.style.setProperty('--y', `${y * radius}px`);
  }
  function stopStick(event: PointerEvent<HTMLDivElement>) {
    if (stickPointer.current !== event.pointerId) return;
    input.releaseTouchAxis(event.pointerId);
    stickPointer.current = null;
    stick.current?.removeAttribute('style');
    stick.current?.removeAttribute('data-active');
  }
  function lookMove(event: PointerEvent<HTMLDivElement>) {
    const point = lookPointers.current.get(event.pointerId);
    if (!point) return;
    input.touchLook(event.clientX - point.x, event.clientY - point.y);
    point.x = event.clientX;
    point.y = event.clientY;
  }
  function lookEnd(event: PointerEvent<HTMLDivElement>) { lookPointers.current.delete(event.pointerId); }
  function fireMove(event: PointerEvent<HTMLButtonElement>) {
    const point = firePointers.current.get(event.pointerId);
    if (!point) return;
    input.touchLook(event.clientX - point.x, event.clientY - point.y);
    point.x = event.clientX;
    point.y = event.clientY;
  }
  function fireEnd(event: PointerEvent<HTMLButtonElement>) {
    firePointers.current.delete(event.pointerId);
    input.touchAction('fire', false, event.pointerId);
    event.currentTarget.removeAttribute('data-active');
  }
  function control(action: GameAction, label: string, icon: ReactNode, toggle = false) {
    if (!heldByAction.current.has(action)) heldByAction.current.set(action, new Set());
    const held = heldByAction.current.get(action)!;
    return <button type="button" aria-label={label} className={`touch-${action}`}
      onPointerDown={event => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        if (toggle && held.size) {
          held.forEach(id => input.touchAction(action, false, id));
          held.clear();
          event.currentTarget.removeAttribute('data-active');
        } else {
          held.add(event.pointerId);
          input.touchAction(action, true, event.pointerId);
          event.currentTarget.setAttribute('data-active', 'true');
        }
      }}
      onPointerUp={event => {
        if (toggle) return;
        held.delete(event.pointerId);
        input.touchAction(action, false, event.pointerId);
        if (!held.size) event.currentTarget.removeAttribute('data-active');
      }}
      onPointerCancel={event => {
        held.delete(event.pointerId);
        input.touchAction(action, false, event.pointerId);
        if (!held.size) event.currentTarget.removeAttribute('data-active');
      }}
      onLostPointerCapture={event => {
        if (toggle) return;
        held.delete(event.pointerId);
        input.touchAction(action, false, event.pointerId);
        if (!held.size) event.currentTarget.removeAttribute('data-active');
      }}>{icon}</button>;
  }

  return <div className="touch-pad" aria-label="Dokunmatik oyun kontrolleri">
    <div className="look-surface" aria-label="Nişan alma alanı"
      onPointerDown={event => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        lookPointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }} onPointerMove={lookMove} onPointerUp={lookEnd} onPointerCancel={lookEnd} onLostPointerCapture={lookEnd} />
    <button type="button" className="touch-pause" aria-label="Duraklat" onPointerDown={event => { event.preventDefault(); input.requestPause(); }}><Pause /></button>
    {snap.alive ? <>
      <div ref={stick} className="thumbstick" role="group" aria-label="Hareket çubuğu"
        onPointerDown={event => {
          if (stickPointer.current !== null) return;
          event.preventDefault();
          stickPointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.setAttribute('data-active', 'true');
          moveStick(event);
        }} onPointerMove={moveStick} onPointerUp={stopStick} onPointerCancel={stopStick} onLostPointerCapture={stopStick}><i /></div>
      <button type="button" className="touch-fire" aria-label="Ateş et ve nişan al"
        onPointerDown={event => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          firePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          input.touchAction('fire', true, event.pointerId);
          event.currentTarget.setAttribute('data-active', 'true');
        }} onPointerMove={fireMove} onPointerUp={fireEnd} onPointerCancel={fireEnd} onLostPointerCapture={fireEnd}><Crosshair /></button>
      {snap.canBuy && control('buy', 'Satın alma', <ShoppingBag />)}
      {snap.activeWeaponId !== 'knife' && control('reload', 'Şarjör değiştir', <RefreshCw />)}
      {control('primary', 'Birinci silah', <span>1</span>)}
      {control('secondary', 'İkinci silah', <span>2</span>)}
      {control('melee', 'Bıçak', <Sword />)}
      {control('jump', 'Zıpla', <ArrowUp />)}
      {control('crouch', 'Eğil', <ScanLine />, true)}
      {control('walk', 'Sessiz yürü', <Footprints />, true)}
      {snap.activeWeaponId === 'awp' && control('scope', 'Dürbün', <Focus />)}
      {(snap.canDefuse || snap.hasBomb && snap.inBombSite) && control('use', 'C4 kur veya imha et', <Bomb />)}
    </> : snap.canSpectate && control('jump', 'Sonraki takım arkadaşı', <ChevronRight />)}
  </div>;
}
