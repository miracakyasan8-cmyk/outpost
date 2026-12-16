import { useState } from 'react';
import { ArrowRight, Home, Play, X } from 'lucide-react';
import type { GameEngine } from '../game/core/GameEngine';
import type { PlayerStore, Receipt } from '../game/progression/PlayerStore';
import { DIFFICULTIES } from '../game/progression/catalog';
import { Coin, Dialog, Eyebrow } from './lobby/Common';
import { SettingsPanel } from './lobby/SettingsPanel';

export function PauseOverlay({
  engine,
  store,
  home,
}: {
  engine: GameEngine;
  store: PlayerStore;
  home: () => void;
}) {
  const [confirmHome, setConfirmHome] = useState(false);
  return (
    <div className="game-shade">
      <div role="dialog" aria-label="Duraklatıldı" className="pause-view tactical-scroll">
        <div className="dialog-title">
          <Eyebrow>Duraklatıldı</Eyebrow>
          <button aria-label="Kapat" className="icon-btn" onClick={() => engine.resume()}>
            <X size={19} />
          </button>
        </div>
        <div className="flex gap-2 mb-6 pause-buttons">
          <button className="primary-btn" onClick={() => engine.resume()}>
            <Play size={15} fill="currentColor" />
            Devam et
          </button>
          <button className="secondary-btn" onClick={() => setConfirmHome(true)}>
            <Home size={16} />
            Ana menü
          </button>
        </div>
        <SettingsPanel
          compact
          store={store}
          settings={store.snapshot().settings}
          update={patch => store.settings(patch)}
        />
      </div>
      {confirmHome && (
        <Dialog title="Maçtan ayrıl" close={() => setConfirmHome(false)}>
          <p className="confirm-home-text">
            Bu maçtan ayrılırsan hiçbir ödül almayacaksın, emin misin?
          </p>
          <div className="confirm-home-actions">
            <button className="secondary-btn" onClick={() => setConfirmHome(false)}>
              İptal
            </button>
            <button
              className="primary-btn"
              onClick={() => {
                setConfirmHome(false);
                home();
              }}
            >
              Evet, ayrıl
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function ResultOverlay({
  result,
  replay,
  home,
  shop,
}: {
  result: Receipt;
  replay: () => void;
  home: () => void;
  shop: () => void;
}) {
  return (
    <div className="game-shade">
      <section className="pause-view result-view tactical-scroll">
        <Eyebrow>Maç sonucu</Eyebrow>
        <h1 className="match-outcome">{result.won ? 'GALİBİYET' : 'MAĞLUBİYET'}</h1>
        <p>Rekabetçi / de_outpost / {DIFFICULTIES[result.difficulty]}</p>
        <h2>
          <span>T {result.scoreT}</span>
          <i>:</i>
          <span>{result.scoreCT} CT</span>
        </h2>
        <div className="summary-results">
          <span>
            <strong>
              {result.kills} / {result.deaths}
            </strong>
            Skor / Ölüm
          </span>
          <span>
            <strong>{result.headshots}</strong>Kafa vuruşu
          </span>
          <span>
            <strong>+{result.xp}</strong>XP
          </span>
          <span>
            <strong>
              <Coin amount={result.credits} />
            </strong>
            Kazanılan Kredi
          </span>
        </div>
        <div className="flex gap-3 mt-7">
          <button className="secondary-btn grow" onClick={home}>
            Ana menü
          </button>
          <button className="primary-btn grow" onClick={replay}>
            Tekrar oyna <ArrowRight size={16} />
          </button>
        </div>
        <button className="quiet mx-auto mt-5" onClick={shop}>
          Mağazaya git <ArrowRight size={16} />
        </button>
      </section>
    </div>
  );
}
